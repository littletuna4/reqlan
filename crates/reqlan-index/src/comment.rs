// rq-ignore-error
//! Extract `rq:[idea]` / `rq:["path".idea]` comment references from non-`.rq` files.
//! rq:["../../../reqlan rq/indexer/indexer.rq".index_code_files]
//! rq:["../../../reqlan rq/language/syntax.rq".comment_reference]
//! rq:["../../../reqlan rq/language/imports.rq".configuration_import_root_alias]
//! rq:["../../../reqlan rq/extension/language/comment-references/functional-code-comment-references.rq".references_in_functional_code_comments]
//! rq:["../../../reqlan rq/core_analysis/check.rq".code_comment_syntax_errors]

use crate::extract::{extract_indexed_document, hash_text, ExtractOptions};
use crate::ids::edge_id;
use crate::path_resolve::is_rq_uri;
use crate::text::MAX_INDEX_FILE_BYTES;
use crate::types::{EdgeKind, EdgeRecord, IdeaSummary};
use reqlan_parse::{import_path_candidates, resolve_rq_path, ImportRootMapping};
use std::collections::{HashMap, HashSet};
use std::path::Path;

/// Bounded view over an idea row. `check` builds one compact catalog
/// ([CheckIdea]) and shares it across every phase instead of re-reading
/// [IndexStore::list_all_ideas] three times.
/// rq:["../../../reqlan rq/core_analysis/check_oom.rq".check_single_index_snapshot]
pub trait IdeaRef {
    fn id(&self) -> &str;
    fn name(&self) -> &str;
    fn file_uri(&self) -> &str;
}

impl IdeaRef for IdeaSummary {
    fn id(&self) -> &str {
        &self.id
    }
    fn name(&self) -> &str {
        &self.name
    }
    fn file_uri(&self) -> &str {
        &self.file_uri
    }
}

