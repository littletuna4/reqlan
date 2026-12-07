//! HTML export writes the TS page-template set and embeds existing CSS/JS assets.
//! rq:["../../../reqlan rq/core_analysis/rust_port.rq".export_rust]
//! rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_render_write_split]

use crate::html_template::{
    render_attribute_detail_page, render_attributes_index_page, render_cluster_detail_page,
    render_clusters_index_page, render_code_file_detail_page, render_code_files_index_page,
    render_file_detail_page, render_files_index_page, render_folder_detail_page,
    render_folders_index_page, render_graph_page, render_home_page, render_idea_detail_page,
    render_ideas_index_page, render_print_cluster_page, render_print_code_file_page,
    render_print_file_page, render_print_home_page, render_print_idea_page,
};
use crate::html_utils::stringify_json;
use crate::json::ExportError;
use crate::snapshot::ensure_html_file_name;
use crate::types::{ExportRequest, ExportResult, ExportSnapshot};

use std::fs;
use std::path::Path;

// Explorer assets concatenate with the shared bundle; emitted filenames stay unchanged.
// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_file_explorer]
const SHARED_STYLES: &str =
    concat!(include_str!("../assets/styles.css"), include_str!("../assets/explorer.css"),);
const APP_JS: &str =
    concat!(include_str!("../assets/app.js"), include_str!("../assets/explorer.js"),);

/// A page rendered by the HTML export, ready to be written to disk or served directly.
#[derive(Debug, Clone)]
pub struct RenderedPage {
    pub path: std::path::PathBuf,
    pub content_type: Option<String>,
    pub content: String,
}

/// One renderable page in the export: its path relative to the export root,
/// and the recipe used to render it. Split out so callers can plan the full
/// page set cheaply and render only the pages they need.
/// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_render_write_split]
pub struct PlannedPage {
    /// Relative path of the page inside the export root, e.g. `ideas/foo.html`.
    pub path: std::path::PathBuf,
    kind: PageKind,
}

enum PageKind {
    Styles,
    AppJs,
    SearchIndex,
    ExportJson,
    GraphJson,
    SearchJson,
    SiteManifest,
    Home,
    PrintHome,
    Requirements,
    Graph,
    IdeasIndex,
    FilesIndex,
    CodeFilesIndex,
    ClustersIndex,
    FoldersIndex,
    AttributesIndex,
    IdeaDetail(usize),
    FileDetail(usize),
    CodeFileDetail(usize),
    FolderDetail(usize),
    ClusterDetail(usize),
    AttributeDetail(usize),
    PrintIdea(usize),
    PrintFile(usize),
    PrintCodeFile(usize),
    PrintCluster(usize),
}

fn site_manifest_json(snapshot: &ExportSnapshot) -> serde_json::Value {
    serde_json::json!({
        "home": snapshot.manifest.home,
        "ideasIndex": snapshot.manifest.ideas_index,
        "filesIndex": snapshot.manifest.files_index,
        "clustersIndex": snapshot.manifest.clusters_index,
        "attributesIndex": snapshot.manifest.attributes_index,
        "codeFilesIndex": snapshot.manifest.code_files_index,
        "graph": snapshot.manifest.graph,
        "printHome": snapshot.manifest.print_home,
        "dataExport": snapshot.manifest.data_export,
        "dataGraph": snapshot.manifest.data_graph,
        "dataSearch": snapshot.manifest.data_search,
        "dataManifest": snapshot.manifest.data_manifest,
        "pageOptions": snapshot.page_options,
        "runtimeMode": snapshot.runtime_mode,
        "clusterStrategy": snapshot.cluster_strategy
    })
}

fn rel(path: &str) -> std::path::PathBuf {
    std::path::PathBuf::from(path)
}

