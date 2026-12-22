//! Oracle: packages/language/test/linking.test.ts, validating.test.ts, inlay-hints.test.ts
//! rq:["../../../reqlan rq/extension/language/support/language-server-rust.rq".language_server_rust]
use lsp_types::{Position, Range, Url};
use reqlan_lsp::{InboundReferencer, Session};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

fn scratch(name: &str) -> PathBuf {
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
    let path = std::env::temp_dir().join(format!("reqlan-lsp-parity-{name}-{nanos}"));
    fs::create_dir_all(&path).unwrap();
    path
}

fn file_uri(path: &Path) -> String {
    Url::from_file_path(path).unwrap().to_string()
}

fn text_at(source: &str, range: &Range) -> String {
    let Some(line) = source.lines().nth(range.start.line as usize) else {
        return String::new();
    };
    if range.start.line != range.end.line {
        return String::new();
    }
    let start = range.start.character as usize;
    let end = range.end.character as usize;
    if start > end || end > line.len() {
        return String::new();
    }
    line[start..end].to_string()
}

fn referencer(name: &str, uri: &str, line: u32) -> InboundReferencer {
    InboundReferencer { name: name.to_string(), uri: uri.to_string(), line }
}

fn hint_text(label: &lsp_types::InlayHintLabel) -> String {
    match label {
        lsp_types::InlayHintLabel::String(text) => text.clone(),
        lsp_types::InlayHintLabel::LabelParts(parts) => {
            parts.iter().map(|part| part.value.as_str()).collect()
        }
    }
}

fn messages(session: &mut Session, uri: &str) -> Vec<String> {
    session.diagnostics(uri).into_iter().map(|diagnostic| diagnostic.message).collect()
}

fn anchor_definition(session: &mut Session, uri: &str, at: Position) -> lsp_types::LocationLink {
    match session.definition(uri, at) {
        Some(lsp_types::GotoDefinitionResponse::Link(mut links)) => links.remove(0),
        other => panic!("anchor definition: {other:?}"),
    }
}

/// oracle: linking.test.ts same-file idea references produce document links
#[test]
fn same_file_idea_references_produce_document_links() {
    let mut session = Session::new();
    let uri = "file:///same-file.rq";
    let source = "alpha {\n    body\n}\nbeta {\n    see [alpha] and [[alpha]]\n}\n";
    session.open(uri, source.into());
    let links = session.links(uri);
    let alpha: Vec<_> =
        links.iter().filter(|link| text_at(source, &link.range) == "alpha").collect();
    assert!(alpha.len() >= 2, "{links:?}");
    assert!(alpha.iter().all(|link| link.range.start.line != 0), "declaration is not a link");
    for link in alpha {
        let target = link.target.as_ref().map(|url| url.to_string()).unwrap_or_default();
        assert!(target.contains("same-file.rq"), "{target}");
        assert!(target.contains("#L"), "{target}");
        assert!(link.tooltip.is_some());
    }
}

/// oracle: linking.test.ts missing file references do not produce document links
#[test]
fn missing_file_references_do_not_produce_document_links() {
    let root = scratch("missing-file");
    let host = root.join("host.rq");
    let source = "missing_reference {\n    see [\"./does-not-exist.rq\"]\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&uri, source.into());
    assert!(session.links(&uri).is_empty(), "{:?}", session.links(&uri));
    let found = messages(&mut session, &uri);
    assert!(
        found
            .iter()
            .any(|message| message == "Could not resolve file reference './does-not-exist.rq'."),
        "{found:?}"
    );
    assert!(found.iter().all(|message| !message.contains("IdeaDeclaration")), "{found:?}");
    let _ = fs::remove_dir_all(&root);
}

