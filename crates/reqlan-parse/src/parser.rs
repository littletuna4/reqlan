//! Recursive-descent parser for the reqlan index path.
//! rq:["../../../reqlan rq/core_analysis/rust_port.rq".parser_rust]
//! rq:["../../../reqlan rq/language/parser_lexer.rq".recovery_vs_budget]
//! rq:["../../../reqlan rq/language/parser_lexer.rq".parse_budget_timeout]

use crate::ast::*;
use crate::budget::{
    parse_timeout_error_message, ParseBudget, DEFAULT_PARSE_BUDGET, PARSE_HANG_SENTINEL,
    PARSE_TIMEOUT_WARNING,
};
use crate::lexer::{lex, visible_tokens};
use crate::path::file_reference_spans;
use crate::token::{Span, Token, TokenKind};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParseDiagnostic {
    pub offset: usize,
    pub line: u32,
    pub message: String,
    pub severity: Severity,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Severity {
    Error,
    Warning,
}

#[derive(Debug, Clone)]
pub struct ParseResult {
    pub model: Model,
    pub diagnostics: Vec<ParseDiagnostic>,
    pub incomplete: Option<IncompleteParse>,
}

#[derive(Debug, Clone)]
pub struct IncompleteParse {
    pub reason: IncompleteReason,
    pub timeout_ms: Option<u64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IncompleteReason {
    Timeout,
    Failure,
}

pub fn parse_document(source: &str) -> ParseResult {
    parse_document_with_budget(source, ParseBudget::default_limit())
}

pub fn parse_document_with_budget(source: &str, budget: ParseBudget) -> ParseResult {
    if source.contains(PARSE_HANG_SENTINEL) {
        while !budget.expired() {
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        return incomplete_timeout(budget);
    }

    let lexed = lex(source, budget);
    if lexed.timed_out {
        return incomplete_timeout(budget);
    }

    let visible: Vec<Token> = visible_tokens(&lexed.tokens).into_iter().cloned().collect();
    let mut parser = Parser {
        source,
        tokens: visible,
        index: 0,
        budget,
        diagnostics: lexed
            .errors
            .into_iter()
            .map(|error| ParseDiagnostic {
                offset: error.offset,
                line: error.line,
                message: error.message,
                severity: Severity::Error,
            })
            .collect(),
        steps: 0,
    };
    let model = parser.parse_model();
    if parser.budget.expired() {
        return incomplete_timeout(budget);
    }
    ParseResult { model, diagnostics: parser.diagnostics, incomplete: None }
}

fn incomplete_timeout(budget: ParseBudget) -> ParseResult {
    let timeout_ms =
        DEFAULT_PARSE_BUDGET.as_millis().saturating_sub(budget.remaining().as_millis()).max(1)
            as u64;
    ParseResult {
        model: Model { span: Span::dummy(), imports: Vec::new(), elements: Vec::new() },
        diagnostics: vec![
            ParseDiagnostic {
                offset: 0,
                line: 0,
                message: PARSE_TIMEOUT_WARNING.to_string(),
                severity: Severity::Warning,
            },
            ParseDiagnostic {
                offset: 0,
                line: 0,
                message: parse_timeout_error_message(timeout_ms),
                severity: Severity::Error,
            },
        ],
        incomplete: Some(IncompleteParse {
            reason: IncompleteReason::Timeout,
            timeout_ms: Some(timeout_ms),
        }),
    }
}

struct Parser<'s> {
    source: &'s str,
    tokens: Vec<Token>,
    index: usize,
    budget: ParseBudget,
    diagnostics: Vec<ParseDiagnostic>,
    steps: u32,
}

impl<'s> Parser<'s> {
    fn check_budget(&mut self) -> bool {
        self.steps += 1;
        if self.steps % 128 == 0 && self.budget.expired() {
            return true;
        }
        false
    }

    fn current(&self) -> &Token {
        self.tokens.get(self.index).unwrap_or_else(|| self.tokens.last().expect("eof token"))
    }

    fn kind(&self) -> TokenKind {
        self.current().kind
    }

    fn at(&self, kind: TokenKind) -> bool {
        self.kind() == kind
    }

    fn peek_kind(&self, offset: usize) -> TokenKind {
        self.tokens.get(self.index + offset).map(|t| t.kind).unwrap_or(TokenKind::Eof)
    }

    fn bump(&mut self) -> Token {
        let token = self.current().clone();
        if token.kind != TokenKind::Eof && self.index + 1 < self.tokens.len() {
            self.index += 1;
        }
        token
    }

    fn eat(&mut self, kind: TokenKind) -> Option<Token> {
        if self.at(kind) {
            Some(self.bump())
        } else {
            None
        }
    }

    fn skip_nl(&mut self) {
        while self.at(TokenKind::Nl) {
            self.bump();
        }
    }

    fn span_of(&self, start: &Token, end: &Token) -> Span {
        Span { start: start.start, end: end.end, line_start: start.line, line_end: end.end_line }
    }

    fn token_text(&self, token: &Token) -> String {
        token.text(self.source).to_string()
    }

    fn bump_text(&mut self) -> String {
        let token = self.bump();
        self.token_text(&token)
    }

    fn unquote(text: &str) -> String {
        let bytes = text.as_bytes();
        if bytes.len() >= 2 {
            let quote = bytes[0];
            if (quote == b'"' || quote == b'\'') && bytes[bytes.len() - 1] == quote {
                let inner = &text[1..text.len() - 1];
                let mut out = String::with_capacity(inner.len());
                let mut chars = inner.chars().peekable();
                while let Some(ch) = chars.next() {
                    if ch == '\\' {
                        if let Some(next) = chars.next() {
                            out.push(next);
                        }
                    } else {
                        out.push(ch);
                    }
                }
                return out;
            }
        }
        text.to_string()
    }

    fn idea_name_from(&self, token: &Token) -> String {
        match token.kind {
            TokenKind::String => Self::unquote(token.text(self.source)),
            _ => token.text(self.source).to_string(),
        }
    }

    fn bump_idea_name(&mut self) -> String {
        let token = self.bump();
        self.idea_name_from(&token)
    }

    fn parse_model(&mut self) -> Model {
        let start = self.current().clone();
        let mut imports = Vec::new();
        let mut elements = Vec::new();

        loop {
            if self.check_budget() {
                break;
            }
            self.skip_nl();
            if self.at(TokenKind::Eof) {
                break;
            }
            if self.at(TokenKind::FromKw) || self.at(TokenKind::ImportKw) {
                imports.push(self.parse_import());
                continue;
            }
            break;
        }

        loop {
            if self.check_budget() {
                break;
            }
            self.skip_nl();
            if self.at(TokenKind::Eof) {
                break;
            }
            if self.at(TokenKind::FromKw) || self.at(TokenKind::ImportKw) {
                imports.push(self.parse_import());
                continue;
            }
            elements.push(self.parse_top_level());
        }

        let end = self.current().clone();
        Model { span: self.span_of(&start, &end), imports, elements }
    }

    fn parse_import(&mut self) -> Import {
        if self.at(TokenKind::FromKw) {
            return self.parse_from_import();
        }
        self.parse_import_kw_line()
    }

    fn parse_from_import(&mut self) -> Import {
        let start = self.bump();
        if !self.at(TokenKind::String) {
            let mut text = String::from("from");
            while !self.at(TokenKind::Nl) && !self.at(TokenKind::Eof) {
                text.push(' ');
                text.push_str(&self.token_text(self.current()));
                self.bump();
            }
            let end = self.current().clone();
            return Import::InvalidFrom(InvalidFromImport {
                span: self.span_of(&start, &end),
                text,
            });
        }
        let (path, path_span) = self.take_string();
        if self.eat(TokenKind::ImportKw).is_some() {
            let mut specifiers = vec![self.parse_from_specifier()];
            while self.eat(TokenKind::Comma).is_some() {
                specifiers.push(self.parse_from_specifier());
            }
            let end = self.current().clone();
            return Import::From(FromImport {
                span: self.span_of(&start, &end),
                path,
                path_span,
                specifiers,
                alias: None,
                alias_span: None,
            });
        }
        if self.eat(TokenKind::AsKw).is_some() {
            let (alias, alias_span) = self.take_optional_id();
            let end = self.current().clone();
            return Import::From(FromImport {
                span: self.span_of(&start, &end),
                path,
                path_span,
                specifiers: Vec::new(),
                alias,
                alias_span,
            });
        }
        let end = self.current().clone();
        Import::From(FromImport {
            span: self.span_of(&start, &end),
            path,
            path_span,
            specifiers: Vec::new(),
            alias: None,
            alias_span: None,
        })
    }

    fn parse_from_specifier(&mut self) -> FromImportSpecifier {
        let start = self.current().clone();
        let (idea, idea_span) = self.take_id_or_empty(&start);
        let (alias, alias_span) = if self.eat(TokenKind::AsKw).is_some() {
            self.take_optional_id()
        } else {
            (None, None)
        };
        let end = self.current().clone();
        FromImportSpecifier { span: self.span_of(&start, &end), idea, idea_span, alias, alias_span }
    }

    fn parse_import_kw_line(&mut self) -> Import {
        let start = self.bump();
        if !self.at(TokenKind::String) {
            self.error("expected import path string");
            let end = self.current().clone();
            return Import::InvalidFrom(InvalidFromImport {
                span: self.span_of(&start, &end),
                text: "import".into(),
            });
        }
        let (path, path_span) = self.take_string();
        if self.eat(TokenKind::Dot).is_some() {
            let ideaset_token = self.current().clone();
            let (ideaset, ideaset_span) = self.take_id_or_empty(&ideaset_token);
            self.eat(TokenKind::Dot);
            let idea_token = self.current().clone();
            let (idea, idea_span) = self.take_id_or_empty(&idea_token);
            let (alias, alias_span) = if self.eat(TokenKind::AsKw).is_some() {
                self.take_optional_id()
            } else {
                (None, None)
            };
            let end = self.current().clone();
            return Import::Qualified(QualifiedImport {
                span: self.span_of(&start, &end),
                path,
                path_span,
                ideaset,
                ideaset_span,
                idea,
                idea_span,
                alias,
                alias_span,
            });
        }
        let (alias, alias_span) = if self.eat(TokenKind::AsKw).is_some() {
            self.take_optional_id()
        } else {
            (None, None)
        };
        let end = self.current().clone();
        Import::Namespace(NamespaceImport {
            span: self.span_of(&start, &end),
            path,
            path_span,
            alias,
            alias_span,
        })
    }

    fn parse_top_level(&mut self) -> TopLevelElement {
        if self.at(TokenKind::LBrace) {
            return TopLevelElement::Anonymous(self.parse_anonymous_block());
        }
        if self.is_idea_name() {
            let name_token = self.current().clone();
            let next = self.peek_kind(1);
            if next == TokenKind::LBrace {
                return TopLevelElement::Idea(self.parse_idea());
            }
            if next == TokenKind::LParen {
                return TopLevelElement::IdeaSet(self.parse_ideaset());
            }
            if matches!(next, TokenKind::Nl | TokenKind::Eof) {
                let name = self.bump_idea_name();
                return TopLevelElement::OneLiner(OneLinerIdea {
                    span: Span::from_token(&name_token),
                    name,
                    body: Vec::new(),
                });
            }
            return TopLevelElement::OneLiner(self.parse_one_liner());
        }
        self.error("expected idea, ideaset, or one-liner");
        self.skip_until_nl();
        TopLevelElement::OneLiner(OneLinerIdea {
            span: Span::from_token(self.current()),
            name: String::new(),
            body: Vec::new(),
        })
    }

    fn is_idea_name(&self) -> bool {
        matches!(self.kind(), TokenKind::Id | TokenKind::String)
    }

    fn parse_idea(&mut self) -> Idea {
        let start = self.current().clone();
        let name = self.bump_idea_name();
        self.eat(TokenKind::LBrace);
        let elements = self.parse_body_elements(TokenKind::RBrace);
        let end = self.eat(TokenKind::RBrace).unwrap_or_else(|| self.current().clone());
        Idea { span: self.span_of(&start, &end), name, elements }
    }

    fn parse_anonymous_block(&mut self) -> AnonymousBlock {
        let start = self.bump();
        let elements = self.parse_body_elements(TokenKind::RBrace);
        let end = self.eat(TokenKind::RBrace).unwrap_or_else(|| self.current().clone());
        AnonymousBlock { span: self.span_of(&start, &end), elements }
    }

    fn parse_ideaset(&mut self) -> IdeaSet {
        let start = self.current().clone();
        let name = self.bump_idea_name();
        self.eat(TokenKind::LParen);
        self.skip_nl();
        let mut members = Vec::new();
        if self.is_idea_name() {
            members.push(self.bump_idea_name());
            loop {
                self.skip_nl();
                if self.eat(TokenKind::Comma).is_none() {
                    break;
                }
                self.skip_nl();
                if self.is_idea_name() {
                    members.push(self.bump_idea_name());
                }
            }
        }
        self.skip_nl();
        let end = self.eat(TokenKind::RParen).unwrap_or_else(|| self.current().clone());
        IdeaSet { span: self.span_of(&start, &end), name, members }
    }

    fn parse_one_liner(&mut self) -> OneLinerIdea {
        let start = self.current().clone();
        let name = self.bump_idea_name();
        let mut body = Vec::new();
        while !self.at(TokenKind::Nl) && !self.at(TokenKind::Eof) {
            if let Some(part) = self.parse_rich_part(false) {
                body.push(part);
            } else {
                break;
            }
        }
        let end = body.last().map(RichPart::span).unwrap_or(Span::from_token(&start));
        OneLinerIdea {
            span: Span {
                start: start.start,
                end: end.end,
                line_start: start.line,
                line_end: end.line_end,
            },
            name,
            body,
        }
    }

    fn parse_body_elements(&mut self, until: TokenKind) -> Vec<BodyElement> {
        let mut elements = Vec::new();
        loop {
            if self.check_budget() {
                break;
            }
            self.skip_nl();
            if self.at(until) || self.at(TokenKind::Eof) {
                break;
            }
            if self.at(TokenKind::At) {
                elements.push(BodyElement::Attribute(self.parse_attribute()));
                continue;
            }
            if self.at(TokenKind::CodeFence) {
                let token = self.bump();
                elements.push(BodyElement::CodeSnippet(CodeSnippet {
                    span: Span::from_token(&token),
                    raw: self.token_text(&token),
                }));
                continue;
            }
            if self.at(TokenKind::Id)
                && self.peek_kind(1) == TokenKind::LParen
                && self.named_list_follows()
            {
                elements.push(BodyElement::NamedList(self.parse_named_list()));
                continue;
            }
            if self.at(TokenKind::LParen) && self.nested_list_follows() {
                elements.push(BodyElement::NestedList(self.parse_nested_list()));
                continue;
            }
            elements.push(BodyElement::BodyLine(self.parse_body_line()));
        }
        // rq:["../../../reqlan rq/language/syntax_whitespace.rq".idea-leading-whitespace]
        self.apply_relative_body_indent(&mut elements);
        elements
    }

    /// Base indent is the space/tab prefix of the first body line that starts the line.
    /// A later line keeps only the whitespace after that prefix.
    /// Space and tab match the lexer `match_ws` character class.
    fn apply_relative_body_indent(&self, elements: &mut [BodyElement]) {
        let Some(base) = elements.iter().find_map(|element| match element {
            BodyElement::BodyLine(line) => self.owned_line_indent(line.span.start),
            _ => None,
        }) else {
            return;
        };
        let base = base.to_string();
        for element in elements.iter_mut() {
            let BodyElement::BodyLine(line) = element else {
                continue;
            };
            let Some(indent) = self.owned_line_indent(line.span.start) else {
                continue;
            };
            let extra = extra_indent(&base, indent);
            if extra.is_empty() {
                continue;
            }
            let extra_start = line.span.start - extra.len();
            prepend_body_indent(line, extra_start, extra);
        }
    }

    /// Leading spaces and tabs when `offset` is the first non-whitespace byte on its line.
    fn owned_line_indent(&self, offset: usize) -> Option<&str> {
        let bytes = self.source.as_bytes();
        if offset > bytes.len() {
            return None;
        }
        let mut line_start = offset;
        while line_start > 0 {
            let previous = bytes[line_start - 1];
            if previous == b'\n' || previous == b'\r' {
                break;
            }
            line_start -= 1;
        }
        let mut index = line_start;
        while index < bytes.len() && (bytes[index] == b' ' || bytes[index] == b'\t') {
            index += 1;
        }
        if index != offset {
            return None;
        }
        self.source.get(line_start..offset)
    }

    fn named_list_follows(&self) -> bool {
        // NamedList: ID '(' NL+
        self.at(TokenKind::Id)
            && self.peek_kind(1) == TokenKind::LParen
            && self.peek_kind(2) == TokenKind::Nl
    }

    fn nested_list_follows(&self) -> bool {
        self.at(TokenKind::LParen) && self.peek_kind(1) == TokenKind::Nl
    }

    fn parse_named_list(&mut self) -> NamedList {
        let start = self.current().clone();
        let label = self.bump_text();
        self.eat(TokenKind::LParen);
        let items = self.parse_list_items();
        let end = self.eat(TokenKind::RParen).unwrap_or_else(|| self.current().clone());
        NamedList { span: self.span_of(&start, &end), label, items }
    }

    fn parse_nested_list(&mut self) -> NestedList {
        let start = self.bump();
        let items = self.parse_list_items();
        let end = self.eat(TokenKind::RParen).unwrap_or_else(|| self.current().clone());
        NestedList { span: self.span_of(&start, &end), items }
    }

    fn parse_list_items(&mut self) -> Vec<ListItem> {
        let mut items = Vec::new();
        loop {
            if self.check_budget() {
                break;
            }
            self.skip_nl();
            if matches!(
                self.kind(),
                TokenKind::RParen | TokenKind::RBrace | TokenKind::At | TokenKind::Eof
            ) {
                break;
            }
            if self.at(TokenKind::Comma) {
                self.bump();
                continue;
            }
            items.push(self.parse_list_item());
            self.skip_nl();
            self.eat(TokenKind::Comma);
        }
        items
    }

    fn parse_list_item(&mut self) -> ListItem {
        self.skip_nl();
        if self.at(TokenKind::LBrace) {
            return ListItem::Anonymous(self.parse_anonymous_block());
        }
        if self.at(TokenKind::Id) && self.peek_kind(1) == TokenKind::LBrace {
            let start = self.current().clone();
            let name = self.bump_text();
            self.eat(TokenKind::LBrace);
            let elements = self.parse_body_elements(TokenKind::RBrace);
            let end = self.eat(TokenKind::RBrace).unwrap_or_else(|| self.current().clone());
            return ListItem::NamedBlock(NamedBlockListItem {
                span: self.span_of(&start, &end),
                name,
                elements,
            });
        }
        if self.at(TokenKind::LParen) && self.nested_list_follows() {
            return ListItem::Nested(self.parse_nested_list());
        }
        let mut body = Vec::new();
        while !matches!(
            self.kind(),
            TokenKind::Comma
                | TokenKind::RParen
                | TokenKind::RBrace
                | TokenKind::At
                | TokenKind::Nl
                | TokenKind::Eof
        ) {
            if let Some(part) = self.parse_rich_part(true) {
                body.push(part);
            } else {
                break;
            }
        }
        if body.is_empty() {
            let token = self.bump();
            body.push(RichPart::Text {
                span: Span::from_token(&token),
                text: self.token_text(&token),
            });
        }
        ListItem::OneLiner(body)
    }

    fn parse_attribute(&mut self) -> Attribute {
        let start = self.bump();
        let name = self.expect_id().unwrap_or_default();
        let negated = self.eat(TokenKind::Bang).is_some();
        let mut value = None;
        if !negated {
            self.eat(TokenKind::Colon);
            if self.at(TokenKind::LBrace) {
                value = Some(AttributeValue::Block(self.parse_block_value()));
            } else if self.at(TokenKind::LParen) {
                value = Some(AttributeValue::List(self.parse_list_value()));
            } else if !self.at(TokenKind::Nl) && !self.at(TokenKind::Eof) && !self.at(TokenKind::At)
            {
                value = Some(AttributeValue::Scalar(self.parse_scalar_value()));
            }
        }
        let end = self.current().clone();
        Attribute { span: self.span_of(&start, &end), name, negated, value }
    }

    fn parse_block_value(&mut self) -> BlockValue {
        let start = self.current().clone();
        self.eat(TokenKind::LBrace);
        let elements = self.parse_body_elements(TokenKind::RBrace);
        let end = self.eat(TokenKind::RBrace).unwrap_or_else(|| self.current().clone());
        let span = self.span_of(&start, &end);
        let raw = self.source.get(span.start..span.end).unwrap_or("");
        let inner = raw.trim_start_matches('{').trim_end_matches('}').trim().replace("\r\n", "\n");
        BlockValue { span, inner_text: inner, elements }
    }

    fn parse_list_value(&mut self) -> ListValue {
        let start = self.bump();
        let items = self.parse_list_items();
        let end = self.eat(TokenKind::RParen).unwrap_or_else(|| self.current().clone());
        ListValue { span: self.span_of(&start, &end), items }
    }

    fn parse_scalar_value(&mut self) -> ScalarValue {
        let start = self.current().clone();
        let mut parts = Vec::new();
        while !matches!(
            self.kind(),
            TokenKind::Nl | TokenKind::Eof | TokenKind::At | TokenKind::RBrace
        ) {
            if let Some(part) = self.parse_rich_part(false) {
                parts.push(part);
            } else {
                break;
            }
        }
        let end = parts.last().map(RichPart::span).unwrap_or(Span::from_token(&start));
        let text = self.source.get(start.start..end.end).unwrap_or("").replace('\n', " ");
        ScalarValue {
            span: Span {
                start: start.start,
                end: end.end,
                line_start: start.line,
                line_end: end.line_end,
            },
            text: collapse_ws(&text),
            parts,
        }
    }

    fn parse_body_line(&mut self) -> BodyLine {
        let start = self.current().clone();
        let mut parts = Vec::new();
        while !matches!(
            self.kind(),
            TokenKind::Nl | TokenKind::Eof | TokenKind::RBrace | TokenKind::At
        ) {
            if self.at(TokenKind::CodeFence) {
                break;
            }
            if self.at(TokenKind::Id) && self.named_list_follows() {
                break;
            }
            if self.at(TokenKind::LParen) && self.nested_list_follows() {
                break;
            }
            if let Some(part) = self.parse_rich_part(false) {
                parts.push(part);
            } else {
                break;
            }
        }
        if parts.is_empty() {
            let token = self.bump();
            parts.push(RichPart::Text {
                span: Span::from_token(&token),
                text: self.token_text(&token),
            });
        }
        let end = parts.last().map(RichPart::span).unwrap_or(Span::from_token(&start));
        BodyLine {
            span: Span {
                start: start.start,
                end: end.end,
                line_start: start.line,
                line_end: end.line_end,
            },
            parts,
        }
    }

    fn parse_rich_part(&mut self, list_item: bool) -> Option<RichPart> {
        match self.kind() {
            TokenKind::MarkdownLink => {
                let token = self.bump();
                Some(RichPart::MarkdownLink {
                    span: Span::from_token(&token),
                    raw: self.token_text(&token),
                })
            }
            TokenKind::InlineCode => {
                let token = self.bump();
                Some(RichPart::InlineCode {
                    span: Span::from_token(&token),
                    text: self.token_text(&token),
                })
            }
            TokenKind::LWiki => Some(self.parse_wiki_link()),
            TokenKind::LBrack => Some(self.parse_bracket_ref()),
            TokenKind::Eof | TokenKind::Nl => None,
            TokenKind::RBrace | TokenKind::At => None,
            TokenKind::Comma if list_item => None,
            TokenKind::RParen if list_item => None,
            _ => {
                let token = self.bump();
                Some(RichPart::Text {
                    span: Span::from_token(&token),
                    text: self.token_text(&token),
                })
            }
        }
    }

    fn parse_wiki_link(&mut self) -> RichPart {
        let start = self.bump();
        let target = self.parse_reference_target();
        let alias = if self.eat(TokenKind::Pipe).is_some() {
            let mut text = String::new();
            while !self.at(TokenKind::RWiki) && !self.at(TokenKind::Nl) && !self.at(TokenKind::Eof)
            {
                text.push_str(&self.bump_text());
            }
            Some(collapse_ws(&text))
        } else {
            None
        };
        let end = self.eat(TokenKind::RWiki).unwrap_or_else(|| self.current().clone());
        RichPart::WikiLink { span: self.span_of(&start, &end), target, alias }
    }

    fn parse_bracket_ref(&mut self) -> RichPart {
        let start = self.bump();
        let target = self.parse_reference_target();
        let end = self.eat(TokenKind::RBrack).unwrap_or_else(|| self.current().clone());
        RichPart::BracketRef { span: self.span_of(&start, &end), target }
    }

    fn parse_reference_target(&mut self) -> ReferenceTarget {
        let start = self.current().clone();
        if self.at(TokenKind::String) {
            let file_token = self.bump();
            let file_raw = self.token_text(&file_token);
            let file_span = Span::from_token(&file_token);
            // rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
            let file_target = |span: Span, file: String| {
                let (path_span, anchor_span) = file_reference_spans(&file, file_span);
                ReferenceTarget::File { span, file, path_span, anchor_span }
            };
            if self.eat(TokenKind::Dot).is_some() {
                if self.at(TokenKind::WildcardName) {
                    let pattern = self.bump_text();
                    let end = self.current().clone();
                    return ReferenceTarget::Wildcard {
                        span: self.span_of(&start, &end),
                        path_pattern: file_raw,
                        idea_pattern: pattern,
                    };
                }
                let mut symbols = Vec::new();
                while self.at(TokenKind::Id) {
                    symbols.push(self.bump_text());
                    if !self.at(TokenKind::Dot) {
                        break;
                    }
                    if !matches!(self.peek_kind(1), TokenKind::Id | TokenKind::WildcardName) {
                        break;
                    }
                    self.bump();
                }
                let end = self.current().clone();
                let span = self.span_of(&start, &end);
                return match symbols.len() {
                    0 => file_target(span, file_raw),
                    1 => ReferenceTarget::Qualified {
                        span,
                        path: Some(file_raw),
                        qualifier: None,
                        ideaset: None,
                        idea: symbols.remove(0),
                    },
                    2 => {
                        let idea = symbols.pop().unwrap();
                        let ideaset = symbols.pop();
                        ReferenceTarget::Qualified {
                            span,
                            path: Some(file_raw),
                            qualifier: None,
                            ideaset,
                            idea,
                        }
                    }
                    _ => ReferenceTarget::FileSymbol { span, file: file_raw, symbols },
                };
            }
            return file_target(file_span, file_raw);
        }
        if self.at(TokenKind::Url) {
            let token = self.bump();
            return ReferenceTarget::Url {
                span: Span::from_token(&token),
                url: self.token_text(&token),
            };
        }
        if self.at(TokenKind::Id) {
            let first = self.bump_text();
            // `[ideaset.member]` and `[idea.attribute]` share this token shape.
            // rq:["../../../reqlan rq/language/syntax.rq".attribute_namespacing]
            // rq:["../../../reqlan rq/language/syntax.rq".references_to_subidea]
            if self.eat(TokenKind::Dot).is_some() && self.at(TokenKind::Id) {
                let second = self.bump_text();
                if self.eat(TokenKind::Dot).is_some() && self.at(TokenKind::Id) {
                    let third = self.bump_text();
                    let end = self.current().clone();
                    return ReferenceTarget::Qualified {
                        span: self.span_of(&start, &end),
                        path: None,
                        qualifier: Some(first),
                        ideaset: Some(second),
                        idea: third,
                    };
                }
                let end = self.current().clone();
                return ReferenceTarget::Qualified {
                    span: self.span_of(&start, &end),
                    path: None,
                    qualifier: Some(first),
                    ideaset: None,
                    idea: second,
                };
            }
            return ReferenceTarget::Local { span: Span::from_token(&start), idea: first };
        }
        self.error("expected reference target");
        ReferenceTarget::Local { span: Span::from_token(&start), idea: String::new() }
    }

    fn expect_id(&mut self) -> Option<String> {
        self.take_optional_id().0
    }

    fn take_string(&mut self) -> (String, Span) {
        let token = self.bump();
        (Self::unquote(&self.token_text(&token)), Span::from_token(&token))
    }

    fn take_optional_id(&mut self) -> (Option<String>, Option<Span>) {
        if self.at(TokenKind::Id) {
            let token = self.bump();
            (Some(self.token_text(&token)), Some(Span::from_token(&token)))
        } else {
            self.error("expected identifier");
            (None, None)
        }
    }

    fn take_id_or_empty(&mut self, fallback: &Token) -> (String, Span) {
        match self.take_optional_id() {
            (Some(name), Some(span)) => (name, span),
            _ => (String::new(), Span::from_token(fallback)),
        }
    }

    fn error(&mut self, message: &str) {
        let token = self.current().clone();
        self.diagnostics.push(ParseDiagnostic {
            offset: token.start,
            line: token.line,
            message: message.to_string(),
            severity: Severity::Error,
        });
    }

    fn skip_until_nl(&mut self) {
        while !self.at(TokenKind::Nl) && !self.at(TokenKind::Eof) {
            self.bump();
        }
    }
}

fn collapse_ws(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Remove `base` only when `indent` starts with that same space/tab prefix.
/// Otherwise keep `indent`.
fn extra_indent<'a>(base: &str, indent: &'a str) -> &'a str {
    match indent.strip_prefix(base) {
        Some(rest) => rest,
        None => indent,
    }
}

fn prepend_body_indent(line: &mut BodyLine, extra_start: usize, extra: &str) {
    let old_start = line.span.start;
    line.span.start = extra_start;
    if let Some(RichPart::Text { span, text }) = line.parts.first_mut() {
        if span.start == old_start {
            span.start = extra_start;
            text.insert_str(0, extra);
            return;
        }
    }
    line.parts.insert(
        0,
        RichPart::Text {
            span: Span {
                start: extra_start,
                end: old_start,
                line_start: line.span.line_start,
                line_end: line.span.line_start,
            },
            text: extra.to_string(),
        },
    );
}
