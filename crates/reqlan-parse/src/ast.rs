//! Index-path AST matching reqlan.langium productions.
//! rq:["../../../reqlan rq/ontology.rq".grammar_rule]
//! rq:["../../../reqlan rq/ontology.rq".idea]
//! rq:["../../../reqlan rq/ontology.rq".import_statement]
//! rq:["../../../reqlan rq/core_analysis/rust_port.rq".parser_rust]
//! rq:["../../../reqlan rq/extension/language/syntax/features-syntax-highlighting.rq".attribute_code_completion_attribute_key]

use std::collections::HashSet;

use crate::token::Span;

#[derive(Debug, Clone)]
pub struct Model {
    pub span: Span,
    pub imports: Vec<Import>,
    pub elements: Vec<TopLevelElement>,
}

#[derive(Debug, Clone)]
pub enum Import {
    From(FromImport),
    Namespace(NamespaceImport),
    Qualified(QualifiedImport),
    InvalidFrom(InvalidFromImport),
}

#[derive(Debug, Clone)]
pub struct FromImport {
    pub span: Span,
    pub path: String,
    pub path_span: Span,
    pub specifiers: Vec<FromImportSpecifier>,
    pub alias: Option<String>,
    pub alias_span: Option<Span>,
}

#[derive(Debug, Clone)]
pub struct FromImportSpecifier {
    pub span: Span,
    pub idea: String,
    pub idea_span: Span,
    pub alias: Option<String>,
    pub alias_span: Option<Span>,
}

#[derive(Debug, Clone)]
pub struct NamespaceImport {
    pub span: Span,
    pub path: String,
    pub path_span: Span,
    pub alias: Option<String>,
    pub alias_span: Option<Span>,
}

#[derive(Debug, Clone)]
pub struct QualifiedImport {
    pub span: Span,
    pub path: String,
    pub path_span: Span,
    pub ideaset: String,
    pub ideaset_span: Span,
    pub idea: String,
    pub idea_span: Span,
    pub alias: Option<String>,
    pub alias_span: Option<Span>,
}

#[derive(Debug, Clone)]
pub struct InvalidFromImport {
    pub span: Span,
    pub text: String,
}

#[derive(Debug, Clone)]
pub enum TopLevelElement {
    Idea(Idea),
    IdeaSet(IdeaSet),
    OneLiner(OneLinerIdea),
    Anonymous(AnonymousBlock),
}

#[derive(Debug, Clone)]
pub struct Idea {
    pub span: Span,
    pub name: String,
    pub elements: Vec<BodyElement>,
}

