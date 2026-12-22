//! Imports and references in other files that bind the idea through the source file.
//! rq:["../../../../reqlan rq/extension/mutation/refactor_support.rq".refactor_symbol_inbound_imports]
//! rq:["../../../../reqlan rq/extension/mutation/refactor_native_planner.rq".refactor_native_planner]

use crate::ast::{
    FromImport, FromImportSpecifier, Import, Model, NamespaceImport, QualifiedImport,
    ReferenceTarget, RichPart,
};
use crate::barrel::file_basename_alias;
use crate::parser::parse_document;
use crate::path::unquote_path;
use crate::token::Span;
use std::collections::{BTreeMap, BTreeSet};

use super::decl::bound_names;
use super::edits::{edit_range, full_line_range, push, LineMap};
use super::imports::{
    binding_name, build_dest_import_edits, namespace_alias_for_path, push_from, specifier_removal,
    unique_alias, FromNeeds,
};
use super::pathing::{path_targets, relative_import, rewrite_path_to_moved_target};
use super::types::TextEdit;
use super::walk::walk_model;

struct Bindings<'a> {
    specifiers: Vec<(&'a FromImport, &'a FromImportSpecifier)>,
    qualified: Vec<&'a QualifiedImport>,
    namespaces: Vec<&'a NamespaceImport>,
}

enum Via {
    Namespace(String),
    Path(String),
}

enum Rewrite {
    /// `[name]`: the token of the bound name.
    Bare(Span),
    /// `[ns.idea]` or `["path".idea]`: the bytes before the idea name.
    Prefix { start: usize, end: usize, via: Via },
}

struct Hit {
    part: Span,
    rewrite: Rewrite,
}

fn from_binds(from: &FromImport, uri: &str, source_uri: &str) -> bool {
    !from.specifiers.is_empty() && path_targets(&from.path, uri, source_uri)
}

fn qualified_binds(qualified: &QualifiedImport, uri: &str, source_uri: &str, idea: &str) -> bool {
    qualified.idea == idea && path_targets(&qualified.path, uri, source_uri)
}

fn qualified_name(qualified: &QualifiedImport) -> &str {
    qualified.alias.as_deref().filter(|alias| !alias.is_empty()).unwrap_or(qualified.idea.as_str())
}

fn find_bindings<'a>(model: &'a Model, uri: &str, source_uri: &str, idea: &str) -> Bindings<'a> {
    let mut bindings =
        Bindings { specifiers: Vec::new(), qualified: Vec::new(), namespaces: Vec::new() };
    for import in &model.imports {
        match import {
            Import::From(from) if from_binds(from, uri, source_uri) => {
                for spec in from.specifiers.iter().filter(|spec| spec.idea == idea) {
                    bindings.specifiers.push((from, spec));
                }
            }
            Import::Qualified(qualified) if qualified_binds(qualified, uri, source_uri, idea) => {
                bindings.qualified.push(qualified);
            }
            Import::Namespace(namespace)
                if namespace.alias.as_deref().is_some_and(|alias| !alias.is_empty())
                    && path_targets(&namespace.path, uri, source_uri) =>
            {
                bindings.namespaces.push(namespace);
            }
            _ => {}
        }
    }
    bindings
}

/// `model` without the idea in from-imports of the source file.
/// Import spans stay, so new imports still go after the last import line.
pub(crate) fn without_bindings(model: &Model, uri: &str, source_uri: &str, idea: &str) -> Model {
    let mut stripped = model.clone();
    for import in &mut stripped.imports {
        if let Import::From(from) = import {
            if from_binds(from, uri, source_uri) {
                from.specifiers.retain(|spec| spec.idea != idea);
            }
        }
    }
    stripped
}

fn bound_hits(
    model: &Model,
    text: &str,
    uri: &str,
    source_uri: &str,
    idea: &str,
    bindings: &Bindings,
) -> Vec<Hit> {
    let bare: BTreeSet<&str> = bindings
        .specifiers
        .iter()
        .map(|(_, spec)| binding_name(spec))
        .chain(bindings.qualified.iter().map(|qualified| qualified_name(qualified)))
        .collect();
    let aliases: BTreeSet<&str> =
        bindings.namespaces.iter().filter_map(|namespace| namespace.alias.as_deref()).collect();
    let mut hits = Vec::new();
    walk_model(model, &mut |part| {
        let (part, target) = match part {
            RichPart::BracketRef { span, target } | RichPart::WikiLink { span, target, .. } => {
                (*span, target)
            }
            _ => return,
        };
        match target {
            ReferenceTarget::Local { span, idea: name } if bare.contains(name.as_str()) => {
                hits.push(Hit { part, rewrite: Rewrite::Bare(*span) });
            }
            ReferenceTarget::Qualified { span, path, qualifier, idea: name, .. }
                if name == idea =>
            {
                let via = match (path, qualifier) {
                    (Some(path), _) => {
                        let path = unquote_path(path);
                        if !path_targets(&path, uri, source_uri) {
                            return;
                        }
                        Via::Path(path)
                    }
                    (None, Some(qualifier)) if aliases.contains(qualifier.as_str()) => {
                        Via::Namespace(qualifier.clone())
                    }
                    _ => return,
                };
                let Some(offset) = text.get(span.start..span.end).and_then(|raw| raw.rfind(idea))
                else {
                    return;
                };
                hits.push(Hit {
                    part,
                    rewrite: Rewrite::Prefix { start: span.start, end: span.start + offset, via },
                });
            }
            _ => {}
        }
    });
    hits
}

