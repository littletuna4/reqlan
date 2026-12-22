//! rq:["../../../reqlan rq/core_analysis/rust_port.rq".lexer_rust]
//! rq:["../../../reqlan rq/language/parser_lexer.rq".lexer_bridge_to_syntax]

use reqlan_parse::{lex, ParseBudget, TokenKind};

fn visible_kinds(source: &str) -> Vec<TokenKind> {
    lex(source, ParseBudget::unlimited())
        .tokens
        .into_iter()
        .filter(|token| {
            !token.kind.is_hidden() && token.kind != TokenKind::Eof && token.kind != TokenKind::Nl
        })
        .map(|token| token.kind)
        .collect()
}

fn has_comment(source: &str) -> bool {
    lex(source, ParseBudget::unlimited())
        .tokens
        .iter()
        .any(|token| token.kind == TokenKind::SlComment || token.kind == TokenKind::MlComment)
}

// rq:["../../../reqlan rq/core_analysis/rust_port.rq".lexer_rust]
#[test]
fn multi_line_tokens_advance_the_line_of_later_tokens() {
    let source =
        "demo {\n    ```rq\n    a\n    b\n    ```\n    after\n}\n/* one\r\ntwo\rthree */ tail";
    let tokens = lex(source, ParseBudget::unlimited()).tokens;
    let token = |text: &str| tokens.iter().find(|token| token.text(source) == text).unwrap();
    let snippet = tokens.iter().find(|token| token.kind == TokenKind::CodeFence).unwrap();
    assert_eq!((snippet.line, snippet.end_line), (1, 4));
    assert_eq!(token("after").line, 5);
    let comment = tokens.iter().find(|token| token.kind == TokenKind::MlComment).unwrap();
    assert_eq!((comment.line, comment.end_line), (7, 9));
    assert_eq!((token("tail").line, token("tail").column), (9, 9));
}

// rq:["../../../reqlan rq/language/syntax.rq".block_idea]
#[test]
fn structural_braces_around_named_block() {
    let tokens = visible_kinds("demo {\n    body text\n}");
    assert_eq!(
        tokens,
        vec![TokenKind::Id, TokenKind::LBrace, TokenKind::Id, TokenKind::Id, TokenKind::RBrace]
    );
}

// rq:["../../../reqlan rq/language/syntax-edge-cases.rq".nested_curly_braces]
#[test]
fn prose_braces_stay_other() {
    let tokens = visible_kinds("nested {\n    if {such as this} they stay prose\n}");
    assert!(tokens.contains(&TokenKind::Other), "prose '{{' / '}}' must lex as OTHER: {tokens:?}");
    assert_eq!(tokens.iter().filter(|kind| **kind == TokenKind::LBrace).count(), 1);
    assert_eq!(tokens.iter().filter(|kind| **kind == TokenKind::RBrace).count(), 1);
}

// rq:["../../../reqlan rq/language/syntax.rq".comments]
#[test]
fn glob_star_star_is_not_a_block_comment() {
    let source = r#"from "../mod/**/*.rq" import foo"#;
    assert!(!has_comment(source), "empty /**/ glob must not lex as ML_COMMENT");
    assert!(visible_kinds(source).contains(&TokenKind::String));
}

// rq:["../../../reqlan rq/language/syntax.rq".attribute_location]
// rq:["../../../reqlan rq/core_analysis/rust_port.rq".parser_rust]
#[test]
fn mid_line_at_plan_brace_stays_prose() {
    let source = "episode {\n    code @plan { goal: ship login }\n}";
    let tokens = visible_kinds(source);
    assert_eq!(
        tokens.iter().filter(|kind| **kind == TokenKind::LBrace).count(),
        1,
        "mid-line @plan {{ must not open a structural block: {tokens:?}"
    );
    assert!(tokens.contains(&TokenKind::Other), "prose {{ after mid-line @plan: {tokens:?}");
}

// rq:["../../../reqlan rq/language/syntax.rq".empty_attribute]
#[test]
fn lone_at_is_hidden_whitespace() {
    let source = "idea {\n    @\n    @   \n    @name\n    @!\n    user@host\n}";
    let lexed = lex(source, ParseBudget::unlimited());
    assert!(lexed.errors.is_empty(), "{:?}", lexed.errors);
    let ats: Vec<_> = lexed.tokens.iter().filter(|token| token.kind == TokenKind::At).collect();
    assert_eq!(ats.len(), 2, "lone @ lines are hidden; @name and @! stay markers: {ats:?}");
}

// rq:["../../../reqlan rq/language/syntax.rq".attribute_location]
#[test]
fn at_only_at_line_start() {
    let source = "idea {\n    @status pending\n    email user@host in body\n}";
    let lexed = lex(source, ParseBudget::unlimited());
    let ats: Vec<_> = lexed.tokens.iter().filter(|token| token.kind == TokenKind::At).collect();
    assert_eq!(ats.len(), 1, "mid-line @ in user@host is body text, not an attribute marker");
}

