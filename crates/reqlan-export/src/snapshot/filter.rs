//! Idea filtering for export snapshots.
//! rq:["../../../../reqlan rq/core_analysis/export.rq".export_pipeline]
//! rq:["../../../../reqlan rq/core_analysis/search_filters.rq".search_filter_scope]

use crate::types::ExportRequest;
use reqlan_index::ignore::RqIgnoreFilter;
use reqlan_index::IdeaSummary;
use reqlan_search::parse_search_query;

pub(crate) fn filter_export_ideas(
    summaries: Vec<IdeaSummary>,
    request: &ExportRequest,
) -> Vec<IdeaSummary> {
    let query = parse_search_query(request.filter.as_deref().unwrap_or_default());
    let ignore =
        request.exclude_ignored_files.then(|| RqIgnoreFilter::load(&request.workspace_root));
    summaries
        .into_iter()
        .filter(|summary| {
            !(request.exclude_secret_files && is_secret_rq_path(&summary.file_uri))
                && !ignore.as_ref().is_some_and(|filter| filter.ignores(&summary.file_uri, false))
                && query.matches(&summary.attributes)
        })
        .collect()
}

fn is_secret_rq_path(file_uri: &str) -> bool {
    file_uri
        .replace('\\', "/")
        .rsplit('/')
        .next()
        .unwrap_or(file_uri)
        .to_ascii_lowercase()
        .ends_with(".secret.rq")
}
