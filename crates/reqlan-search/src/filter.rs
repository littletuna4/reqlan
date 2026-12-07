//! Attribute filter terms inside a search query.
//! rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_syntax]
//! rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_has]
//! rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_fuzzy_key]
//! rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_exact_value]
//! rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_fuzzy_value]
//! rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_negation]
//! rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_value_match]

use crate::fuzzy::{fuzzy_subsequence, normalize_search_separators};
use reqlan_index::{AttributeValue, IdeaAttributeMap};

const HAS_KEY: &str = "has";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FilterTest {
    /// `has:key`
    Has(String),
    /// `has:~key`
    HasFuzzy(String),
    /// `key:value`
    Equals { key: String, value: String },
    /// `key~value`
    Like { key: String, value: String },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AttributeFilter {
    pub test: FilterTest,
    pub negated: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SearchQuery {
    pub text: String,
    pub filters: Vec<AttributeFilter>,
}

impl SearchQuery {
    pub fn has_filters(&self) -> bool {
        !self.filters.is_empty()
    }

    pub fn matches(&self, attributes: &IdeaAttributeMap) -> bool {
        self.filters.iter().all(|filter| filter.matches(attributes))
    }
}

impl AttributeFilter {
    pub fn matches(&self, attributes: &IdeaAttributeMap) -> bool {
        let hit = match &self.test {
            FilterTest::Has(key) => attributes.contains_key(key),
            FilterTest::HasFuzzy(key) => attributes.keys().any(|name| fuzzy_matches(name, key)),
            FilterTest::Equals { key, value } => {
                let wanted = value.trim().to_lowercase();
                attribute_texts(attributes.get(key))
                    .iter()
                    .any(|text| text.trim().to_lowercase() == wanted)
            }
            FilterTest::Like { key, value } => {
                attribute_texts(attributes.get(key)).iter().any(|text| fuzzy_matches(text, value))
            }
        };
        hit != self.negated
    }
}

pub fn parse_search_query(query: &str) -> SearchQuery {
    let mut text: Vec<String> = Vec::new();
    let mut filters = Vec::new();
    for term in split_terms(query) {
        match parse_filter(&term) {
            Some(filter) => filters.push(filter),
            None => text.push(unquote(&term).to_string()),
        }
    }
    SearchQuery { text: text.join(" "), filters }
}

fn split_terms(query: &str) -> Vec<String> {
    let mut terms = Vec::new();
    let mut current = String::new();
    let mut quoted = false;
    for ch in query.chars() {
        if ch == '"' {
            quoted = !quoted;
            current.push(ch);
        } else if ch.is_whitespace() && !quoted {
            if !current.is_empty() {
                terms.push(std::mem::take(&mut current));
            }
        } else {
            current.push(ch);
        }
    }
    if !current.is_empty() {
        terms.push(current);
    }
    terms
}

fn parse_filter(term: &str) -> Option<AttributeFilter> {
    let (negated, body) = match term.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, term),
    };
    let split = body.find([':', '~'])?;
    let (key, op, rest) = (&body[..split], &body[split..=split], &body[split + 1..]);
    if !is_attribute_name(key) {
        return None;
    }
    let value = unquote(rest);
    if value.trim().is_empty() {
        return None;
    }
    let test = match (key, op) {
        (HAS_KEY, ":") => match value.strip_prefix('~') {
            Some(fuzzy) if !fuzzy.trim().is_empty() => FilterTest::HasFuzzy(fuzzy.to_string()),
            Some(_) => return None,
            None if is_attribute_name(value) => FilterTest::Has(value.to_string()),
            None => return None,
        },
        (HAS_KEY, _) => return None,
        (_, ":") => FilterTest::Equals { key: key.to_string(), value: value.to_string() },
        _ => FilterTest::Like { key: key.to_string(), value: value.to_string() },
    };
    Some(AttributeFilter { test, negated })
}

fn is_attribute_name(value: &str) -> bool {
    !value.is_empty() && value.chars().all(|ch| ch.is_alphanumeric() || ch == '_' || ch == '-')
}

fn unquote(value: &str) -> &str {
    value.strip_prefix('"').map(|inner| inner.strip_suffix('"').unwrap_or(inner)).unwrap_or(value)
}

fn attribute_texts(value: Option<&AttributeValue>) -> Vec<String> {
    match value {
        Some(AttributeValue::Text(text)) => vec![text.clone()],
        Some(AttributeValue::List(items)) => items.clone(),
        Some(AttributeValue::Flag(flag)) => vec![flag.to_string()],
        None => Vec::new(),
    }
}

fn fuzzy_matches(hay: &str, needle: &str) -> bool {
    hay.to_lowercase().contains(&needle.trim().to_lowercase())
        || fuzzy_subsequence(
            &normalize_search_separators(hay),
            &normalize_search_separators(needle),
        )
}