// rq:["../../../reqlan rq/language/syntax.rq".comments]
#[test]
fn comments_inside_quotes_are_not_comments() {
    let source = r#"from "./path//not-comment.rq" import foo"#;
    assert!(!has_comment(source));
    assert!(visible_kinds(source).contains(&TokenKind::String));
}

// rq:["../../../reqlan rq/language/syntax.rq".inline_code]
#[test]
fn backticked_bracketed_file_ref_is_one_inline_code_token() {
    let source = "showcase {\n    `[\"./plc/interlock.stL#41-58\"]`\n}\n";
    let lexed = lex(source, ParseBudget::unlimited());
    let kinds: Vec<_> = lexed
        .tokens
        .iter()
        .filter(|token| {
            !token.kind.is_hidden() && token.kind != TokenKind::Eof && token.kind != TokenKind::Nl
        })
        .map(|token| token.kind)
        .collect();
    assert_eq!(kinds.iter().filter(|kind| **kind == TokenKind::InlineCode).count(), 1, "{kinds:?}");
    assert!(
        !kinds.contains(&TokenKind::String),
        "quotes inside inline code must not lex as STRING: {kinds:?}"
    );
    assert!(
        !kinds.contains(&TokenKind::LBrack),
        "brackets inside inline code must not lex as LBRACK: {kinds:?}"
    );
}

// rq:["../../../reqlan rq/language/syntax.rq".comments]
#[test]
fn url_slashes_are_not_line_comments() {
    let source = "url_example use https://not a comment.com in body";
    assert!(!has_comment(source), "':' or '/' before // must keep URL text visible");
    let joined: String = lex(source, ParseBudget::unlimited())
        .tokens
        .into_iter()
        .filter(|token| !token.kind.is_hidden())
        .map(|token| token.text(source).to_string())
        .collect();
    assert!(joined.contains("https://"), "{joined}");
    assert!(joined.contains("comment.com"), "{joined}");
}

// rq:["../../../reqlan rq/reference_types.rq".url_reference]
#[test]
fn bracketed_url_is_one_url_token() {
    let source = "host { see [https://reqlan.com/] }";
    let kinds: Vec<TokenKind> = lex(source, ParseBudget::unlimited())
        .tokens
        .into_iter()
        .filter(|token| {
            !token.kind.is_hidden() && token.kind != TokenKind::Eof && token.kind != TokenKind::Nl
        })
        .map(|token| token.kind)
        .collect();
    assert!(kinds.contains(&TokenKind::Url), "{kinds:?}");
    let texts: Vec<String> = lex(source, ParseBudget::unlimited())
        .tokens
        .into_iter()
        .filter(|token| token.kind == TokenKind::Url)
        .map(|token| token.text(source).to_string())
        .collect();
    assert_eq!(texts, vec!["https://reqlan.com/"]);
}

// rq:["../../../reqlan rq/language/syntax.rq".comments]
#[test]
fn quoted_body_slashes_are_not_comments() {
    let source = r#"demo { note "//also not a comment" here }"#;
    assert!(!has_comment(source));
}

// rq:["../../../reqlan rq/language/syntax.rq".comments]
#[test]
fn meta_line_comment_after_content_is_hidden() {
    let source = "demo {\n    keep this // meta comment\n}";
    assert!(has_comment(source));
    let visible: String = lex(source, ParseBudget::unlimited())
        .tokens
        .into_iter()
        .filter(|token| !token.kind.is_hidden() && token.kind != TokenKind::Eof)
        .map(|token| token.text(source).to_string())
        .collect();
    assert!(visible.contains("keep"));
    assert!(!visible.contains("meta comment"), "{visible}");
}

// rq:["../../../reqlan rq/reference_types.rq".reference_edgecase]
#[test]
fn unbracketed_quoted_path_in_body_is_not_string() {
    let source = concat!(
        "demo {\n",
        "    see \"this is not a reference.rq\"\n",
        "    but this is: [\"./live.ts\"]\n",
        "}\n",
    );
    let lexed = lex(source, ParseBudget::unlimited());
    let strings: Vec<&str> = lexed
        .tokens
        .iter()
        .filter(|token| token.kind == TokenKind::String)
        .map(|token| token.text(source))
        .collect();
    assert_eq!(strings, vec!["\"./live.ts\""], "{strings:?}");
}

// rq:["../../../reqlan rq/language/syntax-edge-cases.rq".fencing_comments]
#[test]
fn quoted_slash_slash_in_body_is_not_a_comment() {
    let source = r#"demo { for example "//this line" contains no comment }"#;
    let offset = source.find("//").expect("quoted slash-slash");
    assert!(reqlan_parse::is_inside_line_fence(source.as_bytes(), offset), "offset {offset}");
    assert_eq!(comment_texts(source), Vec::<String>::new());
}

