//! Map the serve `RenderHtmlRequest` proto onto the export request builder.
//! rq:["../../../reqlan rq/cli/serve.rq".serve_on_demand]

use crate::proto::RenderHtmlRequest;
use reqlan_export::{ExportFormat, ExportHeaderLink, ExportRequest};
use std::path::{Path, PathBuf};

/// Map a `RenderHtmlRequest` onto the existing `ExportRequest` builder.
/// All fields from `ExportRequest` are honoured (see the proto file).
pub(crate) fn to_export_request(
    workspace_root: &Path,
    request: RenderHtmlRequest,
) -> ExportRequest {
    ExportRequest {
        format: ExportFormat::Html,
        output_dir: PathBuf::from(&request.output_dir),
        export_name: request.export_name,
        workspace_root: workspace_root.to_path_buf(),
        template_id: request.template_id,
        scope: request.scope,
        source_file_uri: request.source_file_uri,
        include_requirements_page: request.include_requirements_page,
        include_graph_page: request.include_graph_page,
        print_entry_file_name: request.print_entry_file_name,
        exclude_secret_files: request.exclude_secret_files,
        exclude_ignored_files: request.exclude_ignored_files,
        runtime_mode: request.runtime_mode,
        cluster_strategy: request.cluster_strategy,
        include_idea_pages: request.include_idea_pages,
        include_file_pages: request.include_file_pages,
        include_code_file_pages: request.include_code_file_pages,
        include_cluster_pages: request.include_cluster_pages,
        include_folder_pages: request.include_folder_pages,
        include_attribute_pages: request.include_attribute_pages,
        include_print_pages: request.include_print_pages,
        attribute_filters: request
            .attribute_filters
            .into_iter()
            .map(|filter| reqlan_export::AttributeFilter {
                key: filter.key,
                value: filter.value,
                not_present: filter.not_present,
            })
            .collect(),
        max_graph_nodes: request.max_graph_nodes.and_then(|value| usize::try_from(value).ok()),
        url_base: request.url_base,
        header_link: match (request.header_link_href, request.header_link_label) {
            (Some(href), label) => {
                Some(ExportHeaderLink { href, label: label.unwrap_or_default() })
            }
            _ => None,
        },
    }
}