const CODE_FILE_EXTENSIONS: &[&str] = &[
    "ts", "tsx", "js", "jsx", "mjs", "cjs", "cts", "mts", "py", "pyi", "rs", "go", "java", "kt",
    "kts", "c", "h", "cpp", "cc", "cxx", "hpp", "cs", "rb", "php", "swift", "scala", "vue",
    "svelte", "md", "mdx", "json", "toml", "yml", "yaml", "sh", "bash", "zsh", "css", "scss",
    "less", "html", "xml", "graphql", "gql", "proto", "sql", "lua", "zig", "nim", "ex", "exs",
    "erl", "hs", "ml", "r", "jl", "dart", "pl", "pm",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommentReference {
    pub path: Option<String>,
    pub idea: String,
    /// Byte offset of `rq:` in the source.
    pub start: usize,
    /// Byte offset after the closing `]`.
    pub end: usize,
    pub line: u32,
    pub snippet: String,
}

/// Issue kind for a comment reference that does not match the comment grammar.
/// rq:["../../../reqlan rq/core_analysis/check.rq".code_comment_syntax_errors]
pub const COMMENT_SYNTAX_KIND: &str = "comment_syntax";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommentSyntaxError {
    pub line: u32,
    pub snippet: String,
    pub label: String,
}

pub(crate) struct CommentReferenceScan {
    pub references: Vec<CommentReference>,
    pub syntax_errors: Vec<CommentSyntaxError>,
}

pub fn is_comment_index_path(path: &Path) -> bool {
    let Some(ext) = path.extension().and_then(|ext| ext.to_str()) else {
        return false;
    };
    CODE_FILE_EXTENSIONS.iter().any(|allowed| ext.eq_ignore_ascii_case(allowed))
}

pub fn looks_like_comment_reference_source(source: &str) -> bool {
    source.contains("rq:")
}

pub fn too_large_for_comment_index(path: &Path) -> bool {
    std::fs::metadata(path).ok().map(|meta| meta.len() > MAX_INDEX_FILE_BYTES).unwrap_or(false)
}

pub fn parse_comment_reference_target(target: &str) -> Option<(Option<String>, String)> {
    parse_comment_reference_target_checked(target).ok()
}

pub fn find_comment_references_in_text(text: &str) -> Vec<CommentReference> {
    scan_comment_references(text).references
}

pub(crate) fn find_comment_syntax_errors(text: &str) -> Vec<CommentSyntaxError> {
    scan_comment_references(text).syntax_errors
}

pub(crate) fn scan_comment_references(text: &str) -> CommentReferenceScan {
    let mut references = Vec::new();
    let mut syntax_errors = Vec::new();
    for (start, end) in find_comment_spans(text) {
        let comment = &text[start..end];
        let mut search_offset = 0usize;
        while search_offset < comment.len() {
            let search = &comment[search_offset..];
            let Some(rel) = search.find("rq:") else {
                break;
            };
            let after_token = &search[rel + 3..];
            let ws = after_token.len() - after_token.trim_start().len();
            let after_ws = &after_token[ws..];
            if !after_ws.starts_with('[') {
                search_offset += rel + 3;
                continue;
            }
            let after_bracket = &after_ws[1..];
            let abs_start = start + search_offset + rel;
            let line = line_of_offset(text, abs_start);
            let snippet = snippet_for_line(text, abs_start);
            let bracket = find_unquoted_closing_bracket(after_bracket);
            let Some(close) = bracket.close else {
                let token = search[rel..].trim_end();
                let reason = if bracket.in_string {
                    CommentTargetError::UnclosedString.label_prefix()
                } else {
                    UNCLOSED_REFERENCE
                };
                syntax_errors.push(CommentSyntaxError {
                    line,
                    snippet,
                    label: syntax_label(reason, token),
                });
                break;
            };
            let inner = &after_bracket[..close];
            let token_end = rel + 3 + ws + 1 + close + 1;
            let token = &search[rel..token_end];
            let abs_end = start + search_offset + token_end;
            match parse_comment_reference_target_checked(inner) {
                Ok((path, idea)) => {
                    references.push(CommentReference {
                        path,
                        idea,
                        start: abs_start,
                        end: abs_end,
                        line,
                        snippet,
                    });
                }
                Err(error) => {
                    syntax_errors.push(CommentSyntaxError {
                        line,
                        snippet,
                        label: syntax_label(error.label_prefix(), token),
                    });
                }
            }
            search_offset += token_end;
        }
    }
    CommentReferenceScan { references, syntax_errors }
}

pub fn comment_link_edges<C: IdeaRef>(
    code_file_uri: &str,
    source: &str,
    catalog: &[C],
    import_roots: &[ImportRootMapping],
) -> Vec<EdgeRecord> {
    let (by_file_name, by_name) = comment_catalog_maps(catalog);
    let mut edges = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for reference in find_comment_references_in_text(source) {
        for idea in
            comment_targets(&reference, code_file_uri, &by_file_name, &by_name, import_roots)
        {
            let key = idea.id().to_string();
            if !seen.insert(key.clone()) {
                continue;
            }
            edges.push(EdgeRecord {
                id: edge_id(idea.id(), EdgeKind::CommentLink.as_str(), code_file_uri),
                source_id: idea.id().to_string(),
                target_id: None,
                target_file: Some(code_file_uri.to_string()),
                kind: EdgeKind::CommentLink,
                label: Some(idea.name().to_string()),
                source_line: Some(reference.line),
                snippet: Some(reference.snippet.clone()),
                is_resolved: Some(true),
                source_offset_start: None,
                source_offset_end: None,
            });
        }
    }
    edges
}

/// Comment reference sites in `source` that do not resolve against the idea catalog
/// or, for qualified paths, against the target `.rq` file on disk.
pub fn unresolved_comment_references<C: IdeaRef>(
    code_file_uri: &str,
    source: &str,
    catalog: &[C],
    import_roots: &[ImportRootMapping],
    workspace_root: Option<&Path>,
) -> Vec<CommentReference> {
    let (by_file_name, by_name) = comment_catalog_maps(catalog);
    let mut disk_names: HashMap<String, HashSet<String>> = HashMap::new();
    find_comment_references_in_text(source)
        .into_iter()
        .filter(|reference| {
            !comment_reference_resolves(
                reference,
                code_file_uri,
                &by_file_name,
                &by_name,
                import_roots,
                workspace_root,
                &mut disk_names,
            )
        })
        .collect()
}

/// Catalog lookup maps: ideas by `(file_uri, name)`, and idea groups by name.
type CommentCatalogMaps<'a, C> = (HashMap<(String, String), &'a C>, HashMap<String, Vec<&'a C>>);

fn comment_catalog_maps<C: IdeaRef>(catalog: &[C]) -> CommentCatalogMaps<'_, C> {
    let by_file_name: HashMap<(String, String), &C> = catalog
        .iter()
        .map(|idea| ((idea.file_uri().to_string(), idea.name().to_string()), idea))
        .collect();
    let mut by_name: HashMap<String, Vec<&C>> = HashMap::new();
    for idea in catalog {
        by_name.entry(idea.name().to_string()).or_default().push(idea);
    }
    (by_file_name, by_name)
}