/// Plan every page the export would write, in stable push order.
/// Cheap: no page content is built yet.
pub fn plan_pages(
    snapshot: &ExportSnapshot,
    request: &ExportRequest,
) -> Result<Vec<PlannedPage>, ExportError> {
    let print_file_name = ensure_html_file_name(&request.print_entry_file_name);
    let mut pages: Vec<PlannedPage> = Vec::new();
    let mut push = |path: std::path::PathBuf, kind: PageKind| {
        pages.push(PlannedPage { path, kind });
    };

    push(rel("assets/styles.css"), PageKind::Styles);
    push(rel("assets/app.js"), PageKind::AppJs);
    push(rel("assets/search-index.js"), PageKind::SearchIndex);
    push(rel("data/export.json"), PageKind::ExportJson);
    push(rel("data/graph.json"), PageKind::GraphJson);
    push(rel("data/search.json"), PageKind::SearchJson);
    push(rel(&snapshot.manifest.data_manifest.path), PageKind::SiteManifest);

    let is_print_mode = snapshot.runtime_mode == "print";
    push(rel(&snapshot.manifest.home.path), PageKind::Home);
    if snapshot.page_options.include_print_pages {
        push(rel(&print_file_name), PageKind::PrintHome);
    }
    if !is_print_mode {
        if request.include_requirements_page {
            push(rel("requirements.html"), PageKind::Requirements);
        }
        if request.include_graph_page && snapshot.page_options.include_graph_page {
            push(rel("graph.html"), PageKind::Graph);
        }
        push(rel(&snapshot.manifest.ideas_index.path), PageKind::IdeasIndex);
        if snapshot.page_options.include_file_pages {
            push(rel(&snapshot.manifest.files_index.path), PageKind::FilesIndex);
        }
        if snapshot.page_options.include_code_file_pages {
            push(rel(&snapshot.manifest.code_files_index.path), PageKind::CodeFilesIndex);
        }
        if snapshot.page_options.include_cluster_pages {
            push(rel(&snapshot.manifest.clusters_index.path), PageKind::ClustersIndex);
        }
        if snapshot.page_options.include_folder_pages {
            push(rel(&snapshot.manifest.folders_index.path), PageKind::FoldersIndex);
        }
        push(rel(&snapshot.manifest.attributes_index.path), PageKind::AttributesIndex);
    }
    if snapshot.page_options.include_idea_pages {
        for (index, idea) in snapshot.ideas.iter().enumerate() {
            push(rel(&idea.page.path), PageKind::IdeaDetail(index));
        }
    }
    if snapshot.page_options.include_file_pages {
        for (index, file) in snapshot.files.iter().enumerate() {
            push(rel(&file.page.path), PageKind::FileDetail(index));
        }
    }
    if snapshot.page_options.include_code_file_pages {
        for (index, file) in snapshot.code_files.iter().enumerate() {
            push(rel(&file.page.path), PageKind::CodeFileDetail(index));
        }
    }
    if snapshot.page_options.include_folder_pages {
        for (index, folder) in snapshot.folders.iter().enumerate() {
            push(rel(&folder.page.path), PageKind::FolderDetail(index));
        }
    }
    if snapshot.page_options.include_cluster_pages {
        for (index, cluster) in snapshot.clusters.iter().enumerate() {
            push(rel(&cluster.page.path), PageKind::ClusterDetail(index));
        }
    }
    if snapshot.page_options.include_attribute_pages {
        for (index, attribute) in snapshot.attributes.iter().enumerate() {
            push(rel(&attribute.page.path), PageKind::AttributeDetail(index));
        }
    }
    if snapshot.page_options.include_print_pages {
        for (index, idea) in snapshot.ideas.iter().enumerate() {
            if let Some(path) = &idea.page.printable_path {
                push(rel(path), PageKind::PrintIdea(index));
            }
        }
        for (index, file) in snapshot.files.iter().enumerate() {
            push(rel(&file.print_page.path), PageKind::PrintFile(index));
        }
        if snapshot.page_options.include_code_file_pages {
            for (index, file) in snapshot.code_files.iter().enumerate() {
                push(rel(&file.print_page.path), PageKind::PrintCodeFile(index));
            }
        }
        if snapshot.page_options.include_cluster_pages {
            for (index, cluster) in snapshot.clusters.iter().enumerate() {
                if let Some(path) = &cluster.page.printable_path {
                    push(rel(path), PageKind::PrintCluster(index));
                }
            }
        }
    }

    Ok(pages)
}

/// Render one planned page to its final bytes (as UTF-8 text).
/// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_render_write_split]
pub fn render_planned_page(snapshot: &ExportSnapshot, plan: &PlannedPage) -> String {
    let is_print_mode = snapshot.runtime_mode == "print";
    match &plan.kind {
        PageKind::Styles => SHARED_STYLES.to_string(),
        PageKind::AppJs => APP_JS.to_string(),
        PageKind::SearchIndex => build_search_index_script(&snapshot.search_documents),
        PageKind::ExportJson => stringify_json(snapshot),
        PageKind::GraphJson => stringify_json(&snapshot.graphs.workspace),
        PageKind::SearchJson => stringify_json(&snapshot.search_documents),
        PageKind::SiteManifest => stringify_json(&site_manifest_json(snapshot)),
        PageKind::Home => {
            if is_print_mode {
                render_print_home_page(snapshot)
            } else {
                render_home_page(snapshot)
            }
        }
        PageKind::PrintHome => render_print_home_page(snapshot),
        PageKind::Requirements => render_ideas_index_page(snapshot),
        PageKind::Graph => render_graph_page(snapshot),
        PageKind::IdeasIndex => render_ideas_index_page(snapshot),
        PageKind::FilesIndex => render_files_index_page(snapshot),
        PageKind::CodeFilesIndex => render_code_files_index_page(snapshot),
        PageKind::ClustersIndex => render_clusters_index_page(snapshot),
        PageKind::FoldersIndex => render_folders_index_page(snapshot),
        PageKind::AttributesIndex => render_attributes_index_page(snapshot),
        PageKind::IdeaDetail(index) => render_idea_detail_page(snapshot, &snapshot.ideas[*index]),
        PageKind::FileDetail(index) => render_file_detail_page(snapshot, &snapshot.files[*index]),
        PageKind::CodeFileDetail(index) => {
            render_code_file_detail_page(snapshot, &snapshot.code_files[*index])
        }
        PageKind::FolderDetail(index) => {
            render_folder_detail_page(snapshot, &snapshot.folders[*index])
        }
        PageKind::ClusterDetail(index) => {
            render_cluster_detail_page(snapshot, &snapshot.clusters[*index])
        }
        PageKind::AttributeDetail(index) => {
            render_attribute_detail_page(snapshot, &snapshot.attributes[*index])
        }
        PageKind::PrintIdea(index) => render_print_idea_page(snapshot, &snapshot.ideas[*index]),
        PageKind::PrintFile(index) => render_print_file_page(snapshot, &snapshot.files[*index]),
        PageKind::PrintCodeFile(index) => {
            render_print_code_file_page(snapshot, &snapshot.code_files[*index])
        }
        PageKind::PrintCluster(index) => {
            render_print_cluster_page(snapshot, &snapshot.clusters[*index])
        }
    }
}