/// Same definition as check: `locate_authored_rq_path` / `resolve_rq_path` + workspace join.
/// rq:["../../../reqlan rq/language/imports.rq".configuration_import_root_alias]
/// oracle: crates/reqlan-index/tests/broken_references.rs:check_accepts_import_root_alias_file_refs
#[test]
fn import_root_alias_file_refs_match_check() {
    let root = scratch("alias-file");
    fs::create_dir_all(root.join(".reqlan")).unwrap();
    fs::write(root.join(".reqlan/config.json"), r#"{"$schema":"x"}"#).unwrap();
    fs::create_dir_all(root.join("docs")).unwrap();
    fs::write(root.join("docs/my file.ts"), "export {}\n").unwrap();
    fs::create_dir_all(root.join("reqlan rq")).unwrap();
    let host = root.join("reqlan rq/host.rq");
    let source = "host {\n    [\"@/docs/my file.ts\"]\n    [\"@/docs/gone.ts\"]\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.set_workspace_folders(std::slice::from_ref(&root));
    session.open(&uri, source.into());
    let found = messages(&mut session, &uri);
    assert!(found.iter().all(|message| !message.contains("@/docs/my file.ts")), "{found:?}");
    assert!(
        found.iter().any(|message| message == "Could not resolve file reference '@/docs/gone.ts'."),
        "{found:?}"
    );
    let links = session.links(&uri);
    assert!(
        links.iter().any(|link| {
            link.target.as_ref().is_some_and(|target| {
                target.path().ends_with("my%20file.ts") || target.path().ends_with("my file.ts")
            })
        }),
        "{links:?}"
    );
    let _ = fs::remove_dir_all(&root);
}

/// rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
/// rq:["../../../reqlan rq/extension/language/syntax/features-syntax.rq".file_references]
/// rq:["../../../reqlan rq/extension/language/support/language-server-errors.rq".file_reference_errors]
/// oracle: crates/reqlan-index/tests/broken_references.rs:check_reports_anchors_that_do_not_occur_exactly_once
#[test]
fn file_reference_anchor_navigates_to_the_anchor_and_reports_non_unique_anchors() {
    let root = scratch("anchor");
    fs::create_dir_all(root.join("src")).unwrap();
    let target = root.join("src/app.test.ts");
    fs::write(&target, "// header\ntest('lists items', () => {})\ntest('twice twice', () => {})\n")
        .unwrap();
    let host = root.join("host.rq");
    let source = "host {\n    [\"./src/app.test.ts:lists items\"]\n    [\"./src/app.test.ts:twice\"]\n    [\"./src/app.test.ts:gone\"]\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.set_workspace_folders(std::slice::from_ref(&root));
    session.open(&uri, source.into());

    let found = messages(&mut session, &uri);
    assert_eq!(
        found,
        vec![
            "File reference anchor 'twice' occurs 2 times in './src/app.test.ts'. It must occur exactly once.",
            "File reference anchor 'gone' occurs 0 times in './src/app.test.ts'. It must occur exactly once.",
        ],
        "{found:?}"
    );

    let on_anchor = anchor_definition(&mut session, &uri, Position { line: 1, character: 28 });
    assert_eq!(text_at(source, &on_anchor.origin_selection_range.unwrap()), "lists items");
    assert_eq!(on_anchor.target_uri, Url::from_file_path(&target).unwrap());
    assert_eq!(
        on_anchor.target_selection_range,
        Range {
            start: Position { line: 1, character: 6 },
            end: Position { line: 1, character: 17 }
        }
    );

    let on_path = anchor_definition(&mut session, &uri, Position { line: 1, character: 10 });
    assert_eq!(text_at(source, &on_path.origin_selection_range.unwrap()), "./src/app.test.ts");
    assert_eq!(on_path.target_selection_range.start, Position { line: 0, character: 0 });

    let link_texts: Vec<String> =
        session.links(&uri).iter().map(|link| text_at(source, &link.range)).collect();
    assert!(link_texts.contains(&"lists items".to_string()), "{link_texts:?}");
    assert!(!link_texts.contains(&"twice".to_string()), "{link_texts:?}");
    let _ = fs::remove_dir_all(&root);
}

/// rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
#[test]
fn file_reference_anchor_with_escaped_quotes_links_the_anchor_text() {
    let root = scratch("anchor-escaped");
    fs::create_dir_all(root.join("src")).unwrap();
    fs::write(root.join("src/a.ts"), "// header\ntest('say \"hi\"', () => {})\n").unwrap();
    let host = root.join("host.rq");
    let source = "host {\n    [\"./src/a.ts:say \\\"hi\\\"\"]\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.set_workspace_folders(std::slice::from_ref(&root));
    session.open(&uri, source.into());

    assert!(messages(&mut session, &uri).is_empty(), "{:?}", messages(&mut session, &uri));
    let raw_anchor = "say \\\"hi\\\"";
    let link = anchor_definition(&mut session, &uri, Position { line: 1, character: 19 });
    assert_eq!(text_at(source, &link.origin_selection_range.unwrap()), raw_anchor);
    assert_eq!(
        link.target_selection_range,
        Range {
            start: Position { line: 1, character: 6 },
            end: Position { line: 1, character: 14 }
        }
    );
    let link_texts: Vec<String> =
        session.links(&uri).iter().map(|link| text_at(source, &link.range)).collect();
    assert_eq!(link_texts, vec!["./src/a.ts".to_string(), raw_anchor.to_string()]);
    let _ = fs::remove_dir_all(&root);
}

/// rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
#[test]
fn self_reference_anchor_ignores_its_own_occurrence() {
    let root = scratch("anchor-self");
    let host = root.join("host.rq");
    let source = "host {\n    [\"./host.rq:unique marker\"]\n    [\"./host.rq:only here\"]\n    [\"./host.rq:twin\"]\n    [\"./host.rq:twin\"]\n    unique marker\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.set_workspace_folders(std::slice::from_ref(&root));
    session.open(&uri, source.into());

    assert_eq!(
        messages(&mut session, &uri),
        vec!["File reference anchor 'only here' occurs 0 times in './host.rq'. It must occur exactly once."]
    );
    let on_line = |line, start, end| Range {
        start: Position { line, character: start },
        end: Position { line, character: end },
    };
    let marker = anchor_definition(&mut session, &uri, Position { line: 1, character: 20 });
    assert_eq!(marker.target_uri, Url::from_file_path(&host).unwrap());
    assert_eq!(marker.target_selection_range, on_line(5, 4, 17));
    let first_twin = anchor_definition(&mut session, &uri, Position { line: 3, character: 17 });
    assert_eq!(first_twin.target_selection_range, on_line(4, 16, 20));
    let second_twin = anchor_definition(&mut session, &uri, Position { line: 4, character: 17 });
    assert_eq!(second_twin.target_selection_range, on_line(3, 16, 20));
    let _ = fs::remove_dir_all(&root);
}

/// Applying `.reqlan/config.json` importRoots (relative root against the base).
/// rq:["../../../reqlan rq/extension/host/configuration.rq".configuration_import_roots]
/// rq:["../../../reqlan rq/language/imports.rq".configuration_import_root_alias]
/// oracle: crates/reqlan-index/tests/broken_references.rs:check_honours_import_roots_from_applying_config
#[test]
fn import_root_config_file_refs_match_check() {
    let root = scratch("alias-config");
    fs::create_dir_all(root.join(".reqlan")).unwrap();
    fs::write(
        root.join(".reqlan/config.json"),
        r#"{"importRoots":[{"alias":"@","root":"./lib"}]}"#,
    )
    .unwrap();
    fs::create_dir_all(root.join("lib")).unwrap();
    fs::write(root.join("lib/my file.ts"), "export {}\n").unwrap();
    fs::create_dir_all(root.join("reqlan rq")).unwrap();
    let host = root.join("reqlan rq/host.rq");
    let source = "host {\n    [\"@/my file.ts\"]\n    [\"@/gone.ts\"]\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.set_workspace_folders(std::slice::from_ref(&root));
    session.open(&uri, source.into());
    let found = messages(&mut session, &uri);
    assert!(found.iter().all(|message| !message.contains("@/my file.ts")), "{found:?}");
    assert!(
        found.iter().any(|message| message == "Could not resolve file reference '@/gone.ts'."),
        "{found:?}"
    );
    let _ = fs::remove_dir_all(&root);
}

/// oracle: linking.test.ts does not report linking error for anonymous import path only
#[test]
fn anonymous_import_path_does_not_report_an_unresolved_import() {
    let root = scratch("anon-path");
    fs::create_dir_all(root.join("site")).unwrap();
    fs::write(root.join("brand.rq"), "brand {\n}\n").unwrap();
    let consumer = root.join("site").join("consumer.rq");
    let source = "site_brand {\n    must be aligned with [\"../brand.rq\"]\n}\n";
    fs::write(&consumer, source).unwrap();
    let uri = file_uri(&consumer);
    let mut session = Session::new();
    session.open(&uri, source.into());
    let found = messages(&mut session, &uri);
    assert!(
        found.iter().all(|message| !message.contains("Could not resolve reference to Import")),
        "{found:?}"
    );
    assert!(found.iter().all(|message| !message.contains("IdeaDeclaration")), "{found:?}");
    let links = session.links(&uri);
    assert!(
        links.iter().any(|link| {
            link.target.as_ref().is_some_and(|target| target.path().ends_with("brand.rq"))
        }),
        "{links:?}"
    );
    let _ = fs::remove_dir_all(&root);
}

/// oracle: validating.test.ts reports an error when an import path file does not exist
#[test]
fn reports_an_error_when_an_import_path_file_does_not_exist() {
    let root = scratch("missing-import");
    let host = root.join("host.rq");
    let source = "import \"./does-not-exist.rq\" as missing\nhost {\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&uri, source.into());
    let diags = session.diagnostics(&uri);
    let found: Vec<_> = diags.iter().map(|diagnostic| diagnostic.message.clone()).collect();
    assert!(
        found.iter().any(|message| message == "Could not resolve import './does-not-exist.rq'."),
        "{found:?}"
    );
    let import_diag = diags
        .iter()
        .find(|diagnostic| diagnostic.message == "Could not resolve import './does-not-exist.rq'.")
        .expect("import diagnostic");
    assert_eq!(text_at(source, &import_diag.range), "\"./does-not-exist.rq\"");
    let _ = fs::remove_dir_all(&root);
}

/// oracle: validating.test.ts reports an error when an imported idea does not exist in the target file
#[test]
fn reports_an_error_when_an_imported_idea_does_not_exist() {
    let root = scratch("missing-imported-idea");
    fs::write(root.join("exampleimport.rq"), "alpha {\n}\n").unwrap();
    let host = root.join("host.rq");
    let source = "from \"./exampleimport.rq\" import missing_idea\nhost {\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&uri, source.into());
    let diags = session.diagnostics(&uri);
    let found: Vec<_> = diags.iter().map(|diagnostic| diagnostic.message.clone()).collect();
    assert!(
        found.iter().any(|message| {
            message == "Could not resolve reference to IdeaDeclaration named 'missing_idea'."
        }),
        "{found:?}"
    );
    let idea_diag = diags
        .iter()
        .find(|diagnostic| {
            diagnostic.message
                == "Could not resolve reference to IdeaDeclaration named 'missing_idea'."
        })
        .expect("idea diagnostic");
    assert_eq!(text_at(source, &idea_diag.range), "missing_idea");
    assert!(found.iter().all(|message| !message.contains("Could not resolve import")), "{found:?}");
    let _ = fs::remove_dir_all(&root);
}

/// oracle: linking.test.ts resolve anonymous import in bracket reference without import statement
#[test]
fn anonymous_qualified_idea_resolves_without_an_import_statement() {
    let root = scratch("anon-qualified");
    fs::write(root.join("lib.rq"), "beta {\n}\n").unwrap();
    let host = root.join("host.rq");
    let source = "host {\n    [\"./lib.rq\".beta]\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&uri, source.into());
    let found = messages(&mut session, &uri);
    assert!(found.iter().all(|message| !message.contains("'beta'")), "{found:?}");
    let links = session.links(&uri);
    assert!(
        links.iter().any(|link| {
            link.target.as_ref().is_some_and(|target| target.path().ends_with("lib.rq"))
        }),
        "{links:?}"
    );
    let _ = fs::remove_dir_all(&root);
}

/// oracle: linking.test.ts quoted-path qualified idea is not limited to from-import specifiers
#[test]
fn quoted_path_reaches_an_idea_that_is_not_from_imported() {
    let root = scratch("quoted-not-imported");
    fs::write(root.join("lib.rq"), "alpha {\n}\nbeta {\n}\n").unwrap();
    let host = root.join("host.rq");
    let source = "from \"./lib.rq\" import alpha\nhost {\n    [\"./lib.rq\".beta]\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&uri, source.into());
    let found = messages(&mut session, &uri);
    assert!(found.iter().all(|message| !message.contains("'beta'")), "{found:?}");
    assert!(found.iter().all(|message| !message.contains("Could not resolve import")), "{found:?}");
    let _ = fs::remove_dir_all(&root);
}

/// oracle: outbound-hop.test.ts confirms a neighbor idea when the authored path has no .rq extension
#[test]
fn extensionless_path_confirms_the_neighbor_idea() {
    let root = scratch("extensionless");
    fs::write(root.join("lib.rq"), "beta {\n}\n").unwrap();
    let host = root.join("host.rq");
    let source = "host {\n    [\"./lib\".beta]\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&uri, source.into());
    let found = messages(&mut session, &uri);
    assert!(found.iter().all(|message| !message.contains("'beta'")), "{found:?}");
    let _ = fs::remove_dir_all(&root);
}

/// oracle: linking.test.ts cross-file imported idea references produce document links
#[test]
fn from_import_binds_a_local_reference() {
    let root = scratch("from-bind");
    fs::write(root.join("lib.rq"), "beta {\n}\n").unwrap();
    let host = root.join("host.rq");
    let source = "from \"./lib.rq\" import beta\nhost {\n    [beta]\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&uri, source.into());
    let found = messages(&mut session, &uri);
    assert!(found.iter().all(|message| !message.contains("'beta'")), "{found:?}");
    let links = session.links(&uri);
    let beta: Vec<_> = links.iter().filter(|link| text_at(source, &link.range) == "beta").collect();
    assert!(!beta.is_empty(), "{links:?}");
    assert!(beta.iter().all(|link| {
        link.target.as_ref().is_some_and(|target| target.path().ends_with("lib.rq"))
    }));
    let _ = fs::remove_dir_all(&root);
}

/// oracle: reqlan-file-link-resolver.ts resolveImportPathLink uses the path node
#[test]
fn import_document_link_covers_the_path_string() {
    let root = scratch("import-path-link");
    fs::write(root.join("lib.rq"), "beta {\n}\n").unwrap();
    let host = root.join("host.rq");
    let source = "import \"./lib.rq\" as Lib\nhost {\n    [Lib]\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&uri, source.into());
    let links = session.links(&uri);
    let path_links: Vec<_> =
        links.iter().filter(|link| text_at(source, &link.range).contains("lib.rq")).collect();
    assert_eq!(path_links.len(), 1, "{links:?}");
    assert_eq!(text_at(source, &path_links[0].range), "\"./lib.rq\"");
    assert!(path_links[0].target.as_ref().is_some_and(|target| target.path().ends_with("lib.rq")));
    let _ = fs::remove_dir_all(&root);
}

/// oracle: linking.test.ts qualified reference idea token produces document link
/// oracle: reqlan-namespace-import-links.ts resolveNamespaceImportReferenceLink
#[test]
fn namespace_drill_links_each_segment() {
    let root = scratch("namespace-drill");
    fs::write(root.join("configuration.rq"), "configuration_rqignore {\n}\n").unwrap();
    let host = root.join("host.rq");
    let source = "import \"./configuration.rq\" as configuration\nhost {\n    [configuration.configuration_rqignore]\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&uri, source.into());
    let found = messages(&mut session, &uri);
    assert!(found.iter().all(|message| !message.contains("IdeaDeclaration")), "{found:?}");
    let links = session.links(&uri);
    let qualifier = links
        .iter()
        .find(|link| text_at(source, &link.range) == "configuration")
        .expect("qualifier link");
    let leaf = links
        .iter()
        .find(|link| text_at(source, &link.range) == "configuration_rqignore")
        .expect("leaf link");
    assert!(qualifier.target.as_ref().is_some_and(|target| {
        target.path().ends_with("configuration.rq") && target.fragment().is_none()
    }));
    assert!(leaf.target.as_ref().is_some_and(|target| {
        target.path().ends_with("configuration.rq")
            && target.fragment().is_some_and(|line| line.starts_with('L'))
    }));
    assert!(links.iter().all(|link| {
        let text = text_at(source, &link.range);
        text != "configuration.configuration_rqignore"
            && !text.contains("configuration.configuration")
    }));
    let _ = fs::remove_dir_all(&root);
}

/// oracle: validating.test.ts reports an error when an imported idea does not exist in the target file
#[test]
fn namespace_drill_missing_leaf_is_unresolved() {
    let root = scratch("namespace-missing-leaf");
    fs::write(root.join("configuration.rq"), "configuration_rqignore {\n}\n").unwrap();
    let host = root.join("host.rq");
    let source = "import \"./configuration.rq\" as configuration\nhost {\n    [configuration.missing_leaf]\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&uri, source.into());
    let diags = session.diagnostics(&uri);
    let leaf: Vec<_> = diags
        .iter()
        .filter(|diagnostic| {
            diagnostic.message
                == "Could not resolve reference to IdeaDeclaration named 'missing_leaf'."
        })
        .collect();
    assert_eq!(leaf.len(), 1, "{diags:?}");
    assert_eq!(text_at(source, &leaf[0].range), "missing_leaf");
    let links = session.links(&uri);
    assert!(links.iter().any(|link| text_at(source, &link.range) == "configuration"), "{links:?}");
    assert!(links.iter().all(|link| text_at(source, &link.range) != "missing_leaf"), "{links:?}");
    let _ = fs::remove_dir_all(&root);
}

/// oracle: imports.rq import_from — each import token is its own link
#[test]
fn from_import_tokens_link_independently() {
    let root = scratch("import-tokens");
    fs::write(root.join("links-to-file.rq"), "ishouldlink {\n}\nishouldbeasecondlink {\n}\n")
        .unwrap();
    let host = root.join("host.rq");
    let source = "from \"./links-to-file.rq\" import ishouldlink, ishouldbeasecondlink as ishouldbeathirdvalidlink\nhost {\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&uri, source.into());
    let found = messages(&mut session, &uri);
    assert!(found.iter().all(|message| !message.contains("IdeaDeclaration")), "{found:?}");
    let links = session.links(&uri);
    let by_text = |name: &str| {
        links
            .iter()
            .find(|link| text_at(source, &link.range) == name)
            .unwrap_or_else(|| panic!("missing link for {name}: {links:?}"))
    };
    let path = by_text("\"./links-to-file.rq\"");
    assert!(path.target.as_ref().is_some_and(|target| {
        target.path().ends_with("links-to-file.rq") && target.fragment().is_none()
    }));
    let first = by_text("ishouldlink");
    let second = by_text("ishouldbeasecondlink");
    let alias = by_text("ishouldbeathirdvalidlink");
    for link in [first, second, alias] {
        assert!(link.target.as_ref().is_some_and(|target| {
            target.path().ends_with("links-to-file.rq")
                && target.fragment().is_some_and(|line| line.starts_with('L'))
        }));
    }
    let second_target = second.target.clone();
    assert_eq!(alias.target, second_target);
    assert!(links.iter().all(|link| {
        let text = text_at(source, &link.range);
        text != "from" && text != "import" && text != "as"
    }));
    let _ = fs::remove_dir_all(&root);
}

/// oracle: linking.test.ts namespace import bracket reference links only the alias name
#[test]
fn namespace_alias_is_a_file_link() {
    let root = scratch("namespace");
    fs::write(root.join("lib.rq"), "beta {\n}\n").unwrap();
    let host = root.join("host.rq");
    let source = "import \"./lib.rq\" as Lib\nhost {\n    [Lib]\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&uri, source.into());
    let found = messages(&mut session, &uri);
    assert!(found.iter().all(|message| !message.contains("IdeaDeclaration")), "{found:?}");
    let links = session.links(&uri);
    let alias: Vec<_> = links.iter().filter(|link| text_at(source, &link.range) == "Lib").collect();
    assert_eq!(alias.len(), 2, "{links:?}");
    assert!(alias.iter().all(|link| {
        link.target
            .as_ref()
            .is_some_and(|target| target.path().ends_with("lib.rq") && target.fragment().is_none())
    }));
    let _ = fs::remove_dir_all(&root);
}

/// oracle: inlay-hints.test.ts formats inbound referencers as an inlayed attribute
#[test]
fn formats_inbound_referencers_as_an_inlayed_attribute() {
    let mut session = Session::new();
    let uri = "file:///target.rq";
    session.open(uri, "target {\n}\n".into());
    session.set_reference_inlay_hints(true);
    session.note_inbound(
        uri,
        vec![(
            "target".into(),
            vec![
                referencer("beta", "file:///beta.rq", 3),
                referencer("alpha", "file:///alpha.rq", 1),
            ],
        )],
        Vec::new(),
    );
    let hints = session.inlays(uri);
    assert_eq!(hints.len(), 1, "{hints:?}");
    assert_eq!(hints[0].position, Position { line: 0, character: 6 });
    assert_eq!(hint_text(&hints[0].label), "@referenced-by: (alpha, beta)");
    let tooltip = hint_tooltip(&hints[0]);
    assert!(tooltip.starts_with("**Referenced by**\n\n"), "{tooltip}");
    assert!(tooltip.contains("[alpha](file:///alpha.rq#L2)"), "{tooltip}");
    assert!(tooltip.contains("[beta](file:///beta.rq#L4)"), "{tooltip}");
}

/// oracle: inlay-hints.test.ts backlink tooltip opens the real file URI when the path has a space
/// Inlay name click uses `reqlan.openInboundReferencer` (host openIndexFile), not Location.
/// rq:["../../../reqlan rq/extension/language/syntax/features-syntax-highlighting.rq".traceable_inlay_hints]
#[test]
fn backlink_inlay_command_and_tooltip_encode_spaces_like_gotos() {
    let mut session = Session::new();
    let uri = "file:///target.rq";
    session.open(uri, "target {\n}\n".into());
    session.set_reference_inlay_hints(true);
    let spaced = "file:///workspace/reqlan rq/cli/cli_package.rq";
    let encoded = Url::from_file_path("/workspace/reqlan rq/cli/cli_package.rq").unwrap();
    session.note_inbound(
        uri,
        vec![("target".into(), vec![referencer("cli_package", spaced, 11)])],
        Vec::new(),
    );
    let hints = session.inlays(uri);
    let tooltip = hint_tooltip(&hints[0]);
    let expected = format!("[cli_package]({}#L12)", encoded.as_str());
    assert!(tooltip.contains(&expected), "{tooltip}");
    assert!(!tooltip.contains("file:///workspace/reqlan#"), "{tooltip}");
    assert!(!tooltip.contains("reqlan rq"), "{tooltip}");

    let lsp_types::InlayHintLabel::LabelParts(parts) = &hints[0].label else {
        panic!("label parts");
    };
    let part = parts.iter().find(|part| part.value == "cli_package").expect("name part");
    assert!(part.location.is_none(), "click must use command, not Location");
    let command = part.command.as_ref().expect("inlay open command");
    assert_eq!(command.command, "reqlan.openInboundReferencer");
    let args = command.arguments.as_ref().expect("command args");
    assert_eq!(args[0], serde_json::json!(encoded.as_str()));
    assert_eq!(args[1], serde_json::json!(11));
}

fn hint_tooltip(hint: &lsp_types::InlayHint) -> String {
    match &hint.tooltip {
        Some(lsp_types::InlayHintTooltip::MarkupContent(markup)) => markup.value.clone(),
        other => panic!("markdown tooltip, got {other:?}"),
    }
}

/// oracle: inlay-hints.test.ts truncates long referencer lists with a remainder suffix
#[test]
fn truncates_long_referencer_lists_with_a_remainder_suffix() {
    let mut session = Session::new();
    let uri = "file:///target.rq";
    session.open(uri, "target {\n}\n".into());
    session.set_reference_inlay_hints(true);
    session.note_inbound(
        uri,
        vec![(
            "target".into(),
            vec![
                referencer("e", "file:///e.rq", 4),
                referencer("d", "file:///d.rq", 3),
                referencer("c", "file:///c.rq", 2),
                referencer("b", "file:///b.rq", 1),
                referencer("a", "file:///a.rq", 0),
            ],
        )],
        Vec::new(),
    );
    let hints = session.inlays(uri);
    assert_eq!(hint_text(&hints[0].label), "@referenced-by: (a, b, c, +2 more)");
    let tooltip = hint_tooltip(&hints[0]);
    assert!(tooltip.contains("[e](file:///e.rq#L5)"), "{tooltip}");
    assert!(tooltip.contains("[a](file:///a.rq#L1)"), "{tooltip}");
}

/// oracle: inlay-hints.test.ts omits the attribute when there are no inbound referencers
#[test]
fn omits_the_inlay_when_there_are_no_inbound_referencers() {
    let mut session = Session::new();
    let uri = "file:///target.rq";
    session.open(uri, "target {\n}\n".into());
    assert!(session.inlays(uri).is_empty());
}

/// rq:["../../../reqlan rq/core_analysis/check.rq".check_qualified_missing_idea]
/// rq:["../../../reqlan rq/language/imports.rq".import_namespace]
/// rq:["../../../reqlan rq/core_analysis/rust_port.rq".golden_corpus]
#[test]
fn golden_corpus_import_alias_is_not_an_unresolved_idea() {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../testdata/golden-corpus/language/import-alias-qualified");
    let host = root.join("host.rq");
    let source = fs::read_to_string(&host).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&uri, source);
    let found = messages(&mut session, &uri);
    assert!(found.iter().all(|message| !message.contains("analysis_runtime")), "{found:?}");
    assert!(found.iter().any(|message| message.contains("missing_leaf")), "{found:?}");
}

/// rq:["../../../reqlan rq/core_analysis/check.rq".check_qualified_missing_file]
#[test]
fn missing_qualified_rq_file_reports_unresolved_idea() {
    let root = scratch("missing-qualified-rq");
    let host = root.join("host.rq");
    let source = "host {\n    [\"non-existant-file.rq\".idea]\n}\n";
    fs::write(&host, source).unwrap();
    let uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&uri, source.into());
    let diags = session.diagnostics(&uri);
    let found: Vec<_> = diags.iter().map(|d| d.message.clone()).collect();
    assert!(
        found.iter().any(|m| m == "Could not resolve file reference 'non-existant-file.rq'."),
        "expected file reference for missing .rq file, got: {found:?}"
    );
    assert!(
        !found.iter().any(|m| m.contains("Could not resolve import")),
        "LSP does not report an unresolvable import for a qualified file ref: {found:?}"
    );
    let _ = fs::remove_dir_all(&root);
}