fn comment_reference_resolves<'a, C: IdeaRef>(
    reference: &CommentReference,
    code_file_uri: &str,
    by_file_name: &HashMap<(String, String), &'a C>,
    by_name: &HashMap<String, Vec<&'a C>>,
    import_roots: &[ImportRootMapping],
    workspace_root: Option<&Path>,
    disk_names: &mut HashMap<String, HashSet<String>>,
) -> bool {
    if let Some(path) = &reference.path {
        for candidate in comment_file_candidates(code_file_uri, path, import_roots) {
            if by_file_name.contains_key(&(candidate.clone(), reference.idea.clone())) {
                return true;
            }
            if disk_file_declares_idea(workspace_root, &candidate, &reference.idea, disk_names) {
                return true;
            }
        }
        return false;
    }
    by_name.get(&reference.idea).is_some_and(|ideas| !ideas.is_empty())
}

fn disk_file_declares_idea(
    workspace_root: Option<&Path>,
    file_uri: &str,
    idea: &str,
    cache: &mut HashMap<String, HashSet<String>>,
) -> bool {
    if !is_rq_uri(file_uri) {
        return false;
    }
    let Some(root) = workspace_root else {
        return false;
    };
    let names = cache.entry(file_uri.to_string()).or_insert_with(|| {
        let path = if Path::new(file_uri).is_absolute() {
            Path::new(file_uri).to_path_buf()
        } else {
            root.join(file_uri)
        };
        let Ok(source) = std::fs::read_to_string(&path) else {
            return HashSet::new();
        };
        extract_indexed_document(file_uri, &source, &ExtractOptions::default())
            .ideas
            .into_iter()
            .map(|record| record.name)
            .collect()
    });
    names.contains(idea)
}

fn comment_targets<'a, C: IdeaRef>(
    reference: &CommentReference,
    code_file_uri: &str,
    by_file_name: &HashMap<(String, String), &'a C>,
    by_name: &HashMap<String, Vec<&'a C>>,
    import_roots: &[ImportRootMapping],
) -> Vec<&'a C> {
    if let Some(path) = &reference.path {
        for candidate in comment_file_candidates(code_file_uri, path, import_roots) {
            if let Some(idea) = by_file_name.get(&(candidate, reference.idea.clone())).copied() {
                return vec![idea];
            }
        }
        return Vec::new();
    }
    by_name.get(&reference.idea).cloned().unwrap_or_default()
}

fn comment_file_candidates(
    from_file: &str,
    path: &str,
    import_roots: &[ImportRootMapping],
) -> Vec<String> {
    let mut candidates = Vec::new();
    for authored in import_path_candidates(path) {
        push_unique_candidate(&mut candidates, resolve_rq_path(&authored, from_file, import_roots));
    }
    candidates
}

fn push_unique_candidate(candidates: &mut Vec<String>, path: String) {
    if path.is_empty() || candidates.iter().any(|existing| existing == &path) {
        return;
    }
    candidates.push(path);
}

impl CommentReference {
    pub fn display_label(&self) -> String {
        match &self.path {
            Some(path) => format!("{path}.{}", self.idea),
            None => self.idea.clone(),
        }
    }
}

pub fn code_file_content_hash(source: &str) -> String {
    hash_text(source)
}

const UNCLOSED_REFERENCE: &str = "unclosed comment reference";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CommentTargetError {
    Empty,
    UnclosedString,
    MissingIdea,
    InvalidIdea,
}

impl CommentTargetError {
    fn label_prefix(self) -> &'static str {
        match self {
            Self::Empty => "empty comment reference",
            Self::UnclosedString => "unclosed string in comment reference",
            Self::MissingIdea => "comment reference has no idea name",
            Self::InvalidIdea => "invalid idea name in comment reference",
        }
    }
}

struct BracketEnd {
    close: Option<usize>,
    in_string: bool,
}

