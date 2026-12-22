//! Code-action parity with `packages/language/test/code-actions.test.ts`.
//! rq:["../../../reqlan rq/extension/language/support/language-server-rust.rq".language_server_rust]
use lsp_types::{CodeActionOrCommand, Position, Range, Url};
use reqlan_index::{index_one_file, IndexStore};
use reqlan_lsp::Session;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

fn scratch(name: &str) -> PathBuf {
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
    let path = std::env::temp_dir().join(format!("reqlan-lsp-actions-{name}-{nanos}"));
    fs::create_dir_all(&path).unwrap();
    path
}

fn file_uri(path: &Path) -> String {
    Url::from_file_path(path).unwrap().to_string()
}

fn point(line: u32, character: u32) -> Range {
    Range { start: Position { line, character }, end: Position { line, character } }
}

fn titles(actions: &[CodeActionOrCommand]) -> Vec<&str> {
    actions
        .iter()
        .filter_map(|action| match action {
            CodeActionOrCommand::CodeAction(action) => Some(action.title.as_str()),
            CodeActionOrCommand::Command(_) => None,
        })
        .collect()
}

fn code_action<'a>(actions: &'a [CodeActionOrCommand], title: &str) -> &'a lsp_types::CodeAction {
    actions
        .iter()
        .find_map(|action| match action {
            CodeActionOrCommand::CodeAction(action) if action.title == title => Some(action),
            _ => None,
        })
        .unwrap_or_else(|| panic!("missing {title} in {}", titles(actions).join(" | ")))
}

fn edit_text(action: &lsp_types::CodeAction) -> String {
    action
        .edit
        .as_ref()
        .and_then(|edit| edit.changes.as_ref())
        .and_then(|changes| changes.values().next())
        .and_then(|edits| edits.first())
        .map(|edit| edit.new_text.clone())
        .unwrap_or_default()
}

// Oracle: offers ignore-error quick fix on a line with a linking error
#[test]
fn offers_ignore_error_quick_fix_on_a_line_with_a_linking_error() {
    let mut session = Session::new();
    let uri = "file:///ignore.rq";
    session.open(uri, "consumer {\n    [missing_target]\n}\n".into());
    let diagnostics = session.diagnostics(uri);
    let unresolved: Vec<_> = diagnostics
        .into_iter()
        .filter(|diagnostic| diagnostic.message.contains("Could not resolve reference"))
        .collect();
    let actions = session.code_actions_for(uri, unresolved[0].range, &unresolved, &[]);
    let ignore = code_action(&actions, "Ignore error with //rq-ignore-error");
    assert_eq!(ignore.kind.as_ref().map(|kind| kind.as_str()), Some("quickfix"));
    assert_eq!(edit_text(ignore), "    //rq-ignore-error\n");
}

// Oracle: omits ignore-error when only refactor is requested
#[test]
fn omits_ignore_error_when_only_refactor_is_requested() {
    let mut session = Session::new();
    let uri = "file:///ignore-refactor.rq";
    session.open(uri, "consumer {\n    [missing_target]\n}\n".into());
    let diagnostics = session.diagnostics(uri);
    let actions =
        session.code_actions_for(uri, diagnostics[0].range, &diagnostics, &["refactor".into()]);
    assert!(!titles(&actions).contains(&"Ignore error with //rq-ignore-error"));
}

// Oracle: creates the missing idea below the containing idea when only one is unresolved
#[test]
fn creates_the_missing_idea_below_the_containing_idea() {
    let mut session = Session::new();
    let uri = "file:///create-one.rq";
    session.open(uri, "consumer {\n    See [missing_target] here.\n}\n".into());
    let actions = session.code_actions_for(uri, point(1, 4), &[], &[]);
    let create = code_action(&actions, "Create 'missing_target' below");
    assert_eq!(create.kind.as_ref().map(|kind| kind.as_str()), Some("quickfix"));
    assert!(!titles(&actions).contains(&"Create all unresolved ideas below"));
    assert_eq!(edit_text(create), "\n\nmissing_target {\n    \n}\n");
}

// Oracle: offers all or a specific unresolved idea when the caret idea has several
#[test]
fn offers_all_or_a_specific_unresolved_idea() {
    let mut session = Session::new();
    let uri = "file:///create-many.rq";
    session.open(uri, "consumer {\n    [alpha_missing] and [beta_missing]\n}\n".into());
    let actions = session.code_actions_for(uri, point(1, 20), &[], &[]);
    let found = titles(&actions);
    assert!(found.contains(&"Create all unresolved ideas below"), "{found:?}");
    assert!(found.contains(&"Create 'alpha_missing' below"), "{found:?}");
    assert!(found.contains(&"Create 'beta_missing' below"), "{found:?}");
    assert_eq!(
        edit_text(code_action(&actions, "Create all unresolved ideas below")),
        "\n\nalpha_missing {\n    \n}\n\nbeta_missing {\n    \n}\n"
    );
    assert_eq!(
        edit_text(code_action(&actions, "Create 'alpha_missing' below")),
        "\n\nalpha_missing {\n    \n}\n"
    );
}

