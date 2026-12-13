//! Dump lexer Id, C-style comment, InlineCode, and CodeFence spans for a `.rq` tree as JSON.
//! Oracle for site highlighter parity on the golden corpus.
//! rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_rq_highlight]
//! rq:["../../../reqlan rq/core_analysis/rust_port.rq".golden_corpus]
//! rq:["../../../reqlan rq/core_analysis/rust_port.rq".lexer_rust]
//! rq:["../../../reqlan rq/language/syntax.rq".inline_code]
//! rq:["../../../reqlan rq/language/syntax.rq".code_snippets]

use reqlan_parse::{lex, ParseBudget, TokenKind};
use serde_json::{json, Value};
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

fn main() {
    let root = env::args()
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("testdata/golden-corpus"));
    let files = rq_files(&root);
    let mut documents = Vec::with_capacity(files.len());
    for path in files {
        let source = fs::read_to_string(&path).unwrap_or_else(|error| {
            panic!("read {}: {error}", path.display());
        });
        let relative =
            path.strip_prefix(&root).unwrap_or(path.as_path()).to_string_lossy().replace('\\', "/");
        documents.push(spans_for_source(&relative, &source));
    }
    println!("{}", Value::Array(documents));
}

fn spans_for_source(relative: &str, source: &str) -> Value {
    let lexed = lex(source, ParseBudget::unlimited());
    let mut ids = Vec::new();
    let mut comments = Vec::new();
    let mut inline_codes = Vec::new();
    let mut code_fences = Vec::new();
    for token in &lexed.tokens {
        let text = token.text(source);
        // JS string indices are UTF-16 code units; corpus `.rq` stays in the BMP, so
        // Unicode scalar offsets match site highlighter offsets. Byte offsets do not.
        let start = char_offset(source, token.start);
        let end = char_offset(source, token.end);
        match token.kind {
            TokenKind::Id => ids.push(json!({
                "start": start,
                "end": end,
                "text": text,
            })),
            TokenKind::SlComment | TokenKind::MlComment => comments.push(json!({
                "start": start,
                "end": end,
                "text": text,
                "kind": match token.kind {
                    TokenKind::SlComment => "sl",
                    TokenKind::MlComment => "ml",
                    _ => unreachable!(),
                },
            })),
            TokenKind::InlineCode => inline_codes.push(json!({
                "start": start,
                "end": end,
                "text": text,
            })),
            TokenKind::CodeFence => code_fences.push(json!({
                "start": start,
                "end": end,
                "text": text,
            })),
            _ => {}
        }
    }
    json!({
        "path": relative,
        "ids": ids,
        "comments": comments,
        "inline_codes": inline_codes,
        "code_fences": code_fences,
    })
}

fn char_offset(source: &str, byte: usize) -> usize {
    let clamped = byte.min(source.len());
    source.get(..clamped).map(|prefix| prefix.chars().count()).unwrap_or(0)
}

fn rq_files(dir: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    walk(dir, &mut files);
    files.sort();
    files
}

fn walk(dir: &Path, files: &mut Vec<PathBuf>) {
    let entries = fs::read_dir(dir).unwrap_or_else(|error| {
        panic!("read_dir {}: {error}", dir.display());
    });
    for entry in entries {
        let entry = entry.unwrap_or_else(|error| panic!("dir entry: {error}"));
        let path = entry.path();
        if path.is_dir() {
            walk(&path, files);
        } else if path.extension().and_then(|ext| ext.to_str()) == Some("rq") {
            files.push(path);
        }
    }
}