fn parse_comment_reference_target_checked(
    target: &str,
) -> Result<(Option<String>, String), CommentTargetError> {
    let trimmed = target.trim();
    if trimmed.is_empty() {
        return Err(CommentTargetError::Empty);
    }
    let quote = trimmed.chars().next().ok_or(CommentTargetError::Empty)?;
    if quote == '"' || quote == '\'' {
        let (path, idea) = parse_qualified_target_checked(trimmed)?;
        return Ok((Some(path), idea));
    }
    if is_idea_name(trimmed) {
        return Ok((None, trimmed.to_string()));
    }
    Err(CommentTargetError::InvalidIdea)
}

fn parse_qualified_target_checked(target: &str) -> Result<(String, String), CommentTargetError> {
    let quote = target.chars().next().ok_or(CommentTargetError::Empty)?;
    if quote != '"' && quote != '\'' {
        return Err(CommentTargetError::InvalidIdea);
    }
    let mut escaped = false;
    let mut path = String::new();
    let mut end = None;
    for (index, ch) in target.char_indices().skip(1) {
        if escaped {
            path.push(ch);
            escaped = false;
            continue;
        }
        if ch == '\\' {
            escaped = true;
            continue;
        }
        if ch == quote {
            end = Some(index);
            break;
        }
        path.push(ch);
    }
    let Some(end) = end else {
        return Err(CommentTargetError::UnclosedString);
    };
    let rest = target[end + 1..].trim_start();
    if !rest.starts_with('.') {
        return Err(CommentTargetError::MissingIdea);
    }
    let names: Vec<&str> =
        rest[1..].split('.').map(str::trim).filter(|part| !part.is_empty()).collect();
    let Some(idea) = names.last() else {
        return Err(CommentTargetError::MissingIdea);
    };
    if !is_idea_name(idea) {
        return Err(CommentTargetError::InvalidIdea);
    }
    Ok((path, (*idea).to_string()))
}

fn find_unquoted_closing_bracket(text: &str) -> BracketEnd {
    let mut quote: Option<char> = None;
    let mut escaped = false;
    for (index, ch) in text.char_indices() {
        if let Some(open) = quote {
            if escaped {
                escaped = false;
                continue;
            }
            if ch == '\\' {
                escaped = true;
                continue;
            }
            if ch == open {
                quote = None;
            }
            continue;
        }
        if ch == '"' || ch == '\'' {
            quote = Some(ch);
            continue;
        }
        if ch == ']' {
            return BracketEnd { close: Some(index), in_string: false };
        }
    }
    BracketEnd { close: None, in_string: quote.is_some() }
}

fn syntax_label(reason: &str, token: &str) -> String {
    truncate_display(&format!("{reason}: {token}"))
}

fn truncate_display(text: &str) -> String {
    if text.chars().count() <= 160 {
        return text.to_string();
    }
    let end = text.char_indices().nth(160).map(|(index, _)| index).unwrap_or(text.len());
    format!("{}…", &text[..end])
}

fn is_idea_name(value: &str) -> bool {
    let mut chars = value.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    (first == '_' || first.is_ascii_alphabetic())
        && chars.all(|ch| ch == '-' || ch == '_' || ch.is_ascii_alphanumeric())
}

fn line_of_offset(text: &str, offset: usize) -> u32 {
    text[..offset.min(text.len())].bytes().filter(|byte| *byte == b'\n').count() as u32
}

fn snippet_for_line(text: &str, offset: usize) -> String {
    let start = text[..offset.min(text.len())].rfind('\n').map(|index| index + 1).unwrap_or(0);
    let rest = &text[start..];
    let end = rest.find('\n').unwrap_or(rest.len());
    let line = rest[..end].trim();
    if line.len() > 160 {
        format!("{}…", &line[..160])
    } else {
        line.to_string()
    }
}

