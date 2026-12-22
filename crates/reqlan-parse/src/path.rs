//! Authored path forms: import-root aliases (`@/…`), file-ref suffixes, posix join.
//! rq:["../../../reqlan rq/language/imports.rq".configuration_import_root_alias]
//! rq:["../../../reqlan rq/language/imports.rq".import_paths]
//! rq:["../../../reqlan rq/extension/host/configuration.rq".configuration_import_roots]
//! rq:["../../../reqlan rq/language/syntax.rq".reference_file]

/// Default import-root alias string. Written as `@/` plus a path under the import root.
pub use crate::defaults::DEFAULT_IMPORT_ROOT_ALIAS;
use crate::token::Span;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ImportRootMapping {
    pub alias: String,
    /// Directory for this alias, relative to the base root, or absolute. `None` uses the workspace folder.
    pub root: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ParsedFileReference {
    pub file_path: String,
    pub line_start: Option<u32>,
    pub line_end: Option<u32>,
    /// Literal text after the first path `:`. rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
    pub anchor: Option<String>,
}

/// Occurrences of a file reference anchor in the target text.
/// rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AnchorMatch {
    Missing,
    /// Byte offset of the only occurrence.
    Unique(usize),
    /// Occurrence count (two or more).
    Ambiguous(usize),
}

impl AnchorMatch {
    pub fn count(self) -> usize {
        match self {
            AnchorMatch::Missing => 0,
            AnchorMatch::Unique(_) => 1,
            AnchorMatch::Ambiguous(count) => count,
        }
    }
}

/// Literal, case-sensitive search. Overlapping occurrences count.
pub fn find_anchor(text: &str, anchor: &str) -> AnchorMatch {
    if anchor.is_empty() {
        return AnchorMatch::Missing;
    }
    let mut first = None;
    let mut count = 0usize;
    let mut from = 0usize;
    while let Some(found) = text[from..].find(anchor) {
        let at = from + found;
        first.get_or_insert(at);
        count += 1;
        from = at + text[at..].chars().next().map_or(1, char::len_utf8);
    }
    match first {
        None => AnchorMatch::Missing,
        Some(at) if count == 1 => AnchorMatch::Unique(at),
        Some(_) => AnchorMatch::Ambiguous(count),
    }
}

/// [`find_anchor`] where occurrences that overlap `own` (the reference itself) do not count.
/// Offsets stay relative to `text`.
pub fn find_anchor_outside(text: &str, anchor: &str, own: std::ops::Range<usize>) -> AnchorMatch {
    let before = find_anchor(&text[..own.start], anchor);
    let after = match find_anchor(&text[own.end..], anchor) {
        AnchorMatch::Unique(at) => AnchorMatch::Unique(own.end + at),
        other => other,
    };
    match (before, after) {
        (AnchorMatch::Missing, only) | (only, AnchorMatch::Missing) => only,
        (before, after) => AnchorMatch::Ambiguous(before.count() + after.count()),
    }
}

pub fn default_import_roots() -> Vec<ImportRootMapping> {
    vec![ImportRootMapping { alias: DEFAULT_IMPORT_ROOT_ALIAS.to_string(), root: None }]
}

/// Remainder after `alias/` , or `None` when the path is not that alias form.
pub fn match_import_root_alias(path: &str, alias: &str) -> Option<String> {
    if alias.is_empty() || !path.starts_with(alias) {
        return None;
    }
    let after = &path[alias.len()..];
    let remainder = after.strip_prefix('/')?;
    Some(remainder.to_string())
}

/// Longest matching alias wins.
pub fn match_import_root_mapping<'a>(
    path: &str,
    mappings: &'a [ImportRootMapping],
) -> Option<(&'a ImportRootMapping, String)> {
    let mut best: Option<(&ImportRootMapping, String)> = None;
    for mapping in mappings {
        if mapping.alias.is_empty() {
            continue;
        }
        let Some(remainder) = match_import_root_alias(path, &mapping.alias) else {
            continue;
        };
        let better = match &best {
            None => true,
            Some((current, _)) => mapping.alias.len() > current.alias.len(),
        };
        if better {
            best = Some((mapping, remainder));
        }
    }
    best
}