#[derive(Debug, Clone)]
pub struct IdeaSet {
    pub span: Span,
    pub name: String,
    pub members: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct OneLinerIdea {
    pub span: Span,
    pub name: String,
    pub body: Vec<RichPart>,
}

#[derive(Debug, Clone)]
pub struct AnonymousBlock {
    pub span: Span,
    pub elements: Vec<BodyElement>,
}

#[derive(Debug, Clone)]
pub enum BodyElement {
    Attribute(Attribute),
    CodeSnippet(CodeSnippet),
    NamedList(NamedList),
    NestedList(NestedList),
    BodyLine(BodyLine),
}

#[derive(Debug, Clone)]
pub struct BodyLine {
    pub span: Span,
    pub parts: Vec<RichPart>,
}

#[derive(Debug, Clone)]
pub struct CodeSnippet {
    pub span: Span,
    pub raw: String,
}

#[derive(Debug, Clone)]
pub struct Attribute {
    pub span: Span,
    pub name: String,
    pub negated: bool,
    pub value: Option<AttributeValue>,
}

#[derive(Debug, Clone)]
pub enum AttributeValue {
    Scalar(ScalarValue),
    List(ListValue),
    Block(BlockValue),
}

#[derive(Debug, Clone)]
pub struct ScalarValue {
    pub span: Span,
    pub text: String,
    pub parts: Vec<RichPart>,
}

#[derive(Debug, Clone)]
pub struct ListValue {
    pub span: Span,
    pub items: Vec<ListItem>,
}

#[derive(Debug, Clone)]
pub struct BlockValue {
    pub span: Span,
    pub inner_text: String,
    pub elements: Vec<BodyElement>,
}

#[derive(Debug, Clone)]
pub struct NamedList {
    pub span: Span,
    pub label: String,
    pub items: Vec<ListItem>,
}

#[derive(Debug, Clone)]
pub struct NestedList {
    pub span: Span,
    pub items: Vec<ListItem>,
}

#[derive(Debug, Clone)]
pub enum ListItem {
    OneLiner(Vec<RichPart>),
    Anonymous(AnonymousBlock),
    NamedBlock(NamedBlockListItem),
    Nested(NestedList),
}

#[derive(Debug, Clone)]
pub struct NamedBlockListItem {
    pub span: Span,
    pub name: String,
    pub elements: Vec<BodyElement>,
}

#[derive(Debug, Clone)]
pub enum RichPart {
    Text { span: Span, text: String },
    InlineCode { span: Span, text: String },
    MarkdownLink { span: Span, raw: String },
    BracketRef { span: Span, target: ReferenceTarget },
    WikiLink { span: Span, target: ReferenceTarget, alias: Option<String> },
}

#[derive(Debug, Clone)]
pub enum ReferenceTarget {
    Local {
        span: Span,
        idea: String,
    },
    Qualified {
        span: Span,
        path: Option<String>,
        qualifier: Option<String>,
        ideaset: Option<String>,
        idea: String,
    },
    /// rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
    File {
        span: Span,
        /// Raw quoted text.
        file: String,
        /// Path text between the opening quote and the anchor `:` (or the closing quote).
        path_span: Span,
        /// Anchor text between the anchor `:` and the closing quote.
        anchor_span: Option<Span>,
    },
    Url {
        span: Span,
        url: String,
    },
    FileSymbol {
        span: Span,
        file: String,
        symbols: Vec<String>,
    },
    Wildcard {
        span: Span,
        path_pattern: String,
        idea_pattern: String,
    },
}

impl Model {
    /// Attribute keys used anywhere in this document, each once, in first-use order.
    /// Walks nested block values and list items too.
    /// rq:["../../../reqlan rq/extension/language/syntax/features-syntax-highlighting.rq".attribute_code_completion_attribute_key]
    pub fn attribute_names(&self) -> Vec<&str> {
        let mut names = Vec::new();
        let mut seen = HashSet::new();
        for element in &self.elements {
            match element {
                TopLevelElement::Idea(idea) => {
                    walk_attribute_names(&idea.elements, &mut names, &mut seen);
                }
                TopLevelElement::OneLiner(_) | TopLevelElement::IdeaSet(_) => {}
                TopLevelElement::Anonymous(block) => {
                    walk_attribute_names(&block.elements, &mut names, &mut seen);
                }
            }
        }
        names
    }
}

fn walk_attribute_names<'a>(
    elements: &'a [BodyElement],
    names: &mut Vec<&'a str>,
    seen: &mut HashSet<&'a str>,
) {
    for element in elements {
        match element {
            BodyElement::Attribute(attribute) => {
                if seen.insert(attribute.name.as_str()) {
                    names.push(attribute.name.as_str());
                }
                walk_attribute_value(&attribute.value, names, seen);
            }
            BodyElement::NamedList(list) => walk_list_item_names(&list.items, names, seen),
            BodyElement::NestedList(list) => walk_list_item_names(&list.items, names, seen),
            BodyElement::BodyLine(_) | BodyElement::CodeSnippet(_) => {}
        }
    }
}

fn walk_attribute_value<'a>(
    value: &'a Option<AttributeValue>,
    names: &mut Vec<&'a str>,
    seen: &mut HashSet<&'a str>,
) {
    match value {
        Some(AttributeValue::Block(block)) => walk_attribute_names(&block.elements, names, seen),
        Some(AttributeValue::List(list)) => walk_list_item_names(&list.items, names, seen),
        Some(AttributeValue::Scalar(_)) | None => {}
    }
}

fn walk_list_item_names<'a>(
    items: &'a [ListItem],
    names: &mut Vec<&'a str>,
    seen: &mut HashSet<&'a str>,
) {
    for item in items {
        match item {
            ListItem::Anonymous(block) => walk_attribute_names(&block.elements, names, seen),
            ListItem::NamedBlock(list) => walk_attribute_names(&list.elements, names, seen),
            ListItem::Nested(list) => walk_list_item_names(&list.items, names, seen),
            ListItem::OneLiner(_) => {}
        }
    }
}

impl Import {
    pub fn path(&self) -> Option<&str> {
        match self {
            Self::From(import) => Some(import.path.as_str()),
            Self::Namespace(import) => Some(import.path.as_str()),
            Self::Qualified(import) => Some(import.path.as_str()),
            Self::InvalidFrom(_) => None,
        }
    }

    pub fn path_span(&self) -> Option<Span> {
        match self {
            Self::From(import) => Some(import.path_span),
            Self::Namespace(import) => Some(import.path_span),
            Self::Qualified(import) => Some(import.path_span),
            Self::InvalidFrom(_) => None,
        }
    }

    pub fn is_namespace(&self) -> bool {
        matches!(self, Self::Namespace(_))
    }

    pub fn namespace_alias(&self) -> Option<&str> {
        match self {
            Self::Namespace(import) => import.alias.as_deref(),
            _ => None,
        }
    }
}