fn unbind_edits(text: &str, bindings: &Bindings) -> Vec<TextEdit> {
    let lines = LineMap::new(text);
    let remove_line = |span: Span| edit_range(full_line_range(&lines, text, span), String::new());
    let mut by_import: BTreeMap<usize, (&FromImport, Vec<&FromImportSpecifier>)> = BTreeMap::new();
    for (from, spec) in &bindings.specifiers {
        by_import.entry(from.span.start).or_insert((from, Vec::new())).1.push(spec);
    }
    let mut edits = Vec::new();
    for (from, specs) in by_import.values() {
        if specs.len() == from.specifiers.len() {
            edits.push(remove_line(from.span));
        } else {
            edits.extend(specs.iter().filter_map(|spec| specifier_removal(text, spec)));
        }
    }
    edits.extend(bindings.qualified.iter().map(|qualified| remove_line(qualified.span)));
    edits
}

/// Remove imports of the deleted idea and clear references that bind to it.
pub(crate) fn delete_inbound(
    by_uri: &mut BTreeMap<String, Vec<TextEdit>>,
    uri: &str,
    text: &str,
    source_uri: &str,
    idea: &str,
) {
    let parsed = parse_document(text);
    let bindings = find_bindings(&parsed.model, uri, source_uri, idea);
    let lines = LineMap::new(text);
    for edit in unbind_edits(text, &bindings) {
        push(by_uri, uri, edit);
    }
    for hit in bound_hits(&parsed.model, text, uri, source_uri, idea, &bindings) {
        push(
            by_uri,
            uri,
            edit_range(lines.range(text, hit.part.start, hit.part.end), String::new()),
        );
    }
}

/// Re-point imports and references of the moved idea from the source file to the destination.
pub(crate) fn move_inbound(
    by_uri: &mut BTreeMap<String, Vec<TextEdit>>,
    uri: &str,
    text: &str,
    source_uri: &str,
    dest_uri: &str,
    idea: &str,
) {
    let parsed = parse_document(text);
    let model = &parsed.model;
    let bindings = find_bindings(model, uri, source_uri, idea);
    let hits = bound_hits(model, text, uri, source_uri, idea, &bindings);
    let lines = LineMap::new(text);
    let mut replace = |start: usize, end: usize, new_text: String| {
        push(by_uri, uri, edit_range(lines.range(text, start, end), new_text));
    };
    let dest_path = |authored: &str| {
        rewrite_path_to_moved_target(authored, uri, source_uri, dest_uri)
            .unwrap_or_else(|| relative_import(uri, dest_uri))
    };

    if uri == dest_uri {
        for hit in hits {
            match hit.rewrite {
                Rewrite::Bare(token) if text.get(token.start..token.end) != Some(idea) => {
                    replace(token.start, token.end, idea.to_string());
                }
                Rewrite::Bare(_) => {}
                Rewrite::Prefix { start, end, .. } => replace(start, end, String::new()),
            }
        }
        for edit in unbind_edits(text, &bindings) {
            push(by_uri, uri, edit);
        }
        return;
    }

    let mut from_needs = FromNeeds::new();
    for (from, spec) in &bindings.specifiers {
        let alias = spec.alias.clone().filter(|alias| !alias.is_empty());
        push_from(&mut from_needs, dest_path(&from.path), idea.to_string(), alias);
    }
    for qualified in &bindings.qualified {
        let alias = qualified.alias.clone().filter(|alias| !alias.is_empty());
        push_from(&mut from_needs, dest_path(&qualified.path), idea.to_string(), alias);
    }

    let mut ns_needs: BTreeMap<String, String> = BTreeMap::new();
    let mut taken = bound_names(model);
    for hit in hits {
        let Rewrite::Prefix { start, end, via } = hit.rewrite else {
            continue;
        };
        let prefix = match via {
            Via::Path(path) => {
                let rewritten = dest_path(&path);
                serde_json::to_string(&rewritten).unwrap_or_else(|_| format!("\"{rewritten}\""))
            }
            Via::Namespace(qualifier) => {
                let authored = bindings
                    .namespaces
                    .iter()
                    .find(|namespace| namespace.alias.as_deref() == Some(qualifier.as_str()))
                    .map(|namespace| namespace.path.as_str())
                    .unwrap_or_default();
                let path = dest_path(authored);
                match namespace_alias_for_path(model, &path)
                    .or_else(|| ns_needs.get(&path).cloned())
                {
                    Some(alias) => alias,
                    None => {
                        let alias = unique_alias(&file_basename_alias(dest_uri), &taken);
                        taken.insert(alias.clone());
                        ns_needs.insert(path, alias.clone());
                        alias
                    }
                }
            }
        };
        replace(start, end, format!("{prefix}."));
    }

    for edit in unbind_edits(text, &bindings) {
        push(by_uri, uri, edit);
    }
    for edit in build_dest_import_edits(text, model, &from_needs, &ns_needs) {
        push(by_uri, uri, edit);
    }
}