// Oracle: omits create-below when the caret idea has no unresolved local references
#[test]
fn omits_create_below_when_the_caret_idea_has_no_unresolved_local_references() {
    let mut session = Session::new();
    let uri = "file:///no-unresolved.rq";
    session.open(uri, "alpha {\n    [missing_target]\n}\nbeta {\n    local body\n}\n".into());
    let actions = session.code_actions_for(uri, point(3, 6), &[], &[]);
    assert!(
        titles(&actions).iter().all(|title| !title.contains("below")),
        "{:?}",
        titles(&actions)
    );
}

// Oracle: omits create-below for a qualified unresolved reference
#[test]
fn omits_create_below_for_a_qualified_unresolved_reference() {
    let mut session = Session::new();
    let uri = "file:///qualified.rq";
    session.open(uri, "consumer {\n    [\"./missing.rq\".ghost]\n}\n".into());
    let diagnostics = session.diagnostics(uri);
    let actions = session.code_actions_for(uri, point(1, 8), &diagnostics, &[]);
    assert!(
        titles(&actions).iter().all(|title| !title.contains("below")),
        "{:?}",
        titles(&actions)
    );
}

// Oracle: omits create-below when only refactor is requested
#[test]
fn omits_create_below_when_only_refactor_is_requested() {
    let mut session = Session::new();
    let uri = "file:///create-refactor.rq";
    session.open(uri, "consumer {\n    [missing_target]\n}\n".into());
    let diagnostics = session.diagnostics(uri);
    let actions =
        session.code_actions_for(uri, diagnostics[0].range, &diagnostics, &["refactor".into()]);
    assert!(titles(&actions).iter().all(|title| !title.contains("below")));
}

// Oracle: offers add-import and rewrite when a matching idea exists elsewhere
#[test]
fn offers_add_import_and_rewrite_when_a_matching_idea_exists_elsewhere() {
    let root = scratch("import");
    fs::create_dir_all(root.join("lib")).unwrap();
    fs::create_dir_all(root.join("app")).unwrap();
    let shared = root.join("lib").join("shared.rq");
    let consumer = root.join("app").join("consumer.rq");
    fs::write(&shared, "shared_idea {\n}\n").unwrap();
    let shared_uri = file_uri(&shared);
    let consumer_uri = file_uri(&consumer);
    let mut session = Session::new();
    session.open(&shared_uri, "shared_idea {\n}\n".into());
    session.open(&consumer_uri, "consumer {\n    [shared_idea]\n}\n".into());
    let diagnostics = session.diagnostics(&consumer_uri);
    let unresolved: Vec<_> = diagnostics
        .into_iter()
        .filter(|diagnostic| diagnostic.message.contains("shared_idea"))
        .collect();
    let actions = session.code_actions_for(&consumer_uri, unresolved[0].range, &unresolved, &[]);
    let add = code_action(&actions, "Add import from \"../lib/shared.rq\"");
    assert_eq!(add.is_preferred, Some(true));
    assert_eq!(edit_text(add), "from \"../lib/shared.rq\" import shared_idea\n\n");
    let rewrite = code_action(&actions, "Change to [\"../lib/shared.rq\".shared_idea]");
    assert_eq!(edit_text(rewrite), "\"../lib/shared.rq\".shared_idea");
    let _ = fs::remove_dir_all(root);
}

// Oracle: uses ideas-index matches when documents are not loaded
#[test]
fn uses_ideas_index_matches_when_documents_are_not_loaded() {
    let root = scratch("index-closed");
    fs::create_dir_all(root.join(".reqlan")).unwrap();
    fs::create_dir_all(root.join("remote")).unwrap();
    fs::create_dir_all(root.join("app")).unwrap();
    let db = root.join(".reqlan").join("ideas-index.sqlite");
    let mut store = IndexStore::open(&db).unwrap();
    let catalog = root.join("remote").join("catalog.rq");
    fs::write(&catalog, "catalog_only {\n}\n").unwrap();
    index_one_file(&mut store, &root, catalog.to_str().unwrap()).unwrap();
    drop(store);

    let mut session = Session::new();
    session.set_workspace_folders(std::slice::from_ref(&root));
    let uri = file_uri(&root.join("app").join("consumer.rq"));
    session.open(&uri, "consumer {\n    [catalog_only]\n}\n".into());
    let diagnostics = session.diagnostics(&uri);
    let unresolved: Vec<_> = diagnostics
        .into_iter()
        .filter(|diagnostic| diagnostic.message.contains("catalog_only"))
        .collect();
    let actions = session.code_actions_for(&uri, unresolved[0].range, &unresolved, &[]);
    let add = actions
        .iter()
        .find_map(|action| match action {
            CodeActionOrCommand::CodeAction(action) if action.title.contains("Add import from") => {
                Some(action)
            }
            _ => None,
        })
        .expect("add import");
    assert!(edit_text(add).contains("import catalog_only"), "{}", edit_text(add));
    assert!(edit_text(add).contains("../remote/catalog.rq"), "{}", edit_text(add));
    let _ = fs::remove_dir_all(root);
}