fn find_comment_spans(text: &str) -> Vec<(usize, usize)> {
    let bytes = text.as_bytes();
    let mut spans = Vec::new();
    let mut index = 0;
    let mut in_double = false;
    let mut in_single = false;
    let mut in_line = false;
    let mut line_start = 0;
    let mut block: Option<BlockKind> = None;

    while index < bytes.len() {
        let char = bytes[index];
        let next = bytes.get(index + 1).copied();
        let next2 = bytes.get(index + 2).copied();

        if in_line {
            if char == b'\n' {
                spans.push((line_start, index));
                in_line = false;
            }
            index += 1;
            continue;
        }

        if let Some(kind) = block {
            let closed = match kind {
                BlockKind::Slash => char == b'*' && next == Some(b'/'),
                BlockKind::TripleSingle => {
                    char == b'\'' && next == Some(b'\'') && next2 == Some(b'\'')
                }
                BlockKind::TripleDouble => {
                    char == b'"' && next == Some(b'"') && next2 == Some(b'"')
                }
            };
            if closed {
                let end = match kind {
                    BlockKind::Slash => index + 2,
                    BlockKind::TripleSingle | BlockKind::TripleDouble => index + 3,
                };
                spans.push((line_start, end));
                block = None;
                index = end;
                continue;
            }
            index += 1;
            continue;
        }

        if in_double || in_single {
            if char == b'\\' {
                index += 2;
                continue;
            }
            if in_double && char == b'"' {
                in_double = false;
            } else if in_single && char == b'\'' {
                in_single = false;
            }
            index += 1;
            continue;
        }

        if let Some((content_start, hashes)) = raw_string_opener(bytes, index) {
            index = skip_raw_string_close(bytes, content_start, hashes);
            continue;
        }

        if char == b'"' {
            if next == Some(b'"') && next2 == Some(b'"') {
                block = Some(BlockKind::TripleDouble);
                line_start = index;
                index += 3;
                continue;
            }
            in_double = true;
            index += 1;
            continue;
        }
        if char == b'\'' {
            if next == Some(b'\'') && next2 == Some(b'\'') {
                block = Some(BlockKind::TripleSingle);
                line_start = index;
                index += 3;
                continue;
            }
            in_single = true;
            index += 1;
            continue;
        }
        if char == b'/' && next == Some(b'*') {
            if bytes.get(index + 2) == Some(&b'*') && bytes.get(index + 3) == Some(&b'/') {
                index += 4;
                continue;
            }
            block = Some(BlockKind::Slash);
            line_start = index;
            index += 2;
            continue;
        }
        if char == b'/' && next == Some(b'/') {
            if !preceded_by_colon_or_slash(bytes, index) {
                in_line = true;
                line_start = index;
                index += 2;
                continue;
            }
            index += 2;
            continue;
        }
        if char == b'#' {
            in_line = true;
            line_start = index;
            index += 1;
            continue;
        }
        index += 1;
    }

    if in_line {
        spans.push((line_start, bytes.len()));
    }
    spans
}

/// Rust raw string `r#"…"#` / `r##"…"##` / `br#"…"#`. Hash count is at least 1.
fn raw_string_opener(bytes: &[u8], index: usize) -> Option<(usize, usize)> {
    if index > 0 {
        let prev = bytes[index - 1];
        if prev.is_ascii_alphanumeric() || prev == b'_' {
            return None;
        }
    }
    let mut cursor = index;
    if matches!(bytes.get(cursor), Some(&b'b' | &b'c')) {
        cursor += 1;
    }
    if bytes.get(cursor) != Some(&b'r') {
        return None;
    }
    cursor += 1;
    let mut hashes = 0usize;
    while bytes.get(cursor) == Some(&b'#') {
        hashes += 1;
        cursor += 1;
    }
    if hashes == 0 || bytes.get(cursor) != Some(&b'"') {
        return None;
    }
    Some((cursor + 1, hashes))
}

fn skip_raw_string_close(bytes: &[u8], mut index: usize, hashes: usize) -> usize {
    while index < bytes.len() {
        if bytes[index] == b'"' {
            let mut count = 0usize;
            while count < hashes && bytes.get(index + 1 + count) == Some(&b'#') {
                count += 1;
            }
            if count == hashes {
                return index + 1 + hashes;
            }
        }
        index += 1;
    }
    bytes.len()
}

fn preceded_by_colon_or_slash(bytes: &[u8], index: usize) -> bool {
    let mut previous = index;
    while previous > 0 {
        previous -= 1;
        let ch = bytes[previous];
        if ch == b' ' || ch == b'\t' {
            continue;
        }
        return ch == b':' || ch == b'/';
    }
    false
}

#[derive(Clone, Copy)]
enum BlockKind {
    Slash,
    TripleSingle,
    TripleDouble,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::IdeaKind;

    #[test]
    fn finds_line_and_hash_comment_refs() {
        let refs = find_comment_references_in_text(
            "// see rq:[\"../main.rq\".myidea] for details\n# rq:[local_idea]\n",
        );
        assert_eq!(refs.len(), 2);
        assert_eq!(refs[0].path.as_deref(), Some("../main.rq"));
        assert_eq!(refs[0].idea, "myidea");
        assert_eq!(refs[1].path, None);
        assert_eq!(refs[1].idea, "local_idea");
    }