// rq:["../../../reqlan rq/language/syntax-edge-cases.rq".fencing_comments]
#[test]
fn backticked_slash_slash_in_body_is_not_a_comment() {
    let source = "demo { also `//this line` does not comment }";
    assert!(!has_comment(source), "{source}");
    let kinds = visible_kinds(source);
    assert!(kinds.contains(&TokenKind::InlineCode), "{kinds:?}");
    let joined = visible_text(source);
    assert!(joined.contains("//this line"), "{joined}");
}

// rq:["../../../reqlan rq/language/syntax-edge-cases.rq".fencing_comments]
// rq:["../../../reqlan rq/core_analysis/rust_port.rq".comment_span_align]
#[test]
fn backticked_slash_star_is_not_a_comment() {
    let source = "demo { CI uses `@reqlan/*` packages }";
    assert!(!has_comment(source), "{source}");
    let kinds = visible_kinds(source);
    assert!(kinds.contains(&TokenKind::InlineCode), "{kinds:?}");
    let joined = visible_text(source);
    assert!(joined.contains("@reqlan/*"), "{joined}");
}

// rq:["../../../reqlan rq/language/syntax.rq".code_snippets]
// rq:["../../../reqlan rq/core_analysis/rust_port.rq".comment_span_align]
#[test]
fn mid_line_triple_backticks_are_not_a_code_fence() {
    let source = "first {\n    fenced ``` bodies stay prose\n}\nlater { ok }\n";
    let kinds = visible_kinds(source);
    assert!(
        !kinds.contains(&TokenKind::CodeFence),
        "mid-line ``` must not lex as CODE_FENCE: {kinds:?}"
    );
    assert_eq!(kinds.iter().filter(|kind| **kind == TokenKind::Backtick).count(), 3, "{kinds:?}");
    assert_eq!(kinds.iter().filter(|kind| **kind == TokenKind::LBrace).count(), 2);
    assert_eq!(kinds.iter().filter(|kind| **kind == TokenKind::RBrace).count(), 2);
}

// rq:["../../../reqlan rq/language/syntax.rq".code_snippets]
#[test]
fn line_start_triple_backticks_are_a_code_fence() {
    let source = "demo {\n```\nbody\n```\n}\n";
    let kinds = visible_kinds(source);
    assert_eq!(kinds.iter().filter(|kind| **kind == TokenKind::CodeFence).count(), 1, "{kinds:?}");
}

// rq:["../../../reqlan rq/language/syntax-edge-cases.rq".fencing_comments]
#[test]
fn unclosed_backtick_then_slash_slash_is_a_comment() {
    let source = "demo {\n    this line `// finishes \" with a comment\n    keep visible\n}";
    let comments = comment_texts(source);
    assert!(comments.iter().any(|text| text.contains("finishes")), "{comments:?}");
    let joined = visible_text(source);
    assert!(!joined.contains("finishes"), "{joined}");
    assert!(joined.contains("keep"), "{joined}");
}

// rq:["../../../reqlan rq/language/syntax-edge-cases.rq".fencing_comments]
#[test]
fn unclosed_quote_then_slash_slash_is_a_comment() {
    let source = "demo {\n    as does \"//this one\n    keep visible\n}";
    let comments = comment_texts(source);
    assert!(comments.iter().any(|text| text.contains("this one")), "{comments:?}");
    let joined = visible_text(source);
    assert!(!joined.contains("this one"), "{joined}");
    assert!(joined.contains("keep"), "{joined}");
}

// rq:["../../../reqlan rq/core_analysis/rust_port.rq".lexer_rust]
#[test]
fn middle_dot_before_brace_does_not_panic() {
    let source = "host {\n    Get started · 01 {\n        body\n    }\n}";
    let tokens = visible_kinds(source);
    assert!(tokens.contains(&TokenKind::LBrace));
    assert!(tokens.contains(&TokenKind::Id));
}

// rq:["../../../reqlan rq/language/syntax.rq".attribute_namespacing]
#[test]
fn bracket_attribute_link_lexes_a_dot_between_two_names() {
    let tokens = visible_kinds("see [attribute_namespacing.example]");
    let window =
        [TokenKind::LBrack, TokenKind::Id, TokenKind::Dot, TokenKind::Id, TokenKind::RBrack];
    let found = tokens.windows(window.len()).any(|slice| slice == window);
    assert!(found, "{tokens:?}");
}

fn visible_text(source: &str) -> String {
    lex(source, ParseBudget::unlimited())
        .tokens
        .into_iter()
        .filter(|token| !token.kind.is_hidden() && token.kind != TokenKind::Eof)
        .map(|token| token.text(source).to_string())
        .collect()
}

fn comment_texts(source: &str) -> Vec<String> {
    lex(source, ParseBudget::unlimited())
        .tokens
        .into_iter()
        .filter(|token| token.kind == TokenKind::SlComment || token.kind == TokenKind::MlComment)
        .map(|token| token.text(source).to_string())
        .collect()
}