// Oracle: search and create actions invoke extension commands
#[test]
fn search_and_create_actions_invoke_extension_commands() {
    let mut session = Session::new();
    let uri = "file:///search-create.rq";
    session.open(uri, "consumer {\n    [missing_target]\n}\n".into());
    let diagnostics = session.diagnostics(uri);
    let unresolved: Vec<_> = diagnostics
        .into_iter()
        .filter(|diagnostic| diagnostic.message.contains("missing_target"))
        .collect();
    let actions = session.code_actions_for(uri, unresolved[0].range, &unresolved, &[]);
    let search = code_action(&actions, "Search for idea to replace 'missing_target'…");
    assert_eq!(
        search.command.as_ref().map(|command| command.command.as_str()),
        Some("reqlan.searchReference")
    );
    assert!(search.command.as_ref().is_some_and(|command| command.arguments.is_none()));
    let create = code_action(&actions, "Create 'missing_target' in a new file and import it…");
    let command = create.command.as_ref().unwrap();
    assert_eq!(command.command, "reqlan.importError.createFile");
    let args = command.arguments.as_ref().unwrap();
    assert_eq!(args[0]["documentUri"], uri);
    assert_eq!(args[0]["refText"], "missing_target");
    assert!(args[0].get("range").is_some());
}

// Oracle: appends to an existing from-import for the same path
#[test]
fn appends_to_an_existing_from_import_for_the_same_path() {
    let host = "from \"./lib.rq\" import alpha\nhost {\n    [beta]\n}\n";
    let applied = add_import_applied(host, "Add import from \"./lib.rq\"");
    assert_eq!(applied, "from \"./lib.rq\" import alpha, beta\nhost {\n    [beta]\n}\n");
}

// Oracle: appends after an aliased specifier on the same from-import line
#[test]
fn appends_after_aliased_specifier_on_existing_from_import() {
    let host = "from \"./lib.rq\" import alpha as a\nhost {\n    [beta]\n}\n";
    let applied = add_import_applied(host, "Add import from \"./lib.rq\"");
    assert_eq!(applied, "from \"./lib.rq\" import alpha as a, beta\nhost {\n    [beta]\n}\n");
}

// Oracle: offers search code action when cursor is inside a resolved reference
#[test]
fn offers_search_code_action_when_cursor_is_inside_a_resolved_reference() {
    let mut session = Session::new();
    let uri = "file:///resolved.rq";
    session.open(uri, "alpha {\n}\nbeta {\n    see [alpha]\n}\n".into());
    let actions = session.code_actions_for(uri, point(3, 10), &[], &[]);
    let search = code_action(&actions, "Search for idea to replace 'alpha'…");
    assert_eq!(search.kind.as_ref().map(|kind| kind.as_str()), Some("refactor"));
    assert_eq!(
        search.command.as_ref().map(|command| command.command.as_str()),
        Some("reqlan.searchReference")
    );
    assert!(search.command.as_ref().is_some_and(|command| command.arguments.is_none()));
}

// Oracle: offers wrap code action for a prose selection
#[test]
fn offers_wrap_code_action_for_a_prose_selection() {
    let mut session = Session::new();
    let uri = "file:///wrap.rq";
    session.open(uri, "consumer {\n    Turn showcase into a reference later.\n}\n".into());
    let range = Range {
        start: Position { line: 1, character: 9 },
        end: Position { line: 1, character: 17 },
    };
    let actions = session.code_actions_for(uri, range, &[], &[]);
    let wrap = code_action(&actions, "Wrap 'showcase' as idea reference…");
    assert_eq!(
        wrap.command.as_ref().map(|command| command.command.as_str()),
        Some("reqlan.searchReference")
    );
    assert_eq!(wrap.kind.as_ref().map(|kind| kind.as_str()), Some("refactor"));
}