    #[test]
    fn ignores_rq_inside_strings() {
        let refs = find_comment_references_in_text("const x = \"rq:[missing]\";\n");
        assert!(refs.is_empty());
    }

    #[test]
    fn ignores_rq_inside_rust_raw_strings() {
        // rq:["../../../reqlan rq/language/syntax.rq".comment_reference]
        let source = concat!(
            "std::fs::write(\n",
            "    root.join(\"graph.rq\"),\n",
            "    r#\"hub {\n",
            "    impl [\"./src/app.ts\"]\n",
            "}\n",
            "\"#,\n",
            ")\n",
            ".unwrap();\n",
            "std::fs::write(root.join(\"src\").join(\"app.ts\"), \"// rq:[hub]\\nexport const n = 1;\\n\").unwrap();\n",
        );
        let refs = find_comment_references_in_text(source);
        assert!(refs.is_empty(), "{refs:?}");
    }

    #[test]
    fn click_rs_fixture_string_is_not_a_comment_ref() {
        // rq:["../../../reqlan rq/language/syntax.rq".comment_reference]
        let path =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("../reqlan-analytical/tests/click.rs");
        let source = std::fs::read_to_string(&path).expect("click.rs");
        let hubs: Vec<_> = find_comment_references_in_text(&source)
            .into_iter()
            .filter(|reference| reference.idea == "hub")
            .collect();
        assert!(hubs.is_empty(), "{hubs:?}");
    }

    #[test]
    fn still_finds_line_comment_after_a_raw_string() {
        // rq:["../../../reqlan rq/language/syntax.rq".comment_reference]
        let source = concat!("let x = r#\"body\"#;\n", "// rq:[hub]\n");
        let refs = find_comment_references_in_text(source);
        assert_eq!(refs.len(), 1, "{refs:?}");
        assert_eq!(refs[0].idea, "hub");
    }

    #[test]
    fn parses_single_quoted_qualified_target() {
        assert_eq!(
            parse_comment_reference_target("'./main.rq'.myidea"),
            Some((Some("./main.rq".into()), "myidea".into()))
        );
    }

    #[test]
    fn parses_qualified_path_with_a_space_in_a_folder_name() {
        let inner = "\"../../../reqlan rq/marketing_and_media/tutorials.rq\".tutorials";
        assert_eq!(
            parse_comment_reference_target(inner),
            Some((
                Some("../../../reqlan rq/marketing_and_media/tutorials.rq".into()),
                "tutorials".into()
            ))
        );
        let refs = find_comment_references_in_text(
            "//rq:[\"../../../reqlan rq/marketing_and_media/tutorials.rq\".tutorials]\n",
        );
        assert_eq!(refs.len(), 1);
        assert_eq!(
            refs[0].path.as_deref(),
            Some("../../../reqlan rq/marketing_and_media/tutorials.rq")
        );
        assert_eq!(refs[0].idea, "tutorials");
    }

    #[test]
    fn lists_unresolved_comment_refs_and_skips_resolved() {
        let catalog = vec![IdeaSummary {
            id: "demo.rq#alpha".into(),
            name: "alpha".into(),
            kind: IdeaKind::Block,
            file_uri: "demo.rq".into(),
            line_start: 0,
            summary: String::new(),
            status: None,
            status_key: String::new(),
            tags: Vec::new(),
            tags_keys: Vec::new(),
            git_created_at: None,
            git_modified_at: None,
            git_change_count: None,
            attributes: Default::default(),
        }];
        let source = "// rq:[alpha]\n// rq:[missing_idea]\n";
        let unresolved =
            unresolved_comment_references::<IdeaSummary>("src/app.ts", source, &catalog, &[], None);
        assert_eq!(unresolved.len(), 1);
        assert_eq!(unresolved[0].idea, "missing_idea");
    }