fn quoted_inner(value: &str) -> Option<&str> {
    let bytes = value.as_bytes();
    let quote = *bytes.first()?;
    ((quote == b'"' || quote == b'\'') && bytes.len() >= 2 && bytes[bytes.len() - 1] == quote)
        .then(|| &value[1..value.len() - 1])
}

/// Calls `visit` with each unescaped char and the byte offset in `raw` where its source text starts.
fn for_each_unescaped(raw: &str, mut visit: impl FnMut(char, usize)) {
    let mut chars = raw.char_indices();
    while let Some((at, ch)) = chars.next() {
        if ch != '\\' {
            visit(ch, at);
        } else if let Some((_, next)) = chars.next() {
            visit(next, at);
        }
    }
}

pub fn unquote_path(value: &str) -> String {
    let Some(inner) = quoted_inner(value) else {
        return value.to_string();
    };
    let mut out = String::with_capacity(inner.len());
    for_each_unescaped(inner, |ch, _| out.push(ch));
    out
}

/// rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
pub fn parse_file_reference_string(file: &str) -> ParsedFileReference {
    let (path, anchor) = match anchor_colon(file) {
        Some(colon) => (&file[..colon], Some(file[colon + 1..].to_string())),
        None => (file, None),
    };
    let (file_path, line_start, line_end) = strip_line_suffix(path);
    ParsedFileReference { file_path, line_start, line_end, anchor }
}

/// Source spans of the path (with any `L#n` suffix) and of the anchor in a quoted file reference.
/// `token` is the span of `raw`, quotes included.
/// rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
pub(crate) fn file_reference_spans(raw: &str, token: Span) -> (Span, Option<Span>) {
    let (inner, base) = match quoted_inner(raw) {
        Some(inner) => (inner, token.start + 1),
        None => (raw, token.start),
    };
    let mut text = String::with_capacity(inner.len());
    let mut raw_starts = Vec::with_capacity(inner.len() + 1);
    for_each_unescaped(inner, |ch, at| {
        text.push(ch);
        raw_starts.resize(text.len(), at);
    });
    raw_starts.push(inner.len());
    let slice = |start: usize, end: usize| Span { start: base + start, end: base + end, ..token };
    match anchor_colon(&text) {
        Some(colon) => {
            (slice(0, raw_starts[colon]), Some(slice(raw_starts[colon + 1], inner.len())))
        }
        None => (slice(0, inner.len()), None),
    }
}

/// Resolve an authored path the way `resolveDocumentPathUri` does for index URIs.
/// Aliased paths join the mapping root (or the workspace folder when `root` is omitted).
/// Other relative paths join the directory of `from_file`.
/// Import paths with no extension mean `.rq`. Keep the authored path as a fallback.
/// rq:["../../../reqlan rq/extension/language/support/features-imports.rq".implicit_file_extension]
pub fn import_path_with_implicit_extension(path: &str) -> Option<String> {
    let basename = match path.rsplit_once('/') {
        Some((_, name)) => name,
        None => path,
    };
    if basename.is_empty() || basename == "." || basename == ".." {
        return None;
    }
    if basename.len() > 1 && basename[1..].contains('.') {
        return None;
    }
    Some(format!("{path}.rq"))
}

pub fn import_path_candidates(path: &str) -> Vec<String> {
    match import_path_with_implicit_extension(path) {
        Some(implicit) => vec![implicit, path.to_string()],
        None => vec![path.to_string()],
    }
}