// Oracle: wraps the word under the cursor when selection is empty
#[test]
fn wraps_the_word_under_the_cursor_when_selection_is_empty() {
    let mut session = Session::new();
    let uri = "file:///wrap-word.rq";
    session.open(uri, "consumer {\n    Turn showcase into a reference later.\n}\n".into());
    let actions = session.code_actions_for(uri, point(1, 12), &[], &[]);
    assert!(
        titles(&actions).contains(&"Wrap 'showcase' as idea reference…"),
        "{:?}",
        titles(&actions)
    );
}

// Oracle: offers move and delete actions at an idea declaration
#[test]
fn offers_move_and_delete_actions_at_an_idea_declaration() {
    let mut session = Session::new();
    let uri = "file:///refactor.rq";
    session.open(uri, "alpha {\n    body\n}\n".into());
    let actions = session.code_actions_for(uri, point(0, 1), &[], &[]);
    let delete = code_action(&actions, "Delete idea 'alpha' and update references");
    assert_eq!(
        delete.command.as_ref().map(|command| command.command.as_str()),
        Some("reqlan.refactor.deleteIdea")
    );
    let move_idea = code_action(&actions, "Move idea 'alpha' to another file…");
    assert_eq!(
        move_idea.command.as_ref().map(|command| command.command.as_str()),
        Some("reqlan.refactor.moveIdea")
    );
    let move_content = code_action(&actions, "Move idea 'alpha' content to another file…");
    assert_eq!(
        move_content.command.as_ref().map(|command| command.command.as_str()),
        Some("reqlan.refactor.moveIdeaContent")
    );
    let args = delete.command.as_ref().unwrap().arguments.as_ref().unwrap();
    assert_eq!(args[0]["documentUri"], uri);
    assert_eq!(args[0]["ideaName"], "alpha");
    assert!(args[0].get("range").is_some());
}

// Oracle: offers barrel page source action when the file has top-level ideas
#[test]
fn offers_barrel_page_source_action_when_the_file_has_top_level_ideas() {
    let mut session = Session::new();
    let uri = "file:///barrel.rq";
    session.open(uri, "alpha {\n}\n".into());
    let actions = session.code_actions_for(uri, point(0, 0), &[], &[]);
    let barrel = code_action(&actions, "Barrel page into container…");
    assert_eq!(barrel.kind.as_ref().map(|kind| kind.as_str()), Some("source.barrelPage"));
    assert_eq!(
        barrel.command.as_ref().map(|command| command.command.as_str()),
        Some("reqlan.barrelPage")
    );
    assert!(barrel.command.as_ref().is_some_and(|command| command.arguments.is_none()));
}

// Oracle: omits barrel page when only quickfix is requested or there are no ideas
#[test]
fn omits_barrel_page_when_only_quickfix_is_requested_or_there_are_no_ideas() {
    let mut session = Session::new();
    let uri = "file:///barrel-omit.rq";
    session.open(uri, "alpha {\n}\n".into());
    let quickfix = session.code_actions_for(uri, point(0, 0), &[], &["quickfix".into()]);
    assert!(!titles(&quickfix).contains(&"Barrel page into container…"));
    session.open(uri, "\n".into());
    let empty = session.code_actions_for(uri, point(0, 0), &[], &[]);
    assert!(!titles(&empty).contains(&"Barrel page into container…"));
}

// Index rows supply the same add-import path as an open buffer.
#[test]
fn offers_add_import_from_the_ideas_index() {
    let root = scratch("index-import");
    fs::create_dir_all(root.join(".reqlan")).unwrap();
    let db = root.join(".reqlan").join("ideas-index.sqlite");
    let mut store = IndexStore::open(&db).unwrap();
    let lib = root.join("lib.rq");
    fs::write(&lib, "indexed_idea {\n}\n").unwrap();
    index_one_file(&mut store, &root, lib.to_str().unwrap()).unwrap();
    drop(store);

    let mut session = Session::new();
    session.set_workspace_folders(std::slice::from_ref(&root));
    let uri = file_uri(&root.join("host.rq"));
    session.open(&uri, "host {\n    [indexed_idea]\n}\n".into());
    let diagnostics = session.diagnostics(&uri);
    let unresolved: Vec<_> =
        diagnostics.into_iter().filter(|d| d.message.contains("indexed_idea")).collect();
    let actions = session.code_actions_for(&uri, unresolved[0].range, &unresolved, &[]);
    let add = code_action(&actions, "Add import from \"./lib.rq\"");
    assert!(edit_text(add).contains("import indexed_idea"));
    let _ = fs::remove_dir_all(root);
}

fn first_edit(action: &lsp_types::CodeAction) -> &lsp_types::TextEdit {
    action
        .edit
        .as_ref()
        .and_then(|edit| edit.changes.as_ref())
        .and_then(|changes| changes.values().next())
        .and_then(|edits| edits.first())
        .expect("expected text edit")
}