    #[test]
    fn resolves_aliased_qualified_comment_path() {
        // rq:["../../../reqlan rq/extension/language/comment-references/functional-code-comment-references.rq".comment_reference_import_root_alias]
        let catalog = vec![IdeaSummary {
            id: "reqs/demo.rq#alpha".into(),
            name: "alpha".into(),
            kind: IdeaKind::Block,
            file_uri: "reqs/demo.rq".into(),
            line_start: 0,
            summary: String::new(),
            status: None,
            status_key: String::new(),
            tags: Vec::new(),
            tags_keys: Vec::new(),
            git_created_at: None,
            git_modified_at: None,
            git_change_count: None,
            attributes: Default::default(),
        }];
        let source = "// rq:[\"@/reqs/demo.rq\".alpha]\n// rq:[\"@/reqs/demo.rq\".missing]\n";
        let unresolved = unresolved_comment_references::<IdeaSummary>(
            "packages/pkg/src/core/app.ts",
            source,
            &catalog,
            &[],
            None,
        );
        assert_eq!(unresolved.len(), 1);
        assert_eq!(unresolved[0].idea, "missing");
    }

    #[test]
    fn disk_fallback_resolves_qualified_comment_in_a_nested_base() {
        let nanos =
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root = std::env::temp_dir().join(format!("reqlan-comment-nested-{nanos}"));
        std::fs::create_dir_all(root.join("reqlan rq/media")).unwrap();
        std::fs::create_dir_all(root.join("site/src/content")).unwrap();
        std::fs::write(
            root.join("reqlan rq/media/tutorials.rq"),
            "tutorials {\n    body\n}\nseries (\n    member\n)\n",
        )
        .unwrap();
        std::fs::write(
            root.join("site/src/content/quickstart.ts"),
            "//rq:[\"../../../reqlan rq/media/tutorials.rq\".tutorials]\n//rq:[\"../../../reqlan rq/media/tutorials.rq\".series]\n//rq:[\"../../../reqlan rq/media/tutorials.rq\".gone]\n",
        )
        .unwrap();
        let source = std::fs::read_to_string(root.join("site/src/content/quickstart.ts")).unwrap();
        let unresolved = unresolved_comment_references::<IdeaSummary>(
            "site/src/content/quickstart.ts",
            &source,
            &[] as &[IdeaSummary],
            &[],
            Some(&root),
        );
        assert_eq!(unresolved.len(), 1, "{unresolved:?}");
        assert_eq!(unresolved[0].idea, "gone");
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn reports_a_malformed_comment_reference() {
        // rq:["../../../reqlan rq/core_analysis/check.rq".code_comment_syntax_errors]
        let source = "// rq:[123bad]\n# rq:[\"missing-idea\"]\n// rq:[alpha]\n// rq: prefix only\n";
        let errors = find_comment_syntax_errors(source);
        assert_eq!(
            errors.iter().map(|error| error.label.as_str()).collect::<Vec<_>>(),
            vec![
                "invalid idea name in comment reference: rq:[123bad]",
                "comment reference has no idea name: rq:[\"missing-idea\"]",
            ]
        );
        assert_eq!(errors[0].line, 0);
        assert_eq!(errors[1].line, 1);
        let refs = find_comment_references_in_text(source);
        assert_eq!(refs.len(), 1);
        assert_eq!(refs[0].idea, "alpha");
    }

    #[test]
    fn reports_an_unclosed_comment_reference() {
        // rq:["../../../reqlan rq/core_analysis/check.rq".code_comment_syntax_errors]
        let errors = find_comment_syntax_errors("// rq:[alpha\n// rq:[\"unterminated]\n");
        assert_eq!(
            errors.iter().map(|error| error.label.as_str()).collect::<Vec<_>>(),
            vec![
                "unclosed comment reference: rq:[alpha",
                "unclosed string in comment reference: rq:[\"unterminated]",
            ]
        );
    }

    #[test]
    fn keeps_a_quoted_bracket_inside_a_qualified_comment_reference() {
        // rq:["../../../reqlan rq/core_analysis/check.rq".code_comment_syntax_errors]
        let source = "// rq:[\"a]b.rq\".idea]\n";
        let refs = find_comment_references_in_text(source);
        assert_eq!(refs.len(), 1, "{refs:?}");
        assert_eq!(refs[0].path.as_deref(), Some("a]b.rq"));
        assert_eq!(refs[0].idea, "idea");
        assert!(find_comment_syntax_errors(source).is_empty());
    }

    #[test]
    fn ignores_malformed_rq_inside_strings_and_raw_strings() {
        // rq:["../../../reqlan rq/core_analysis/check.rq".code_comment_syntax_errors]
        let source = concat!("const x = \"rq:[123bad]\";\n", "let y = r#\"rq:[123bad]\"#;\n");
        assert!(find_comment_syntax_errors(source).is_empty());
        assert!(find_comment_references_in_text(source).is_empty());
    }
}
