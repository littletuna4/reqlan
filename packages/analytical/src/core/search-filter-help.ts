/**
 * One help text for search filter syntax.
 * rq:["../../../../reqlan rq/core_analysis/search_filters.rq".search_filter_help]
 */

/** One-line hint for narrow surfaces (placeholders, empty states). */
export const SEARCH_FILTER_HINT =
    'Filter by attribute: has:todo  -has:tests  has:~stat  status:done  owner~jan';

export const SEARCH_FILTER_HELP = `Attribute filters mix with free text. All filters must match.

- has:key: the attribute exists. Example: has:todo
- -has:key: the attribute does not exist. Example: -has:tests
- has:~key: an attribute name fuzzy-matches key. Example: has:~stat (status, statement)
- key:value: the attribute has this exact value. Example: status:done
- key~value: the attribute value fuzzy-matches. Example: status~prog (in-progress)
- -<filter>: invert any filter. Example: -status:done

Values ignore case. A list value matches when one element matches. Flags match true or false. Quote values that contain spaces: owner:"Jane Doe". Quote a phrase to search it as text: "a:b".

When the query has filters, results are ideas only (no files). Filters with no free text list every matching idea.

- has:todo -status:done: open work that is not done
- cache status~prog: "cache" ideas that are in progress
- has:~test -has:implementation: ideas with tests but no @implementation`;