fn apply_text_edit(text: &str, edit: &lsp_types::TextEdit) -> String {
    let lines: Vec<&str> = text.split('\n').collect();
    let start_line = edit.range.start.line as usize;
    let start_char = edit.range.start.character as usize;
    let end_line = edit.range.end.line as usize;
    let end_char = edit.range.end.character as usize;
    let mut start_off = 0usize;
    for (index, line) in lines.iter().enumerate() {
        if index == start_line {
            start_off += start_char.min(line.len());
            break;
        }
        start_off += line.len() + 1;
    }
    let mut end_off = 0usize;
    for (index, line) in lines.iter().enumerate() {
        if index == end_line {
            end_off += end_char.min(line.len());
            break;
        }
        end_off += line.len() + 1;
    }
    format!("{}{}{}", &text[..start_off], edit.new_text, &text[end_off..])
}

fn add_import_applied(host_text: &str, title: &str) -> String {
    let root = scratch("add-import-cases");
    let lib = root.join("lib.rq");
    let other = root.join("other.rq");
    let host = root.join("host.rq");
    fs::write(&lib, "beta {\n}\n").unwrap();
    fs::write(&other, "alpha {\n}\n").unwrap();
    let host_uri = file_uri(&host);
    let mut session = Session::new();
    session.open(&file_uri(&lib), "beta {\n}\n".into());
    session.open(&file_uri(&other), "alpha {\n}\n".into());
    session.open(&host_uri, host_text.into());
    let diagnostics = session.diagnostics(&host_uri);
    let unresolved: Vec<_> =
        diagnostics.into_iter().filter(|d| d.message.contains("'beta'")).collect();
    assert!(!unresolved.is_empty(), "expected unresolved beta");
    let actions = session.code_actions_for(&host_uri, unresolved[0].range, &unresolved, &[]);
    let add = code_action(&actions, title);
    let applied = apply_text_edit(host_text, first_edit(add));
    let _ = fs::remove_dir_all(root);
    applied
}

// Oracle: inserts a new from-import after an existing different-path from-import (blank line kept)
#[test]
fn inserts_new_from_import_after_existing_from_import_with_blank_line() {
    let host = "from \"./other.rq\" import alpha\n\nhost {\n    [beta]\n}\n";
    let applied = add_import_applied(host, "Add import from \"./lib.rq\"");
    assert_eq!(
        applied,
        "from \"./other.rq\" import alpha\nfrom \"./lib.rq\" import beta\n\nhost {\n    [beta]\n}\n"
    );
}

// Oracle: inserts a new from-import after an existing from-import with no blank line
#[test]
fn inserts_new_from_import_after_existing_from_import_without_blank_line() {
    let host = "from \"./other.rq\" import alpha\nhost {\n    [beta]\n}\n";
    let applied = add_import_applied(host, "Add import from \"./lib.rq\"");
    assert_eq!(
        applied,
        "from \"./other.rq\" import alpha\nfrom \"./lib.rq\" import beta\nhost {\n    [beta]\n}\n"
    );
}

// Oracle: inserts a new from-import after an existing namespace import
#[test]
fn inserts_new_from_import_after_existing_namespace_import() {
    let host = "import \"./other.rq\" as other\n\nhost {\n    [beta]\n}\n";
    let applied = add_import_applied(host, "Add import from \"./lib.rq\"");
    assert_eq!(
        applied,
        "import \"./other.rq\" as other\nfrom \"./lib.rq\" import beta\n\nhost {\n    [beta]\n}\n"
    );
}

const CREATE_ALL_IN_FILE: &str = "Create all unresolved ideas in this file";
const CREATE_ALL_IN_NEW_FILE: &str = "Create all unresolved ideas in a new file…";

// Oracle: appends every unresolved local idea at the end of the file
#[test]
fn appends_every_unresolved_local_idea_at_the_end_of_the_file() {
    let mut session = Session::new();
    let uri = "file:///create-all.rq";
    let text = "alpha {\n    [beta_missing]\n}\ngamma {\n    [delta_missing]\n}\n";
    session.open(uri, text.into());
    let actions = session.code_actions_for(uri, point(4, 6), &[], &[]);
    let found = titles(&actions);
    assert!(found.contains(&CREATE_ALL_IN_FILE), "{found:?}");
    assert!(found.contains(&"Create 'delta_missing' below"), "{found:?}");
    assert!(!found.contains(&"Create 'beta_missing' below"), "{found:?}");
    let create = code_action(&actions, CREATE_ALL_IN_FILE);
    assert_eq!(create.kind.as_ref().map(|kind| kind.as_str()), Some("quickfix"));
    assert_eq!(edit_text(create), "\nbeta_missing {\n    \n}\n\ndelta_missing {\n    \n}\n");
    let edit = create.edit.as_ref().unwrap().changes.as_ref().unwrap().values().next().unwrap();
    assert_eq!(edit[0].range.start, Position { line: 6, character: 0 });
    assert_eq!(edit[0].range.end, Position { line: 6, character: 0 });
}