pub fn resolve_rq_path(
    authored: &str,
    from_file: &str,
    import_roots: &[ImportRootMapping],
) -> String {
    let parsed = parse_file_reference_string(&unquote_path(authored));
    let path = parsed.file_path.replace('\\', "/");
    if path.contains("://") || is_absolute_uri_or_path(&path) {
        return path;
    }
    let default_roots = default_import_roots();
    let roots = if import_roots.is_empty() { default_roots.as_slice() } else { import_roots };
    if let Some((mapping, remainder)) = match_import_root_mapping(&path, roots) {
        return join_import_root(mapping.root.as_deref(), &remainder);
    }
    let from = from_file.replace('\\', "/");
    if from.contains("://") || from.is_empty() {
        return path;
    }
    posix_join(posix_dirname(&from), &path)
}

pub fn file_from_idea_id(source_id: &str) -> &str {
    match source_id.rfind('#') {
        Some(index) => &source_id[..index],
        None => source_id,
    }
}

fn join_import_root(root: Option<&str>, remainder: &str) -> String {
    match root {
        None | Some("") => remainder.to_string(),
        Some(root) if is_absolute_uri_or_path(root) => {
            posix_join(&root.replace('\\', "/"), remainder)
        }
        Some(root) => posix_join(&normalize_rel_root(root), remainder),
    }
}

fn normalize_rel_root(root: &str) -> String {
    let root = root.replace('\\', "/");
    let stripped = root.strip_prefix("./").unwrap_or(&root);
    stripped.trim_end_matches('/').to_string()
}

pub fn is_windows_absolute_path(path: &str) -> bool {
    let bytes = path.as_bytes();
    if path.starts_with("\\\\") {
        return true;
    }
    bytes.len() >= 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && (bytes[2] == b'\\' || bytes[2] == b'/')
}

pub fn is_absolute_uri_or_path(path: &str) -> bool {
    path.starts_with('/') || is_windows_absolute_path(path) || has_uri_scheme(path)
}

fn has_uri_scheme(path: &str) -> bool {
    let Some((scheme, rest)) = path.split_once(':') else {
        return false;
    };
    if rest.starts_with('\\') || rest.starts_with('/') && scheme.len() == 1 {
        return false;
    }
    let mut chars = scheme.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    first.is_ascii_alphabetic()
        && chars.all(|ch| ch.is_ascii_alphanumeric() || ch == '+' || ch == '.' || ch == '-')
}

pub fn posix_dirname(path: &str) -> &str {
    match path.rfind('/') {
        Some(0) => "/",
        Some(index) => &path[..index],
        None => ".",
    }
}

pub fn posix_join(base: &str, relative: &str) -> String {
    let combined = if base.is_empty() || base == "." {
        relative.to_string()
    } else {
        format!("{}/{}", base.trim_end_matches('/'), relative)
    };
    normalize_posix_segments(&combined)
}

pub fn normalize_posix_segments(path: &str) -> String {
    let absolute = path.starts_with('/');
    let mut out: Vec<&str> = Vec::new();
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                if matches!(out.last(), Some(&last) if last != "..") {
                    out.pop();
                } else if !absolute {
                    out.push(part);
                }
            }
            other => out.push(other),
        }
    }
    let joined = out.join("/");
    if absolute {
        format!("/{joined}")
    } else {
        joined
    }
}

fn strip_line_suffix(file: &str) -> (String, Option<u32>, Option<u32>) {
    let Some(pos) = file.find("L#") else {
        return (file.to_string(), None, None);
    };
    let after = &file[pos + 2..];
    let mut parts = after.split('-');
    let Some(start) = parts.next() else {
        return (file.to_string(), None, None);
    };
    if start.is_empty() || !start.bytes().all(|b| b.is_ascii_digit()) {
        return (file.to_string(), None, None);
    }
    let line_start = start.parse().ok();
    let line_end = match parts.next() {
        None => line_start,
        Some(end) if end.bytes().all(|b| b.is_ascii_digit()) && parts.next().is_none() => {
            end.parse().ok().or(line_start)
        }
        _ => return (file.to_string(), None, None),
    };
    (file[..pos].to_string(), line_start, line_end)
}