impl Model {
    /// Names this file binds with an import, and the 0-based line of that binding.
    /// A namespace import binds its `as` name.
    /// A from-import or qualified import binds its `as` name, or the idea name when `as` is absent.
    /// A mistaken `from "path" as alias` binds nothing.
    pub fn import_bindings(&self) -> Vec<(String, u32)> {
        let mut names = Vec::new();
        for import in &self.imports {
            match import {
                Import::Namespace(namespace) => {
                    if let Some(alias) = namespace.alias.as_deref().filter(|name| !name.is_empty())
                    {
                        names.push((alias.to_string(), namespace.span.line_start));
                    }
                }
                Import::From(from) if !from.specifiers.is_empty() => {
                    for specifier in &from.specifiers {
                        let name = specifier
                            .alias
                            .as_deref()
                            .filter(|alias| !alias.is_empty())
                            .unwrap_or(specifier.idea.as_str());
                        if !name.is_empty() {
                            names.push((name.to_string(), specifier.span.line_start));
                        }
                    }
                }
                Import::Qualified(qualified) => {
                    let name = qualified
                        .alias
                        .as_deref()
                        .filter(|alias| !alias.is_empty())
                        .unwrap_or(qualified.idea.as_str());
                    if !name.is_empty() {
                        names.push((name.to_string(), qualified.span.line_start));
                    }
                }
                Import::From(_) | Import::InvalidFrom(_) => {}
            }
        }
        names
    }
}

impl TopLevelElement {
    pub fn name(&self) -> Option<&str> {
        match self {
            Self::Idea(idea) => Some(idea.name.as_str()),
            Self::IdeaSet(set) => Some(set.name.as_str()),
            Self::OneLiner(idea) => Some(idea.name.as_str()),
            Self::Anonymous(_) => None,
        }
    }

    pub fn span(&self) -> Span {
        match self {
            Self::Idea(idea) => idea.span,
            Self::IdeaSet(set) => set.span,
            Self::OneLiner(idea) => idea.span,
            Self::Anonymous(block) => block.span,
        }
    }
}

impl RichPart {
    pub fn span(&self) -> Span {
        match self {
            Self::Text { span, .. }
            | Self::InlineCode { span, .. }
            | Self::MarkdownLink { span, .. }
            | Self::BracketRef { span, .. }
            | Self::WikiLink { span, .. } => *span,
        }
    }

    pub fn as_text(&self) -> String {
        match self {
            Self::Text { text, .. } => text.clone(),
            Self::InlineCode { text, .. } => text.clone(),
            Self::MarkdownLink { raw, .. } => raw.clone(),
            Self::BracketRef { .. } | Self::WikiLink { .. } => self.source_like(),
        }
    }

    fn source_like(&self) -> String {
        match self {
            Self::BracketRef { target, .. } => format!("[{}]", target.label()),
            Self::WikiLink { target, alias, .. } => {
                if let Some(alias) = alias {
                    format!("[[{}|{}]]", target.label(), alias)
                } else {
                    format!("[[{}]]", target.label())
                }
            }
            other => other.as_text(),
        }
    }
}

impl ReferenceTarget {
    pub fn span(&self) -> Span {
        match self {
            Self::Local { span, .. }
            | Self::Qualified { span, .. }
            | Self::File { span, .. }
            | Self::Url { span, .. }
            | Self::FileSymbol { span, .. }
            | Self::Wildcard { span, .. } => *span,
        }
    }

    pub fn label(&self) -> String {
        match self {
            Self::Local { idea, .. } => idea.clone(),
            Self::Qualified { qualifier, path, ideaset, idea, .. } => {
                let head = qualifier.clone().or(path.clone()).unwrap_or_default();
                match ideaset {
                    Some(set) => format!("{head}.{set}.{idea}"),
                    None => format!("{head}.{idea}"),
                }
            }
            Self::File { file, .. } => file.clone(),
            Self::Url { url, .. } => url.clone(),
            Self::FileSymbol { file, symbols, .. } => format!("{file}.{}", symbols.join(".")),
            Self::Wildcard { path_pattern, idea_pattern, .. } => {
                format!("{path_pattern}.{idea_pattern}")
            }
        }
    }
}

impl ListItem {
    /// Source text of this list item, matching Langium `$cstNode.text`.
    pub fn source_text(&self, source: &str) -> String {
        match self {
            Self::OneLiner(parts) => match (parts.first(), parts.last()) {
                (Some(first), Some(last)) => {
                    source.get(first.span().start..last.span().end).unwrap_or("").to_string()
                }
                _ => String::new(),
            },
            Self::Anonymous(block) => {
                source.get(block.span.start..block.span.end).unwrap_or("").to_string()
            }
            Self::NamedBlock(item) => {
                source.get(item.span.start..item.span.end).unwrap_or("").to_string()
            }
            Self::Nested(list) => {
                source.get(list.span.start..list.span.end).unwrap_or("").to_string()
            }
        }
    }
}