// Oracle: offers one new file for every unresolved local idea
#[test]
fn offers_one_new_file_for_every_unresolved_local_idea() {
    let mut session = Session::new();
    let uri = "file:///create-all-new.rq";
    session.open(uri, "alpha {\n    [beta_missing]\n}\ngamma {\n    [delta_missing]\n}\n".into());
    let actions = session.code_actions_for(uri, point(0, 0), &[], &[]);
    let create = code_action(&actions, CREATE_ALL_IN_NEW_FILE);
    assert_eq!(create.kind.as_ref().map(|kind| kind.as_str()), Some("quickfix"));
    let command = create.command.as_ref().unwrap();
    assert_eq!(command.command, "reqlan.importError.createFile");
    let args = command.arguments.as_ref().unwrap();
    assert_eq!(args[0]["documentUri"], uri);
    assert_eq!(args[0]["refText"], "beta_missing");
    let names = args[0]["refTexts"].as_array().unwrap();
    assert_eq!(names.len(), 2);
    assert_eq!(names[0], "beta_missing");
    assert_eq!(names[1], "delta_missing");
}

// Oracle: creates one stub when the same unresolved name occurs twice
#[test]
fn creates_one_stub_when_the_same_unresolved_name_occurs_twice() {
    let mut session = Session::new();
    let uri = "file:///create-all-dup.rq";
    session.open(uri, "alpha {\n    [beta_missing]\n}\ngamma {\n    [beta_missing]\n}\n".into());
    let actions = session.code_actions_for(uri, point(0, 0), &[], &[]);
    let text = edit_text(code_action(&actions, CREATE_ALL_IN_FILE));
    assert_eq!(text.matches("beta_missing").count(), 1, "{text}");
    let args = code_action(&actions, CREATE_ALL_IN_NEW_FILE)
        .command
        .as_ref()
        .unwrap()
        .arguments
        .as_ref()
        .unwrap();
    assert_eq!(args[0]["refTexts"].as_array().unwrap().len(), 1);
}

// Oracle: omits file-level create when a qualified reference is unresolved
#[test]
fn omits_file_level_create_when_a_qualified_reference_is_unresolved() {
    let mut session = Session::new();
    let uri = "file:///create-all-qualified.rq";
    session.open(
        uri,
        "from \"./missing.rq\" import ghost\nconsumer {\n    [\"./missing.rq\".ghost]\n}\n".into(),
    );
    let diagnostics = session.diagnostics(uri);
    let actions = session.code_actions_for(uri, point(2, 8), &diagnostics, &[]);
    let found = titles(&actions);
    assert!(!found.contains(&CREATE_ALL_IN_FILE), "{found:?}");
    assert!(!found.contains(&CREATE_ALL_IN_NEW_FILE), "{found:?}");
}

// Oracle: omits file-level create when only refactor is requested
#[test]
fn omits_file_level_create_when_only_refactor_is_requested() {
    let mut session = Session::new();
    let uri = "file:///create-all-refactor.rq";
    session.open(uri, "alpha {\n    [beta_missing]\n}\n".into());
    let diagnostics = session.diagnostics(uri);
    let actions = session.code_actions_for(uri, point(1, 6), &diagnostics, &["refactor".into()]);
    assert!(titles(&actions).iter().all(|title| !title.starts_with("Create all unresolved")));
}

// Oracle: offers file-level create when the caret idea is resolved
#[test]
fn offers_file_level_create_when_the_caret_idea_is_resolved() {
    let mut session = Session::new();
    let uri = "file:///create-all-other.rq";
    session.open(uri, "alpha {\n    [beta_missing]\n}\nbeta {\n    local body\n}\n".into());
    let actions = session.code_actions_for(uri, point(3, 6), &[], &[]);
    let found = titles(&actions);
    assert!(found.iter().all(|title| !title.contains("below")), "{found:?}");
    assert!(found.contains(&CREATE_ALL_IN_FILE), "{found:?}");
    assert!(found.contains(&CREATE_ALL_IN_NEW_FILE), "{found:?}");
    assert_eq!(edit_text(code_action(&actions, CREATE_ALL_IN_FILE)), "\nbeta_missing {\n    \n}\n");
}

// Oracle: inserts a from-import at the top when the file has no imports
#[test]
fn inserts_from_import_at_top_when_file_has_no_imports() {
    let host = "host {\n    [beta]\n}\n";
    let applied = add_import_applied(host, "Add import from \"./lib.rq\"");
    assert_eq!(applied, "from \"./lib.rq\" import beta\n\nhost {\n    [beta]\n}\n");
}

