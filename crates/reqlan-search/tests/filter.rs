//! rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_syntax]

use reqlan_index::{AttributeValue, IdeaAttributeMap};
use reqlan_search::{parse_search_query, AttributeFilter, FilterTest};

fn attrs(pairs: &[(&str, AttributeValue)]) -> IdeaAttributeMap {
    pairs.iter().map(|(key, value)| ((*key).to_string(), value.clone())).collect()
}

fn text(value: &str) -> AttributeValue {
    AttributeValue::Text(value.to_string())
}

fn only_filter(query: &str) -> AttributeFilter {
    let parsed = parse_search_query(query);
    assert_eq!(parsed.text, "", "{query}");
    assert_eq!(parsed.filters.len(), 1, "{query}");
    parsed.filters[0].clone()
}

fn matches(query: &str, attributes: &IdeaAttributeMap) -> bool {
    parse_search_query(query).matches(attributes)
}

// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_has]
// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_fuzzy_key]
// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_exact_value]
// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_fuzzy_value]
#[test]
fn parses_each_filter_form() {
    assert_eq!(only_filter("has:todo").test, FilterTest::Has("todo".into()));
    assert_eq!(only_filter("has:~stat").test, FilterTest::HasFuzzy("stat".into()));
    assert_eq!(
        only_filter("status:done").test,
        FilterTest::Equals { key: "status".into(), value: "done".into() }
    );
    assert_eq!(
        only_filter("status~prog").test,
        FilterTest::Like { key: "status".into(), value: "prog".into() }
    );
    assert!(!only_filter("status:done").negated);
}

// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_syntax]
#[test]
fn parses_free_text_and_filters_together() {
    let parsed = parse_search_query("cache has:todo  layer -status:done");
    assert_eq!(parsed.text, "cache layer");
    assert_eq!(parsed.filters.len(), 2);
    assert!(parsed.filters[1].negated);
}

// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_syntax]
#[test]
fn quoted_phrase_stays_free_text() {
    let parsed = parse_search_query("\"a:b c\" more");
    assert_eq!(parsed.text, "a:b c more");
    assert!(parsed.filters.is_empty());
}

// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_syntax]
#[test]
fn quoted_value_is_one_value() {
    assert_eq!(
        only_filter("owner:\"Jane Doe\"").test,
        FilterTest::Equals { key: "owner".into(), value: "Jane Doe".into() }
    );
    assert!(matches("owner:\"jane doe\"", &attrs(&[("owner", text("Jane Doe"))])));
}

// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_syntax]
// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_has]
#[test]
fn malformed_terms_stay_free_text() {
    for term in ["has:", "status:", ":done", "has:~", "has~x", "has:a.b", "-", "-word"] {
        let parsed = parse_search_query(term);
        assert!(parsed.filters.is_empty(), "{term}");
        assert_eq!(parsed.text, term, "{term}");
    }
}

// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_has]
#[test]
fn has_matches_any_value_kind() {
    for value in [text(""), AttributeValue::Flag(false), AttributeValue::List(vec![])] {
        assert!(matches("has:todo", &attrs(&[("todo", value)])));
    }
    assert!(!matches("has:todo", &attrs(&[("status", text("done"))])));
}

// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_fuzzy_key]
#[test]
fn fuzzy_key_matches_subsequence_of_attribute_name() {
    let idea = attrs(&[("implementation", text("x"))]);
    assert!(matches("has:~impl", &idea));
    assert!(matches("has:~IMPL", &idea));
    assert!(matches("has:~imtn", &idea));
    assert!(!matches("has:~tests", &idea));
}

// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_exact_value]
// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_value_match]
#[test]
fn exact_value_matches_text_list_and_flag() {
    assert!(matches("status:DONE", &attrs(&[("status", text("  done "))])));
    assert!(!matches("status:don", &attrs(&[("status", text("done"))])));
    assert!(matches(
        "tags:export",
        &attrs(&[("tags", AttributeValue::List(vec!["cli".into(), "Export".into()]))])
    ));
    assert!(matches("required:true", &attrs(&[("required", AttributeValue::Flag(true))])));
    assert!(matches("required:false", &attrs(&[("required", AttributeValue::Flag(false))])));
    assert!(!matches("required:true", &attrs(&[("required", AttributeValue::Flag(false))])));
    assert!(!matches("status:done", &attrs(&[])));
}

// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_fuzzy_value]
#[test]
fn fuzzy_value_ignores_separators_and_accepts_subsequence() {
    let idea = attrs(&[("status", text("In-Progress"))]);
    assert!(matches("status~prog", &idea));
    assert!(matches("status~in_progress", &idea));
    assert!(matches("status~inpg", &idea));
    assert!(!matches("status~done", &idea));
    assert!(!matches("owner~prog", &idea));
}

// rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_negation]
#[test]
fn negation_inverts_each_form() {
    let idea = attrs(&[("status", text("done"))]);
    assert!(!matches("-has:status", &idea));
    assert!(matches("-has:todo", &idea));
    assert!(!matches("-has:~stat", &idea));
    assert!(!matches("-status:done", &idea));
    assert!(matches("-status:draft", &idea));
    assert!(matches("-owner:jan", &idea));
    assert!(!matches("-status~don", &idea));
    assert!(matches("-has:todo status:done", &idea));
    assert!(!matches("-has:todo status:draft", &idea));
}