/// Byte index of the `:` that starts a non-empty anchor.
fn anchor_colon(file: &str) -> Option<usize> {
    let bytes = file.as_bytes();
    let index = (0..bytes.len()).find(|&index| {
        bytes[index] == b':'
            && !is_uri_scheme_colon(bytes, index)
            && !is_windows_drive_colon(bytes, index)
    })?;
    (index + 1 < bytes.len()).then_some(index)
}

fn is_uri_scheme_colon(bytes: &[u8], index: usize) -> bool {
    index + 2 < bytes.len() && bytes[index + 1] == b'/' && bytes[index + 2] == b'/'
}

fn is_windows_drive_colon(bytes: &[u8], index: usize) -> bool {
    index >= 1
        && bytes[index - 1].is_ascii_alphabetic()
        && index + 1 < bytes.len()
        && (bytes[index + 1] == b'\\' || bytes[index + 1] == b'/')
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn match_import_root_alias_requires_alias_then_slash() {
        assert_eq!(
            match_import_root_alias("@/reqs/style.rq", "@").as_deref(),
            Some("reqs/style.rq")
        );
        assert_eq!(match_import_root_alias("@reqs/style.rq", "@"), None);
        assert_eq!(match_import_root_alias("./x.rq", "@"), None);
        assert_eq!(match_import_root_alias("#/x.rq", "#").as_deref(), Some("x.rq"));
    }

    #[test]
    fn longest_alias_wins() {
        let mappings = vec![
            ImportRootMapping { alias: "@".into(), root: None },
            ImportRootMapping { alias: "@lib".into(), root: Some("vendor".into()) },
        ];
        let (mapping, remainder) = match_import_root_mapping("@lib/a.ts", &mappings).unwrap();
        assert_eq!(mapping.alias, "@lib");
        assert_eq!(remainder, "a.ts");
    }

    #[test]
    fn resolves_default_alias_against_workspace_folder() {
        assert_eq!(
            resolve_rq_path(
                "@/site/src/app/support/page.tsx",
                "reqlan rq/site/support-page.rq",
                &[]
            ),
            "site/src/app/support/page.tsx"
        );
    }

    #[test]
    fn leaves_non_aliased_relative_paths_document_relative() {
        assert_eq!(
            resolve_rq_path("./shared.rq", "pkg/a.rq", &default_import_roots()),
            "pkg/shared.rq"
        );
    }

    #[test]
    fn resolves_configured_import_root() {
        let roots = vec![ImportRootMapping { alias: "~".into(), root: Some("./lib".into()) }];
        assert_eq!(resolve_rq_path("~/target.rq", "pkg/a.rq", &roots), "lib/target.rq");
    }

    // rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
    #[test]
    fn find_anchor_counts_literal_occurrences() {
        assert_eq!(find_anchor("test('a')\ntest('b')\n", "test('b')"), AnchorMatch::Unique(10));
        assert_eq!(find_anchor("alpha\n", "beta"), AnchorMatch::Missing);
        assert_eq!(find_anchor("Beta\n", "beta"), AnchorMatch::Missing);
        assert_eq!(
            find_anchor("lists items\nlists items and more\n", "lists items"),
            AnchorMatch::Ambiguous(2)
        );
        assert_eq!(find_anchor("aaa", "aa"), AnchorMatch::Ambiguous(2));
    }

    // rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
    #[test]
    fn find_anchor_outside_skips_occurrences_that_overlap_the_reference() {
        let text = "[\"./a.rq:beta\"] beta";
        assert_eq!(find_anchor_outside(text, "beta", 0..15), AnchorMatch::Unique(16));
        assert_eq!(find_anchor_outside("[\"./a.rq:beta\"]", "beta", 0..15), AnchorMatch::Missing);
        assert_eq!(find_anchor_outside("beta [x] beta", "beta", 5..8), AnchorMatch::Ambiguous(2));
        assert_eq!(find_anchor_outside("aa[aa]aa", "aa", 2..6).count(), 2);
        assert_eq!(find_anchor_outside("aa[aa]aa", "aa", 1..2).count(), 2);
        assert_eq!(find_anchor_outside("aa[aa]aa", "aa", 2..3).count(), 3);
    }

    #[test]
    fn strips_anchor_and_line_suffix() {
        let parsed = parse_file_reference_string("src/app.test.ts:lists items");
        assert_eq!(parsed.file_path, "src/app.test.ts");
        assert_eq!(parsed.anchor.as_deref(), Some("lists items"));
        let lined = parse_file_reference_string("src/app.tsL#3-4");
        assert_eq!(lined.file_path, "src/app.ts");
        assert_eq!(lined.line_start, Some(3));
        assert_eq!(lined.line_end, Some(4));
    }

    // rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
    #[test]
    fn line_suffix_is_read_only_before_the_anchor() {
        let anchored = parse_file_reference_string("a.ts:handles L#3");
        assert_eq!(anchored.file_path, "a.ts");
        assert_eq!(anchored.anchor.as_deref(), Some("handles L#3"));
        assert_eq!((anchored.line_start, anchored.line_end), (None, None));
        let lined = parse_file_reference_string("a.tsL#3-4");
        assert_eq!(lined.file_path, "a.ts");
        assert_eq!(lined.anchor, None);
        assert_eq!((lined.line_start, lined.line_end), (Some(3), Some(4)));
    }

    #[test]
    fn anchor_keeps_colons_after_the_first() {
        let parsed = parse_file_reference_string(
            "../../packages/language/test/comment-in-string.test.ts:e2e: real block comments still hide body text",
        );
        assert_eq!(parsed.file_path, "../../packages/language/test/comment-in-string.test.ts");
        assert_eq!(parsed.anchor.as_deref(), Some("e2e: real block comments still hide body text"));
        let windows = parse_file_reference_string(r"C:\Users\tony\foo.ts:e2e: lists items");
        assert_eq!(windows.file_path, r"C:\Users\tony\foo.ts");
        assert_eq!(windows.anchor.as_deref(), Some("e2e: lists items"));
        let uri = parse_file_reference_string("https://host/app.test.ts:e2e: lists items");
        assert_eq!(uri.file_path, "https://host/app.test.ts");
        assert_eq!(uri.anchor.as_deref(), Some("e2e: lists items"));
    }

    #[test]
    fn resolves_colon_test_title_to_the_source_file() {
        let authored = "../../packages/language/test/comment-in-string.test.ts:e2e: real block comments still hide body text";
        let resolved = resolve_rq_path(authored, "reqlan rq/language/syntax.rq", &[]);
        assert_eq!(resolved, "packages/language/test/comment-in-string.test.ts");
    }

    // rq:["../../../reqlan rq/extension/language/support/features-imports.rq".implicit_file_extension]
    #[test]
    fn implicit_rq_extension_skips_paths_that_already_have_one() {
        assert_eq!(import_path_with_implicit_extension("reqs/style"), Some("reqs/style.rq".into()));
        assert_eq!(import_path_with_implicit_extension("reqs/style.rq"), None);
        assert_eq!(
            import_path_candidates("../../../reqlan rq/media/tutorials.rq"),
            vec!["../../../reqlan rq/media/tutorials.rq".to_string()]
        );
    }

    #[test]
    fn resolves_relative_path_with_a_space_in_a_folder_name() {
        assert_eq!(
            resolve_rq_path(
                "../../../reqlan rq/marketing_and_media/tutorials.rq",
                "site/src/content/quickstart.ts",
                &[]
            ),
            "reqlan rq/marketing_and_media/tutorials.rq"
        );
    }
}