// Oracle: offers file reference quick-fix suggestions for missing file references
#[test]
fn offers_file_ref_quick_fix_for_missing_file_reference() {
    let root = scratch("file-ref-quickfix");
    fs::create_dir_all(root.join("lib")).unwrap();
    let shared_lib = root.join("lib").join("shared.rq");
    fs::write(&shared_lib, "shared_idea {\n}\n").unwrap();

    let consumer = root.join("consumer.rq");
    fs::write(&consumer, "consumer {\n    [\"./lib/missing.rq\"]\n}\n").unwrap();

    let consumer_uri = file_uri(&consumer);
    let shared_lib_uri = file_uri(&shared_lib);

    let mut session = Session::new();
    session.set_workspace_folders(std::slice::from_ref(&root));
    session.open(&shared_lib_uri, "shared_idea {\n}\n".into());
    session.open(&consumer_uri, "consumer {\n    [\"./lib/missing.rq\"]\n}\n".into());

    let diagnostics = session.diagnostics(&consumer_uri);
    let file_ref_diags: Vec<_> = diagnostics
        .into_iter()
        .filter(|d| d.message.contains("Could not resolve file reference"))
        .collect();

    assert!(!file_ref_diags.is_empty(), "Expected at least one file reference diagnostic");

    let actions =
        session.code_actions_for(&consumer_uri, file_ref_diags[0].range, &file_ref_diags, &[]);

    // Should have at least one "Use \"...\"" quick-fix action
    let use_actions: Vec<&str> = titles(&actions)
        .into_iter()
        .filter(|t| t.starts_with("Use \"") && t.ends_with("\""))
        .collect();
    assert!(
        !use_actions.is_empty(),
        "Expected at least one 'Use \"...\"' quick-fix action, got: {:?}",
        titles(&actions)
    );

    // There should also be a "Search for file…" command action
    let has_search = actions.iter().any(|a| {
        matches!(
            a,
            CodeActionOrCommand::CodeAction(action) if action.title == "Search for file…"
        )
    });
    assert!(has_search, "Expected a 'Search for file…' command action");

    let _ = fs::remove_dir_all(root);
}

// Oracle: top file ref quick-fix is preferred when a workspace file shares trailing chars
#[test]
fn top_file_ref_quick_fix_is_preferred_on_trailing_match() {
    let root = scratch("file-ref-quickfix-preferred");

    // Create workspace files with different trailing-character overlap with "missing.rq"
    // "other.rq" shares ".rq" (3 chars) with "missing.rq"
    // "longer_match.rq" also shares ".rq" (3 chars) but is longer
    let other = root.join("other.rq");
    fs::write(&other, "other_idea {\n}\n").unwrap();

    let longer_match = root.join("longer_match.rq");
    fs::write(&longer_match, "longer_match_idea {\n}\n").unwrap();

    let consumer = root.join("consumer.rq");
    fs::write(&consumer, "consumer {\n    [\"./lib/missing.rq\"]\n}\n").unwrap();

    let consumer_uri = file_uri(&consumer);
    let other_uri = file_uri(&other);
    let longer_match_uri = file_uri(&longer_match);

    let mut session = Session::new();
    session.set_workspace_folders(std::slice::from_ref(&root));
    session.open(&other_uri, "other_idea {\n}\n".into());
    session.open(&longer_match_uri, "longer_match_idea {\n}\n".into());
    session.open(&consumer_uri, "consumer {\n    [\"./lib/missing.rq\"]\n}\n".into());

    let diagnostics = session.diagnostics(&consumer_uri);
    let file_ref_diags: Vec<_> = diagnostics
        .into_iter()
        .filter(|d| d.message.contains("Could not resolve file reference"))
        .collect();

    assert!(!file_ref_diags.is_empty(), "Expected at least one file reference diagnostic");

    let actions =
        session.code_actions_for(&consumer_uri, file_ref_diags[0].range, &file_ref_diags, &[]);

    let use_actions: Vec<&str> = titles(&actions)
        .into_iter()
        .filter(|t| t.starts_with("Use \"") && t.ends_with("\""))
        .collect();

    // Both files share ".rq" (3 chars), so they tie on score.
    // Tiebreaker is shorter path length: "other.rq" < "longer_match.rq"
    assert!(
        use_actions.first().copied() == Some("Use \"other.rq\""),
        "Top suggestion should be 'other.rq' (shorter path tiebreaker), got: {:?}",
        use_actions
    );

    // The top action should be preferred
    let top = code_action(&actions, use_actions.first().unwrap());
    assert_eq!(top.is_preferred, Some(true));

    let _ = fs::remove_dir_all(root);
}