pub fn render_html_pages(
    snapshot: &ExportSnapshot,
    request: &ExportRequest,
) -> Result<Vec<RenderedPage>, ExportError> {
    let output_dir = request.output_dir.join(&request.export_name);
    let plans = plan_pages(snapshot, request)?;
    let mut pages: Vec<RenderedPage> = Vec::with_capacity(plans.len());
    for plan in plans {
        pages.push(RenderedPage {
            path: output_dir.join(&plan.path),
            content_type: content_type_for(&plan.path),
            content: render_planned_page(snapshot, &plan),
        });
    }
    Ok(pages)
}

pub fn write_html_export(
    snapshot: &ExportSnapshot,
    request: &ExportRequest,
) -> Result<ExportResult, ExportError> {
    let pages = render_html_pages(snapshot, request)?;
    for page in &pages {
        write_page(&page.path, page.content.clone())?;
    }

    let output_dir = request.output_dir.join(&request.export_name);
    let data_dir = output_dir.join("data");
    let print_file_name = ensure_html_file_name(&request.print_entry_file_name);
    let index_file_path = output_dir.join(&snapshot.manifest.home.path);
    let ideas_index_file_path = output_dir.join(&snapshot.manifest.ideas_index.path);
    let files_index_file_path = output_dir.join(&snapshot.manifest.files_index.path);
    let code_files_index_file_path = output_dir.join(&snapshot.manifest.code_files_index.path);
    let clusters_index_file_path = output_dir.join(&snapshot.manifest.clusters_index.path);
    let attributes_index_file_path = output_dir.join(&snapshot.manifest.attributes_index.path);
    let folders_index_file_path = output_dir.join(&snapshot.manifest.folders_index.path);
    let print_file_path = output_dir.join(&print_file_name);
    let data_file_path = data_dir.join("export.json");
    let manifest_file_path = output_dir.join(&snapshot.manifest.data_manifest.path);
    let requirements_file_path =
        request.include_requirements_page.then(|| output_dir.join("requirements.html"));
    let graph_file_path = request.include_graph_page.then(|| output_dir.join("graph.html"));

    Ok(ExportResult {
        output_dir,
        index_file_path,
        print_file_path,
        data_file_path,
        requirements_file_path,
        graph_file_path: graph_file_path.filter(|_| snapshot.page_options.include_graph_page),
        ideas_index_file_path: Some(ideas_index_file_path),
        files_index_file_path: snapshot
            .page_options
            .include_file_pages
            .then_some(files_index_file_path),
        code_files_index_file_path: snapshot
            .page_options
            .include_code_file_pages
            .then_some(code_files_index_file_path),
        clusters_index_file_path: Some(clusters_index_file_path),
        folders_index_file_path: snapshot
            .page_options
            .include_folder_pages
            .then_some(folders_index_file_path),
        attributes_index_file_path: Some(attributes_index_file_path),
        manifest_file_path: Some(manifest_file_path),
    })
}

fn content_type_for(path: &Path) -> Option<String> {
    let extension = path.extension().and_then(|value| value.to_str())?.to_ascii_lowercase();
    let content_type = match extension.as_str() {
        "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "png" => "image/png",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "csv" => "text/csv; charset=utf-8",
        "md" => "text/markdown; charset=utf-8",
        "txt" => "text/plain; charset=utf-8",
        _ => return None,
    };
    Some(content_type.to_string())
}

fn write_page(path: &Path, html: String) -> Result<(), ExportError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(path, html)?;
    Ok(())
}

fn build_search_index_script(documents: &[crate::types::ExportSearchDocument]) -> String {
    format!(
        "globalThis.__REQLAN_SEARCH_INDEX__ = {};\n",
        serde_json::to_string(documents).unwrap_or_else(|_| "[]".into()).replace('<', "\\u003c")
    )
}