// Oracle: file ref quick-fix is triggered for qualified reference with missing path
#[test]
fn file_ref_quick_fix_for_qualified_reference_with_missing_path() {
    let root = scratch("file-ref-qualified-missing-path");
    fs::create_dir_all(root.join("lib")).unwrap();

    let target_lib = root.join("lib").join("shared.rq");
    fs::write(&target_lib, "shared_idea {\n}\n").unwrap();

    let consumer = root.join("consumer.rq");
    // Qualified reference with path that does not exist; note the missing path prefix
    // referencing a nonexistent directory sibling
    fs::write(
        &consumer,
        "consumer {\n    [\"./lib/nonexistent/build_filter_issue.rq\".q2_rust_type_error]\n}\n",
    )
    .unwrap();

    let consumer_uri = file_uri(&consumer);
    let target_lib_uri = file_uri(&target_lib);

    let mut session = Session::new();
    session.set_workspace_folders(std::slice::from_ref(&root));
    session.open(&target_lib_uri, "shared_idea {\n}\n".into());
    session.open(
        &consumer_uri,
        "consumer {\n    [\"./lib/nonexistent/build_filter_issue.rq\".q2_rust_type_error]\n}\n"
            .into(),
    );

    let diagnostics = session.diagnostics(&consumer_uri);
    let file_ref_diags: Vec<_> = diagnostics
        .clone()
        .into_iter()
        .filter(|d| d.message.contains("Could not resolve file reference"))
        .collect();

    assert!(
        !file_ref_diags.is_empty(),
        "Expected at least one file reference diagnostic for qualified path: {:?}",
        diagnostics
    );

    // The diagnostic should cover the full span including the path part
    let diag = &file_ref_diags[0];
    assert!(
        diag.message.contains("nonexistent/build_filter_issue.rq"),
        "Diagnostic message should include authored path: {:?}",
        diag.message
    );

    let actions = session.code_actions_for(&consumer_uri, diag.range, &file_ref_diags, &[]);

    // Should offer "Use ..." quick-fix actions based on path matching
    let use_actions: Vec<&str> = titles(&actions)
        .into_iter()
        .filter(|t| t.starts_with("Use \"") && t.ends_with("\""))
        .collect();

    assert!(
        !use_actions.is_empty(),
        "Expected at least one 'Use \"...\"' quick-fix action for qualified ref, got: {:?}",
        titles(&actions)
    );

    // The edit replaces only the quoted path segment; the idea suffix is untouched text
    let use_action = actions.iter().find_map(|a| match a {
        CodeActionOrCommand::CodeAction(action) if action.title.starts_with("Use \"") => {
            Some(action)
        }
        _ => None,
    });
    let new_text = edit_text(use_action.expect("Use action"));
    assert_eq!(new_text, "\"lib/shared.rq\"", "{new_text}");

    let _ = fs::remove_dir_all(root);
}

// rq:["../../../reqlan rq/extension/language/support/features-imports.rq".file_ref_missing_quick_fix]
#[test]
fn offers_create_file_quick_fix_for_missing_file_references() {
    let root = scratch("file-ref-create");
    let consumer = root.join("consumer.rq");
    let text = "my_idea {\n    [\"./new/notes\"]\n    [\"./code.ts:anchor\"]\n}\n";
    fs::write(&consumer, text).unwrap();
    let consumer_uri = file_uri(&consumer);

    let mut session = Session::new();
    session.set_workspace_folders(std::slice::from_ref(&root));
    session.open(&consumer_uri, text.into());
    let diagnostics: Vec<_> = session
        .diagnostics(&consumer_uri)
        .into_iter()
        .filter(|d| d.message.contains("Could not resolve file reference"))
        .collect();
    assert_eq!(diagnostics.len(), 2, "{diagnostics:?}");

    for (diagnostic, shown, path) in [
        (&diagnostics[0], "./new/notes.rq", root.join("new").join("notes.rq")),
        (&diagnostics[1], "./code.ts", root.join("code.ts")),
    ] {
        let actions = session.code_actions_for(
            &consumer_uri,
            diagnostic.range,
            std::slice::from_ref(diagnostic),
            &[],
        );
        let action = code_action(&actions, &format!("Create file \"{shown}\""));
        let uri = Url::from_file_path(&path).unwrap();
        assert!(action.edit.is_none(), "a separate create edit can race the open");
        let create = action.command.as_ref().expect("create command");
        assert_eq!(create.command, "reqlan.createReferencedFile");
        assert_eq!(create.arguments, Some(vec![serde_json::Value::String(uri.to_string())]));
    }

    let _ = fs::remove_dir_all(root);
}
