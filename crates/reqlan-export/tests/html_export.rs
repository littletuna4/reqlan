//! rq:["../../../reqlan rq/core_analysis/rust_port.rq".export_rust]
//! rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export]
//! rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_graph_page]
//! rq:["../../../reqlan rq/extension/workspace-summary/ideas_summary/graphical_graph.rq".wildcard_refs_toggle]

use reqlan_export::{
    build_export_snapshot, write_html_export, ExportFormat, ExportHeaderLink, ExportRequest,
};
use reqlan_index::{idea_id, EdgeKind, EdgeRecord, IdeaKind, IdeaRecord, IndexStore};

fn idea(file_uri: &str, name: &str, summary: &str, attributes_json: &str) -> IdeaRecord {
    IdeaRecord {
        id: idea_id(file_uri, name),
        name: name.into(),
        kind: IdeaKind::Block,
        file_uri: file_uri.into(),
        line_start: 0,
        line_end: 2,
        summary: summary.into(),
        attributes_json: attributes_json.into(),
        content_hash: "x".into(),
        git_created_at: None,
        git_modified_at: None,
        git_change_count: None,
    }
}

fn persist_pair(store: &mut IndexStore) -> (IdeaRecord, IdeaRecord) {
    let file_a = "reqs/a.rq";
    let file_b = "reqs/b.rq";
    let alpha = idea(
        file_a,
        "alpha",
        "alpha links to [beta] and keeps reading.",
        r#"{"status":"todo","tags":["ui","export"]}"#,
    );
    let beta = idea(file_b, "beta", "beta summary", r#"{"status":"done","tags":["export"]}"#);
    let edges = vec![
        EdgeRecord {
            id: "edge-1".into(),
            source_id: alpha.id.clone(),
            target_id: Some(beta.id.clone()),
            target_file: None,
            kind: EdgeKind::References,
            label: Some("beta".into()),
            source_line: None,
            snippet: Some("[beta]".into()),
            is_resolved: Some(true),
            source_offset_start: None,
            source_offset_end: None,
        },
        EdgeRecord {
            id: "edge-file".into(),
            source_id: alpha.id.clone(),
            target_id: None,
            target_file: Some("src/app.ts".into()),
            kind: EdgeKind::FileReference,
            label: Some("app.ts".into()),
            source_line: None,
            snippet: None,
            is_resolved: Some(true),
            source_offset_start: None,
            source_offset_end: None,
        },
    ];
    store.upsert_document(file_a, "hash-a", std::slice::from_ref(&alpha), &edges, None).unwrap();
    store.upsert_document(file_b, "hash-b", std::slice::from_ref(&beta), &[], None).unwrap();
    (alpha, beta)
}

fn html_request(output_dir: &std::path::Path, export_name: &str) -> ExportRequest {
    ExportRequest {
        format: ExportFormat::Html,
        output_dir: output_dir.to_path_buf(),
        export_name: export_name.into(),
        workspace_root: std::path::PathBuf::from("/workspace/reqlan"),
        include_requirements_page: true,
        include_graph_page: true,
        ..ExportRequest::default()
    }
}

fn temp_out(label: &str) -> std::path::PathBuf {
    let nanos =
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
    std::env::temp_dir().join(format!("reqlan-html-{label}-{nanos}"))
}

fn read(path: &std::path::Path) -> String {
    std::fs::read_to_string(path).unwrap_or_else(|error| panic!("read {}: {error}", path.display()))
}

/// Entity tiles from `render_entity_layout_card` must not emit a card-width resize handle.
fn assert_entity_tiles_lack_width_resize(html: &str) {
    let marker = r#"class="entity-card layout-card""#;
    assert!(html.contains(marker), "expected entity tiles in {html}");
    let mut rest = html;
    while let Some(start) = rest.find(marker) {
        let from = &rest[start..];
        let body = from
            .find(r#"class="layout-card-body""#)
            .unwrap_or_else(|| panic!("entity tile missing body near {from}"));
        let after_body = &from[body..];
        let close = after_body
            .find("\n        </div>")
            .or_else(|| after_body.find("</div>"))
            .unwrap_or_else(|| panic!("entity tile missing close near {from}"));
        let card = &from[..body + close];
        assert!(
            !card.contains("data-layout-resize"),
            "entity tile must not be width-resizable: {card}"
        );
        rest = &from[marker.len()..];
    }
}

fn idea_table_row(html: &str, name: &str) -> String {
    let marker = format!(">{name}</a></strong>");
    let start = html.find(&marker).unwrap_or_else(|| panic!("missing idea link {name}"));
    let row_start = html[..start].rfind("<tr").unwrap_or_else(|| panic!("missing row for {name}"));
    let row_end =
        html[start..].find("</tr>").unwrap_or_else(|| panic!("missing row end for {name}"))
            + start
            + "</tr>".len();
    html[row_start..row_end].to_string()
}

// rq:["../../../reqlan rq/core_analysis/rust_port.rq".export_rust]
#[test]
fn html_export_writes_ts_page_template_set_and_embeds_assets() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let (alpha, beta) = persist_pair(&mut store);
    let output_dir = temp_out("parity");
    let request = html_request(&output_dir, "workspace-report");
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    assert_eq!(snapshot.counts.ideas, 2);
    assert_eq!(snapshot.by_status.get("todo"), Some(&1));
    assert_eq!(snapshot.by_status.get("done"), Some(&1));
    assert_eq!(snapshot.by_tag.get("export"), Some(&2));
    assert!(snapshot.counts.clusters > 0);
    assert_eq!(snapshot.code_files.len(), 1);
    assert_eq!(snapshot.code_files[0].file_uri, "reqs/src/app.ts");
    assert!(snapshot.page_options.include_code_file_pages);
    assert!(snapshot.page_options.include_attribute_pages);

    let result = write_html_export(&snapshot, &request).unwrap();
    let index_html = read(&result.index_file_path);
    let ideas_index_html = read(result.ideas_index_file_path.as_ref().unwrap());
    let files_index_html = read(result.files_index_file_path.as_ref().unwrap());
    let code_files_index_html = read(result.code_files_index_file_path.as_ref().unwrap());
    let clusters_index_html = read(result.clusters_index_file_path.as_ref().unwrap());
    let attributes_index_html = read(result.attributes_index_file_path.as_ref().unwrap());
    let requirements_html = read(result.requirements_file_path.as_ref().unwrap());
    let graph_html = read(result.graph_file_path.as_ref().unwrap());
    let export_json = read(&result.data_file_path);
    let alpha_idea_html = read(&result.output_dir.join(&snapshot.ideas_by_id[&alpha.id].page.path));
    let alpha_print_html = read(
        &result
            .output_dir
            .join(snapshot.ideas_by_id[&alpha.id].page.printable_path.as_ref().unwrap()),
    );
    let print_home_html = read(&result.output_dir.join(&snapshot.manifest.print_home.path));
    let code_file_html = read(&result.output_dir.join(&snapshot.code_files[0].page.path));
    let status_attribute = snapshot.attributes_by_key.get("status").expect("status attribute");
    let status_attribute_html = read(&result.output_dir.join(&status_attribute.page.path));
    let first_cluster = &snapshot.clusters[0];
    let cluster_print_html =
        read(&result.output_dir.join(first_cluster.page.printable_path.as_ref().unwrap()));
    let styles_css = read(&result.output_dir.join("assets/styles.css"));
    let app_js = read(&result.output_dir.join("assets/app.js"));
    let search_index_js = read(&result.output_dir.join("assets/search-index.js"));

    let alpha_anchor_id = format!(
        "idea-{}",
        alpha
            .id
            .to_ascii_lowercase()
            .chars()
            .map(|ch| if ch.is_ascii_alphanumeric() { ch } else { '-' })
            .collect::<String>()
            .trim_matches('-')
    );
    let beta_anchor_id = format!(
        "idea-{}",
        beta.id
            .to_ascii_lowercase()
            .chars()
            .map(|ch| if ch.is_ascii_alphanumeric() { ch } else { '-' })
            .collect::<String>()
            .trim_matches('-')
    );

    assert!(index_html.contains("workspace-report"));
    assert!(index_html.contains("Highlighted Clusters"));
    assert!(index_html.contains("assets/search-index.js"));
    assert!(!index_html.contains(r#"type="module""#));
    assert!(index_html.contains("Code files"));
    assert!(index_html.contains("Status Rollup"));
    assert!(index_html.contains(r#"class="rollup-link""#));
    let todo_status_cluster = snapshot
        .clusters
        .iter()
        .find(|cluster| cluster.kind == "status" && cluster.id == "status:todo")
        .expect("todo status cluster");
    let export_tag_cluster = snapshot
        .clusters
        .iter()
        .find(|cluster| cluster.kind == "tag" && cluster.id == "tag:export")
        .expect("export tag cluster");
    assert!(index_html.contains(&todo_status_cluster.page.path));
    assert!(index_html.contains(&export_tag_cluster.page.path));
    assert!(index_html.contains(&snapshot.clusters[0].page.path));
    assert!(ideas_index_html.contains("Filter ideas"));
    assert!(ideas_index_html.contains(r#"data-filter-key="in""#));
    assert!(ideas_index_html.contains(r#"data-filter-key="out""#));
    assert!(!ideas_index_html.contains("Refs in/out"));
    assert!(ideas_index_html.contains(r#"data-filter-key="status""#));
    assert!(ideas_index_html.contains(r#"data-filter-key="tags""#));
    assert!(ideas_index_html.contains(&todo_status_cluster.page.path));
    assert!(ideas_index_html.contains(&export_tag_cluster.page.path));
    assert!(app_js.contains("dataset.filterKey"));
    assert!(app_js.contains("URLSearchParams"));
    assert!(styles_css.contains(".rollup-link"));
    assert!(files_index_html.contains("List view by source file"));
    assert!(code_files_index_html.contains("Code reference index"));
    assert!(code_files_index_html.contains("app.ts"));
    assert!(clusters_index_html.contains("Deterministic and computed groupings"));
    assert!(attributes_index_html.contains("Filter attributes"));
    assert!(attributes_index_html.contains("status"));
    assert!(attributes_index_html.contains("tags"));
    assert!(attributes_index_html.contains("attributes/status.html"));
    assert!(snapshot.attributes.iter().any(|attribute| attribute.key == "status"));
    assert_eq!(status_attribute.page.path, "attributes/status.html");
    assert!(status_attribute_html.contains("Attribute detail"));
    assert!(status_attribute_html.contains("Value distribution"));
    assert!(status_attribute_html.contains("distribution-fill"));
    assert!(status_attribute_html.contains("Ideas with this attribute"));
    assert!(status_attribute_html.contains("todo"));
    assert!(status_attribute_html.contains("done"));
    assert!(status_attribute_html.contains("50%"));
    assert!(status_attribute_html.contains("alpha"));
    assert!(status_attribute_html.contains("beta"));
    assert!(styles_css.contains(".distribution-fill"));
    assert!(requirements_html.contains("alpha links to [beta]"));
    assert!(graph_html.contains("graph-data"));
    assert!(graph_html.contains("data-graph-fit"));
    assert!(alpha_idea_html.contains("Outbound references"));
    assert!(alpha_idea_html.contains(r#"class="idea-ref idea-ref--idea""#));
    assert!(alpha_idea_html.contains(r#"data-tip-name="beta""#));
    assert!(alpha_idea_html.contains(r#"data-tip-body="beta summary""#));
    assert!(alpha_idea_html.contains(r#"data-tip-file="reqs/b.rq""#));
    assert!(alpha_idea_html.contains("Printable page"));
    assert!(alpha_idea_html.contains("../assets/search-index.js"));
    assert!(alpha_idea_html.contains("Browse all attributes"));
    assert!(alpha_idea_html.contains("../attributes/status.html"));
    assert!(
        alpha_idea_html.contains(r#""pageUrl": "./ideas/"#)
            || alpha_idea_html.contains(r#""pageUrl": "./ideas/"#)
    );
    assert!(alpha_idea_html.contains(r#""isSubject": true"#));
    assert!(alpha_idea_html.contains(r#""attributeKeys""#));
    assert!(alpha_idea_html.contains("code-files/"));
    assert!(code_file_html.contains("Code reference detail"));
    assert!(code_file_html.contains("alpha"));
    assert!(app_js.contains("wireTables"));
    assert!(app_js.contains("column-filter"));
    assert!(app_js.contains("ReqlanGraphPhysics"));
    assert!(app_js.contains("EXPORT_PHYSICS_SETTINGS"));
    assert!(app_js.contains("batchSettleAsync"));
    assert!(app_js.contains("scheduleBackground"));
    assert!(graph_html.contains("data-graph-toggle-physics"));
    assert!(graph_html.contains("data-graph-toggle-labels"));
    assert!(graph_html.contains("Labels: auto"));
    assert!(graph_html.contains(r#"data-label-mode="auto""#));
    assert!(graph_html.contains("data-graph-status-scd"));
    assert!(graph_html.contains("data-graph-tag-scd"));
    assert!(graph_html.contains("__not_present__"));
    assert!(graph_html.contains("__empty__"));
    assert!(graph_html.contains("Initialising graph"));
    assert!(graph_html.contains("is-booting"));
    assert!(alpha_idea_html.contains("data-graph-toggle-labels"));
    assert!(alpha_print_html.contains("Printable idea sheet"));
    assert!(alpha_print_html.contains(r#"class="print-attrs""#));
    assert!(alpha_print_html.contains("<dt>status</dt>"));
    assert!(alpha_print_html.contains(r#"onclick="window.print()""#));
    assert!(print_home_html.contains(&format!(r#"id="{alpha_anchor_id}""#)));
    assert!(print_home_html.contains(&format!(r#"id="{beta_anchor_id}""#)));
    assert!(print_home_html.contains(&format!(r##"href="#{alpha_anchor_id}""##)));
    assert!(print_home_html.contains(&format!(r##"href="#{beta_anchor_id}""##)));
    assert!(print_home_html.contains(r#"class="print-button hide-on-print""#));
    assert!(cluster_print_html.contains("Printable cluster sheet"));
    assert!(styles_css.contains("scroll-padding-top"));
    assert!(styles_css.contains(".print-button"));
    assert!(export_json.contains(r#""scope": "workspace""#));
    assert!(export_json.contains(r#""clustersById""#));
    assert!(export_json.contains(r#""pageOptions""#));
    assert!(export_json.contains(r#""codeFiles""#));
    assert!(index_html.contains(r#"data-runtime-mode="interactive""#));
    assert!(index_html.contains(r#"class="scroll-window""#));
    assert!(search_index_js.contains("__REQLAN_SEARCH_INDEX__"));
    assert!(search_index_js.contains("alpha"));
    assert!(search_index_js.contains("code-file"));
    assert!(search_index_js.contains("attributes/status.html"));
    std::fs::remove_dir_all(&output_dir).ok();
}

// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_file_explorer]
#[test]
fn html_export_home_renders_file_explorer() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let (alpha, _) = persist_pair(&mut store);
    let output_dir = temp_out("explorer");
    let request = html_request(&output_dir, "explorer-report");
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    let result = write_html_export(&snapshot, &request).unwrap();
    let index_html = read(&result.index_file_path);
    assert!(index_html.contains("File explorer"));
    assert!(index_html.contains(r#"data-explorer-tree"#));
    assert!(index_html.contains(r#"data-explorer-preview"#));
    assert!(index_html.contains(r#"data-explorer-preview-toggle"#));
    assert!(index_html.contains(r#"data-explorer-filter"#));
    assert!(index_html.contains("explorer-actions"));
    assert!(index_html.contains(r#"data-explorer-resize"#));
    assert!(index_html.contains(r#"class="file-explorer-body is-resizable""#));
    assert!(index_html.contains(r#"<script id="explorer-data""#));
    assert!(index_html.contains(r#"data-explorer-node"#));
    assert!(index_html.contains(r#"data-explorer-key="reqs""#));
    assert!(index_html.contains(r#"data-explorer-leaf"#));
    // Icons distinguish folders, rq-holding folders, rq docs, ideas, and code files.
    assert!(index_html.contains(r#"data-explorer-icon="folder""#));
    assert!(index_html.contains(r#"data-explorer-icon="folder-rq""#));
    assert!(index_html.contains(r#"data-explorer-icon="rq""#));
    assert!(index_html.contains(r#"data-explorer-icon="idea""#));
    assert!(index_html.contains(r#"data-explorer-icon="code""#));
    assert!(index_html.contains("explorer-icon explorer-icon-folder-rq"));
    assert!(index_html.contains(r#"data-explorer-idea="#));
    // The address bar renders a breadcrumb shell with the workspace-root fallback crumb.
    assert!(index_html.contains(r#"data-explorer-addressbar"#));
    assert!(index_html.contains("explorer-crumb"));
    assert!(index_html.contains("reqlan"));
    // Tree rows are selectable, not links: no anchors in the tree, select identities on rows.
    assert!(!index_html.contains(r#"<a class="explorer-label""#));
    assert!(index_html.contains(r#"data-explorer-select="folder:reqs""#));
    assert!(index_html.contains(r#"data-explorer-select="code:"#));
    assert!(index_html.contains(&format!(r#"data-explorer-select="idea:{}""#, alpha.id)));
    // The preview payload covers every item kind and carries the page hrefs for the
    // "Open page" link inside the preview pane.
    assert!(index_html.contains(r#"data-explorer-open"#));
    assert!(index_html.contains(r#""kind": "folder""#));
    assert!(index_html.contains(r#""kind": "file""#));
    assert!(index_html.contains(r#""kind": "code""#));
    assert!(index_html.contains(r#""kind": "idea""#));
    assert!(index_html.contains("codeFiles"));
    assert!(index_html.contains(&snapshot.ideas_by_id[&alpha.id].page.path));
    assert!(index_html.contains("a.rq"));
    assert!(index_html.contains("app.ts"));
    assert!(index_html.contains(r#""summary": "alpha links to"#));
    let app_js = read(&result.output_dir.join("assets/app.js"));
    let styles_css = read(&result.output_dir.join("assets/styles.css"));
    assert!(app_js.contains("wireFileExplorer"));
    assert!(app_js.contains("setPreviewWidth"));
    assert!(styles_css.contains(".file-explorer-body"));
    assert!(styles_css.contains(".explorer-resize-handle"));
    assert!(styles_css.contains(".explorer-disclosure"));
    assert!(styles_css.contains(".explorer-icon"));
    assert!(styles_css.contains(".explorer-icon-folder-rq"));
    // Fixed indent step, per-level guide lines, and full-width rows survive asset concatenation.
    assert!(styles_css.contains("--explorer-depth"));
    assert!(styles_css.contains(".file-explorer-tree ul ul"));
    assert!(styles_css.contains(".explorer-addressbar"));

    // Document runtime keeps the static tree but omits preview chrome and data.
    let mut document_request = html_request(&output_dir, "explorer-doc");
    document_request.runtime_mode = "document".into();
    let document_snapshot = build_export_snapshot(&store, &document_request).unwrap();
    let document_result = write_html_export(&document_snapshot, &document_request).unwrap();
    let document_html = read(&document_result.index_file_path);
    assert!(document_html.contains(r#"data-explorer-tree"#));
    assert!(document_html.contains(r#"data-explorer-addressbar"#));
    assert!(!document_html.contains(r#"data-explorer-preview"#));
    assert!(!document_html.contains(r#"data-explorer-preview-toggle"#));
    assert!(!document_html.contains(r#"data-explorer-filter"#));
    assert!(!document_html.contains(r#"data-explorer-resize"#));
    assert!(!document_html.contains("explorer-data"));
    std::fs::remove_dir_all(&output_dir).ok();
}

// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_ideas_ref_columns]
#[test]
fn ideas_index_splits_inbound_and_outbound_counts() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let (alpha, beta) = persist_pair(&mut store);
    let output_dir = temp_out("idea-ref-columns");
    let request = html_request(&output_dir, "idea-ref-columns");
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    let result = write_html_export(&snapshot, &request).unwrap();
    let ideas_index_html = read(result.ideas_index_file_path.as_ref().unwrap());
    let styles_css = read(&result.output_dir.join("assets/styles.css"));

    assert!(ideas_index_html.contains(r#"data-filter-key="in">In</th>"#));
    assert!(ideas_index_html.contains(r#"data-filter-key="out">Out</th>"#));
    assert!(!ideas_index_html.contains("Refs in/out"));
    assert!(!ideas_index_html.contains("0/2"));
    assert!(!ideas_index_html.contains("1/0"));

    let alpha_row = idea_table_row(&ideas_index_html, &alpha.name);
    let beta_row = idea_table_row(&ideas_index_html, &beta.name);
    assert!(alpha_row.contains(r#"<td class="count">0</td><td class="count">2</td>"#));
    assert!(beta_row.contains(r#"<td class="count">1</td><td class="count">0</td>"#));
    assert!(styles_css.contains("td.count"));
    std::fs::remove_dir_all(&output_dir).ok();
}

// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_overview_links]
#[test]
fn overview_status_and_tag_rollups_link_with_filters() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let alpha =
        idea("reqs/a.rq", "alpha", "alpha summary", r#"{"status":"todo","tags":["export"]}"#);
    store.upsert_document("reqs/a.rq", "hash-a", &[alpha], &[], None).unwrap();
    let output_dir = temp_out("overview");
    let request = ExportRequest {
        format: ExportFormat::Html,
        output_dir: output_dir.clone(),
        export_name: "overview-links".into(),
        workspace_root: std::path::PathBuf::from("/workspace/reqlan"),
        include_cluster_pages: false,
        include_code_file_pages: false,
        include_print_pages: false,
        include_graph_page: false,
        cluster_strategy: "deterministic".into(),
        ..ExportRequest::default()
    };
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    let result = write_html_export(&snapshot, &request).unwrap();
    let index_html = read(&result.index_file_path);
    let ideas_index_html = read(result.ideas_index_file_path.as_ref().unwrap());
    assert!(index_html.contains("ideas.html?status=todo"));
    assert!(index_html.contains("ideas.html?tags=export"));
    assert!(ideas_index_html.contains(r#"data-filter-key="status""#));
    std::fs::remove_dir_all(&output_dir).ok();
}

// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_url_base]
#[test]
fn url_base_and_header_link_produce_root_relative_hrefs() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let alpha = idea("reqs/a.rq", "alpha", "alpha summary", "{}");
    store.upsert_document("reqs/a.rq", "hash-a", &[alpha], &[], None).unwrap();
    let output_dir = temp_out("urlbase");
    let request = ExportRequest {
        format: ExportFormat::Html,
        output_dir: output_dir.clone(),
        export_name: "mounted-report".into(),
        workspace_root: std::path::PathBuf::from("/workspace/reqlan"),
        include_requirements_page: true,
        include_graph_page: true,
        url_base: Some("/reqlan/spec".into()),
        header_link: Some(ExportHeaderLink { href: "/reqlan/".into(), label: "reqlan".into() }),
        ..ExportRequest::default()
    };
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    let result = write_html_export(&snapshot, &request).unwrap();
    let index_html = read(&result.index_file_path);
    let idea_html = read(&result.output_dir.join(&snapshot.ideas[0].page.path));
    assert_eq!(snapshot.url_base.as_deref(), Some("/reqlan/spec"));
    assert!(index_html.contains(r#"class="brand-link" href="/reqlan/""#));
    assert!(index_html.contains("href=\"/reqlan/spec/assets/styles.css\""));
    assert!(index_html.contains("src=\"/reqlan/spec/assets/app.js\""));
    assert!(index_html.contains("src=\"/reqlan/spec/assets/search-index.js\""));
    assert!(index_html.contains(r#"data-search-index="/reqlan/spec/data/search.json""#));
    assert!(index_html.contains("href=\"/reqlan/spec/ideas.html\""));
    assert!(idea_html.contains("href=\"/reqlan/spec/assets/styles.css\""));
    assert!(idea_html.contains("href=\"/reqlan/spec/ideas.html\""));
    assert!(read(&result.output_dir.join("assets/styles.css")).contains(".brand-link"));
    std::fs::remove_dir_all(&output_dir).ok();
}

// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_graph_page]
#[test]
fn workspace_graph_includes_every_idea_when_max_graph_nodes_is_below_count() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let file_uri = "reqs/many.rq";
    let idea_count = 20usize;
    let mut records: Vec<IdeaRecord> = (0..idea_count)
        .map(|index| IdeaRecord {
            id: idea_id(file_uri, &format!("idea_{index}")),
            name: format!("idea_{index}"),
            kind: IdeaKind::Block,
            file_uri: file_uri.into(),
            line_start: (index * 3) as u32,
            line_end: (index * 3 + 2) as u32,
            summary: format!("summary {index}"),
            attributes_json: "{}".into(),
            content_hash: format!("h{index}"),
            git_created_at: None,
            git_modified_at: None,
            git_change_count: None,
        })
        .collect();
    let ideaset = IdeaRecord {
        id: idea_id(file_uri, "group_set"),
        name: "group_set".into(),
        kind: IdeaKind::Ideaset,
        file_uri: file_uri.into(),
        line_start: (idea_count * 3) as u32,
        line_end: (idea_count * 3 + 4) as u32,
        summary: "contains members".into(),
        attributes_json: "{}".into(),
        content_hash: "ideaset".into(),
        git_created_at: None,
        git_modified_at: None,
        git_change_count: None,
    };
    let member_id = records[0].id.clone();
    records.push(ideaset.clone());
    store
        .upsert_document(
            file_uri,
            "hash-many",
            &records,
            &[EdgeRecord {
                id: "member-0".into(),
                source_id: ideaset.id.clone(),
                target_id: Some(member_id),
                target_file: None,
                kind: EdgeKind::IdeasetMember,
                label: None,
                source_line: None,
                snippet: None,
                is_resolved: Some(true),
                source_offset_start: None,
                source_offset_end: None,
            }],
            None,
        )
        .unwrap();
    let output_dir = temp_out("graphcap");
    let mut request = html_request(&output_dir, "large-graph-report");
    request.max_graph_nodes = Some(5);
    request.include_idea_pages = false;
    request.include_file_pages = false;
    request.include_code_file_pages = false;
    request.include_cluster_pages = false;
    request.include_attribute_pages = false;
    request.include_print_pages = false;
    request.cluster_strategy = "deterministic".into();
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    let result = write_html_export(&snapshot, &request).unwrap();
    let graph_html = read(result.graph_file_path.as_ref().unwrap());
    let idea_nodes: Vec<_> = snapshot
        .graphs
        .workspace
        .nodes
        .iter()
        .filter(|node| node.is_external != Some(true))
        .collect();
    let ideaset_nodes: Vec<_> = idea_nodes.iter().filter(|node| node.kind == "ideaset").collect();
    assert_eq!(snapshot.counts.ideas, idea_count + 1);
    assert_eq!(idea_nodes.len(), idea_count + 1);
    assert_eq!(ideaset_nodes.len(), 1);
    assert_eq!(ideaset_nodes[0].name, "group_set");
    assert!(!snapshot.graphs.workspace.truncated);
    assert!(graph_html.contains("data-graph-toggle-ideasets"));
    assert!(graph_html.contains("Hide ideasets"));
    assert!(graph_html.contains("data-graph-file-treatment"));
    std::fs::remove_dir_all(&output_dir).ok();
}

// rq:["../../../reqlan rq/extension/workspace-summary/ideas_summary/graphical_graph.rq".wildcard_refs_toggle]
// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_graph_page]
// rq:["../../../reqlan rq/indexer/indexer.rq".wildcard_reference_edges]
#[test]
fn html_export_workspace_graph_includes_wildcard_refs_chip_and_edges() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let host = idea("reqs/host.rq", "host", "host cites a wildcard set.", r#"{"status":"done"}"#);
    let widget = idea("reqs/mods/alpha.rq", "widget_a", "matched pane", r#"{"status":"done"}"#);
    let friend = idea("reqs/host.rq", "exact_friend", "exact neighbour", r#"{"status":"done"}"#);
    let edges = vec![
        EdgeRecord {
            id: "edge-exact".into(),
            source_id: host.id.clone(),
            target_id: Some(friend.id.clone()),
            target_file: None,
            kind: EdgeKind::References,
            label: Some("exact_friend".into()),
            source_line: None,
            snippet: Some("[exact_friend]".into()),
            is_resolved: Some(true),
            source_offset_start: None,
            source_offset_end: None,
        },
        EdgeRecord {
            id: "edge-wild".into(),
            source_id: host.id.clone(),
            target_id: Some(widget.id.clone()),
            target_file: None,
            kind: EdgeKind::WildcardReference,
            label: Some("widget_a".into()),
            source_line: None,
            snippet: Some("[./mods/*.rq.widget_*]".into()),
            is_resolved: Some(true),
            source_offset_start: None,
            source_offset_end: None,
        },
    ];
    store
        .upsert_document("reqs/host.rq", "hash-host", &[host.clone(), friend], &edges, None)
        .unwrap();
    store
        .upsert_document(
            "reqs/mods/alpha.rq",
            "hash-widget",
            std::slice::from_ref(&widget),
            &[],
            None,
        )
        .unwrap();

    let output_dir = temp_out("wildcard-graph");
    let snapshot =
        build_export_snapshot(&store, &html_request(&output_dir, "wildcard-report")).unwrap();
    let result =
        write_html_export(&snapshot, &html_request(&output_dir, "wildcard-report")).unwrap();
    let graph_html = read(result.graph_file_path.as_ref().unwrap());
    let app_js = read(&result.output_dir.join("assets/app.js"));

    assert!(snapshot.graphs.workspace.edges.iter().any(|edge| edge.kind == "wildcard_reference"));
    assert!(snapshot.graphs.workspace.edges.iter().any(|edge| edge.kind == "references"));
    assert!(graph_html.contains("data-graph-toggle-wildcard"));
    assert!(graph_html.contains("Wildcard refs"));
    assert!(app_js.contains("includeWildcardRefs"));
    assert!(app_js.contains("wildcard_reference"));
    std::fs::remove_dir_all(&output_dir).ok();
}

// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_print_body_whitespace]
#[test]
fn print_pages_keep_relative_body_indent() {
    let mut store = IndexStore::open_in_memory().unwrap();
    // The index summary still collapses body whitespace. Feed the stored body directly.
    let body = "First body line\n    four extra spaces stay";
    let record = idea("reqs/indent.rq", "indent_body", body, "{}");
    store
        .upsert_document("reqs/indent.rq", "hash-indent", std::slice::from_ref(&record), &[], None)
        .unwrap();
    let output_dir = temp_out("body-indent");
    let request = html_request(&output_dir, "body-indent");
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    let result = write_html_export(&snapshot, &request).unwrap();
    let print_home_html = read(&result.output_dir.join(&snapshot.manifest.print_home.path));
    let print_idea_html = read(
        &result
            .output_dir
            .join(snapshot.ideas_by_id[&record.id].page.printable_path.as_ref().unwrap()),
    );
    let idea_html = read(&result.output_dir.join(&snapshot.ideas_by_id[&record.id].page.path));
    let styles_css = read(&result.output_dir.join("assets/styles.css"));
    let preserved = "First body line<br>    four extra spaces stay";
    assert!(
        print_home_html.contains(r#"class="print-idea-body""#),
        "printable report must mark the body"
    );
    assert!(
        print_home_html.contains(preserved),
        "printable report dropped relative indent: {print_home_html}"
    );
    assert!(
        print_idea_html.contains(r#"class="print-idea-body""#),
        "printable idea sheet must mark the body"
    );
    assert!(
        print_idea_html.contains(preserved),
        "printable idea sheet dropped relative indent: {print_idea_html}"
    );
    assert!(
        styles_css.contains(".print-idea-body {\n    white-space: pre-wrap;"),
        "print body CSS must keep spaces and wrap"
    );
    assert!(!idea_html.contains("print-idea-body"), "interactive pages stay on idea-summary");
    assert!(idea_html.contains(r#"class="idea-summary""#));
    std::fs::remove_dir_all(&output_dir).ok();
}

// rq:["../../../reqlan rq/language/syntax.rq".attribute_namespacing]
// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_internal_links]
#[test]
fn attribute_link_opens_the_attribute_on_the_idea_page() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let file = "reqs/attr.rq";
    let host = idea(
        file,
        "host",
        "see [attribute_namespacing.example] and [attribute_namespacing.missing] and [example_ideaset.subidea1]",
        "{}",
    );
    let owner = idea(file, "attribute_namespacing", "owner", r#"{"example":"my subidea"}"#);
    let decoy = idea(file, "example", "decoy", "{}");
    let missing = idea(file, "missing", "decoy missing", "{}");
    let mut ideaset = idea(file, "example_ideaset", "", "{}");
    ideaset.kind = IdeaKind::Ideaset;
    let member = idea(file, "subidea1", "member", "{}");
    store
        .upsert_document(
            file,
            "hash-attr",
            &[host.clone(), owner.clone(), decoy, missing, ideaset, member.clone()],
            &[],
            None,
        )
        .unwrap();

    let output_dir = temp_out("attribute-link");
    let request = html_request(&output_dir, "attribute-report");
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    let result = write_html_export(&snapshot, &request).unwrap();
    let host_html = read(&result.output_dir.join(&snapshot.ideas_by_id[&host.id].page.path));
    let owner_html = read(&result.output_dir.join(&snapshot.ideas_by_id[&owner.id].page.path));
    let member_page = snapshot.ideas_by_id[&member.id].page.path.clone();
    let summary = host_html
        .split(r#"<p class="idea-summary">"#)
        .nth(1)
        .and_then(|rest| rest.split("</p>").next())
        .expect("idea summary");

    assert!(owner_html.contains(r#"id="attr-example""#), "{owner_html}");
    assert!(summary.contains("#attr-example"), "{summary}");
    assert!(summary.contains("Unresolved attribute missing on attribute_namespacing"), "{summary}");
    assert!(!summary.contains("missing.html"), "{summary}");
    assert!(summary.contains(&member_page) || summary.contains("subidea1"), "{summary}");
    let member_file = member_page.rsplit('/').next().unwrap_or(&member_page);
    assert!(summary.contains(member_file), "{summary}");
    std::fs::remove_dir_all(&output_dir).ok();
}

// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_idea_tooltips]
#[test]
fn idea_links_show_content_tooltips() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let file_a = "reqs/a.rq";
    let file_b = "reqs/b.rq";
    let alpha = idea(
        file_a,
        "alpha",
        "alpha links to [beta], [beta.status], and [missing].",
        r#"{"status":"todo"}"#,
    );
    let beta =
        idea(file_b, "beta", "First line of beta.\nSecond line stays.", r#"{"status":"done"}"#);
    let edges = vec![
        EdgeRecord {
            id: "edge-1".into(),
            source_id: alpha.id.clone(),
            target_id: Some(beta.id.clone()),
            target_file: None,
            kind: EdgeKind::References,
            label: Some("beta".into()),
            source_line: None,
            snippet: Some("[beta]".into()),
            is_resolved: Some(true),
            source_offset_start: None,
            source_offset_end: None,
        },
        EdgeRecord {
            id: "edge-file".into(),
            source_id: alpha.id.clone(),
            target_id: None,
            target_file: Some("src/app.ts".into()),
            kind: EdgeKind::FileReference,
            label: Some("app.ts".into()),
            source_line: None,
            snippet: None,
            is_resolved: Some(true),
            source_offset_start: None,
            source_offset_end: None,
        },
    ];
    store.upsert_document(file_a, "hash-a", std::slice::from_ref(&alpha), &edges, None).unwrap();
    store.upsert_document(file_b, "hash-b", std::slice::from_ref(&beta), &[], None).unwrap();

    let output_dir = temp_out("idea-tips");
    let request = html_request(&output_dir, "idea-tips");
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    let result = write_html_export(&snapshot, &request).unwrap();
    let alpha_html = read(&result.output_dir.join(&snapshot.ideas_by_id[&alpha.id].page.path));
    let summary = alpha_html
        .split(r#"<p class="idea-summary">"#)
        .nth(1)
        .and_then(|rest| rest.split("</p>").next())
        .expect("idea summary");
    let body = r#"data-tip-body="First line of beta.&#10;Second line stays.""#;
    assert_eq!(summary.matches(body).count(), 2, "{summary}");
    assert!(summary.contains(r#"data-tip-name="beta""#), "{summary}");
    assert!(summary.contains(r#"data-tip-file="reqs/b.rq""#), "{summary}");
    assert!(summary.contains(r#"data-tip-status="done""#), "{summary}");
    assert!(
        summary.contains(
            r#"<span class="idea-ref idea-ref--unresolved" title="missing">missing</span>"#
        ),
        "{summary}"
    );
    assert!(!summary.contains("data-tip-name=\"missing\""), "{summary}");

    let file_at = alpha_html.find(r#"class="idea-ref idea-ref--file""#).expect("file chip");
    let file_chip = &alpha_html[file_at..file_at + 220];
    assert!(!file_chip.contains("data-tip-name"), "{file_chip}");

    let ideas_html = read(result.ideas_index_file_path.as_ref().unwrap());
    let beta_row = idea_table_row(&ideas_html, "beta");
    assert!(beta_row.contains(body), "{beta_row}");
    assert!(beta_row.contains(r#"data-tip-status="done""#), "{beta_row}");

    let styles = read(&result.output_dir.join("assets/styles.css"));
    let app_js = read(&result.output_dir.join("assets/app.js"));
    assert!(styles.contains(".idea-tooltip"));
    assert!(styles.contains(".idea-tooltip-body"));
    assert!(app_js.contains("function wireIdeaTooltips"));
    assert!(app_js.contains("data-tip-body"));
    std::fs::remove_dir_all(&output_dir).ok();
}

// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_layout_cards]
// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_heading_tooltips]
// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_table_columns]
#[test]
fn interactive_layout_cards_are_reorderable_collapsible_with_heading_tips() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let (alpha, _beta) = persist_pair(&mut store);
    let output_dir = temp_out("layout-cards");
    let request = html_request(&output_dir, "layout-cards");
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    let result = write_html_export(&snapshot, &request).unwrap();

    let home = read(&result.output_dir.join(&snapshot.manifest.home.path));
    assert!(home.contains(r#"data-layout-group="home-rollups""#), "{home}");
    assert!(home.contains(r#"data-layout-id="status-rollup""#), "{home}");
    assert!(home.contains(r#"data-layout-span="6""#), "{home}");
    assert!(home.contains(r#"--layout-span: 6"#), "{home}");
    assert!(home.contains(r#"data-heading-tip="Counts of ideas by status.""#), "{home}");
    assert!(home.contains(r#"class="layout-card-head""#), "{home}");
    assert!(home.contains(r#"draggable="true" data-layout-drag"#), "{home}");
    assert!(home.contains(r#"data-layout-toggle"#), "{home}");
    assert!(home.contains(r#"data-layout-resize"#), "{home}");
    assert!(home.contains(r#"data-layout-group="home-clusters""#), "{home}");
    assert!(home.contains(r#"class="entity-card layout-card""#), "{home}");

    let rollups_start = home.find(r#"data-layout-group="home-rollups""#).expect("home-rollups");
    let clusters_start = home.find(r#"data-layout-group="home-clusters""#).expect("home-clusters");
    let rollups = &home[rollups_start..clusters_start];
    assert!(rollups.contains("data-layout-resize"), "{rollups}");
    assert_entity_tiles_lack_width_resize(&home);
    assert!(home.contains("Double-click to fill or restore row"), "{home}");

    let idea_html = read(&result.output_dir.join(&snapshot.ideas_by_id[&alpha.id].page.path));
    assert!(idea_html.contains(r#"data-layout-group="idea-main""#), "{idea_html}");
    assert!(idea_html.contains(r#"data-layout-id="idea-summary""#), "{idea_html}");
    assert!(idea_html.contains(r#"data-layout-span="6""#), "{idea_html}");
    assert!(idea_html.contains(r#"data-layout-span="12""#), "{idea_html}");
    assert!(
        idea_html.contains(r#"data-heading-tip="Idea body and quick jumps to references.""#),
        "{idea_html}"
    );
    assert!(idea_html.contains(r#"data-layout-group="idea-nav-cards""#), "{idea_html}");
    assert!(idea_html.contains("data-heading-tip="), "{idea_html}");
    assert_entity_tiles_lack_width_resize(&idea_html);
    assert!(
        idea_html.contains("data-layout-resize"),
        "top-level idea panels stay width-resizable: {idea_html}"
    );

    let print_dir = temp_out("layout-cards-print");
    let print_request = ExportRequest {
        runtime_mode: "print".into(),
        ..html_request(&print_dir, "layout-cards-print")
    };
    let print_snapshot = build_export_snapshot(&store, &print_request).unwrap();
    let print_result = write_html_export(&print_snapshot, &print_request).unwrap();
    let print_home = read(&print_result.output_dir.join(&print_snapshot.manifest.home.path));
    assert!(!print_home.contains("data-layout-drag"), "{print_home}");
    assert!(print_home.contains("print-card"), "{print_home}");

    let app_js = read(&result.output_dir.join("assets/app.js"));
    let styles = read(&result.output_dir.join("assets/styles.css"));
    assert!(app_js.contains("function wireLayoutCards"));
    assert!(app_js.contains("data-heading-tip"));
    assert!(app_js.contains("reqlan-export:layout:"));
    assert!(app_js.contains("persistSpan"));
    assert!(app_js.contains("spanBeforeFill"));
    assert!(app_js.contains("toggleFillRow"));
    assert!(app_js.contains("RESIZE_MOVE_THRESHOLD_PX"));
    assert!(app_js.contains("isWidthResizable"));
    assert!(app_js.contains("isEntityTile"));
    assert!(app_js.contains("dblclick"));
    assert!(app_js.contains("function mountTableColumnControls"));
    assert!(app_js.contains("reqlan-export:table-cols:"));
    assert!(app_js.contains("setUiDragLock"));
    assert!(app_js.contains("col-visibility-toggle"));
    assert!(app_js.contains("table-columns-toggle"));
    assert!(styles.contains(".layout-card-head"));
    assert!(styles.contains(".layout-card-resize"));
    assert!(styles.contains(".layout-card.is-collapsed"));
    assert!(styles.contains("grid-template-columns: repeat(12"));
    assert!(styles.contains(".entity-list[data-layout-group]"));
    assert!(styles.contains(".entity-card > .layout-card-resize"));
    assert!(styles.contains(".col-visibility-toggle"));
    assert!(styles.contains(".col-resize-handle"));
    assert!(styles.contains("html.is-ui-dragging"));
    assert!(styles.contains(".layout-card:hover > .layout-card-head > .layout-card-toggle"));

    std::fs::remove_dir_all(&output_dir).ok();
    std::fs::remove_dir_all(&print_dir).ok();
}

// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_katz_column]
#[test]
fn idea_tables_show_a_katz_column() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let (alpha, beta) = persist_pair(&mut store);
    let output_dir = temp_out("katz");
    let request = html_request(&output_dir, "katz-report");
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    let beta_score =
        snapshot.ideas.iter().find(|idea| idea.id == beta.id).expect("beta").katz_centrality;
    let alpha_score =
        snapshot.ideas.iter().find(|idea| idea.id == alpha.id).expect("alpha").katz_centrality;
    assert!((beta_score - 1.0).abs() < 1e-6, "cited idea is the top score");
    assert!(alpha_score < beta_score);

    let result = write_html_export(&snapshot, &request).unwrap();
    let ideas_html = read(result.ideas_index_file_path.as_ref().unwrap());
    assert!(ideas_html.contains(r#"data-filter-key="katz""#));
    assert!(ideas_html.contains(">Katz</th>"));
    let beta_row = idea_table_row(&ideas_html, "beta");
    assert!(beta_row.contains("1.000"), "{beta_row}");
    assert!(beta_row.contains("data-sort-value="), "{beta_row}");

    let files_index = read(result.files_index_file_path.as_ref().unwrap());
    assert!(!files_index.contains(">Katz</th>"));
    let clusters_index = read(result.clusters_index_file_path.as_ref().unwrap());
    assert!(!clusters_index.contains(">Katz</th>"));

    let beta_page = read(&result.output_dir.join(&snapshot.ideas_by_id[&beta.id].page.path));
    assert!(beta_page.contains("Katz"));
    assert!(beta_page.contains("1.000"));
    let print_idea = read(
        &result
            .output_dir
            .join(snapshot.ideas_by_id[&beta.id].page.printable_path.as_ref().unwrap()),
    );
    assert!(print_idea.contains("<strong>Katz</strong> 1.000"));

    let file = snapshot.files.iter().find(|file| file.file_uri.ends_with("a.rq")).expect("file a");
    let file_html = read(&result.output_dir.join(&file.page.path));
    assert!(file_html.contains(r#"data-filter-key="katz""#));
    let print_file = read(&result.output_dir.join(&file.print_page.path));
    assert!(print_file.contains(">Katz</th>"));

    let code = &snapshot.code_files[0];
    let code_html = read(&result.output_dir.join(&code.page.path));
    assert!(code_html.contains(r#"data-filter-key="katz""#));
    let print_code = read(&result.output_dir.join(&code.print_page.path));
    assert!(print_code.contains(">Katz</th>"));

    let cluster =
        snapshot.clusters.iter().find(|cluster| cluster.id == "status:todo").expect("todo cluster");
    let cluster_html = read(&result.output_dir.join(&cluster.page.path));
    assert!(cluster_html.contains(r#"data-filter-key="katz""#));
    let print_cluster =
        read(&result.output_dir.join(cluster.page.printable_path.as_ref().unwrap()));
    assert!(print_cluster.contains(">Katz</th>"));

    let status =
        snapshot.attributes.iter().find(|attribute| attribute.key == "status").expect("status");
    let attribute_html = read(&result.output_dir.join(&status.page.path));
    assert!(attribute_html.contains(r#"data-filter-key="katz""#));

    std::fs::remove_dir_all(&output_dir).ok();
}

// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_folder_page]
// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_include_folder_path_hierarchy]
#[test]
fn ideas_index_hierarchy_cards_are_direct_layout_children() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let root_idea = idea("reqs/a.rq", "root_idea", "root", r#"{"status":"todo"}"#);
    store.upsert_document("reqs/a.rq", "hash-a", &[root_idea], &[], None).unwrap();
    let output_dir = temp_out("ideas-hierarchy");
    let request = html_request(&output_dir, "ideas-hierarchy");
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    let result = write_html_export(&snapshot, &request).unwrap();
    let ideas_html = read(&result.ideas_index_file_path.as_ref().unwrap());

    // Both view cards are direct children of the layout group; wrappers would collapse
    // each card into one grid column and defeat the card resize/drag wiring.
    let group_at =
        ideas_html.find(r#"<div data-layout-group="ideas-index">"#).expect("layout group");
    let flat_at = ideas_html
        .find(r#"data-layout-id="ideas-table" data-layout-span="12""#)
        .expect("flat card");
    let tree_at =
        ideas_html.find(r#"data-layout-id="ideas-tree" data-layout-span="12""#).expect("tree card");
    assert!(group_at < flat_at && flat_at < tree_at, "view cards render inside the layout group");
    assert!(ideas_html.contains(r#"data-view="flat""#));
    assert!(ideas_html.contains(r#"data-view="tree" hidden"#));
    assert!(!ideas_html.contains("ideas-hierarchy\" data-view"), "no wrapper div around the cards");
    // Toggle button renders in the flat card toolbar and app.js wires it.
    assert!(ideas_html.contains(r#"data-ideas-hierarchy-toggle"#));
    let app_js = read(&result.output_dir.join("assets/app.js"));
    assert!(app_js.contains("wireIdeasHierarchyToggle"));

    // Disabled folder pages fall back to the single flat card with no toggle.
    let mut disabled_request = html_request(&output_dir, "ideas-hierarchy-disabled");
    disabled_request.include_folder_pages = false;
    let disabled_snapshot = build_export_snapshot(&store, &disabled_request).unwrap();
    let disabled_result = write_html_export(&disabled_snapshot, &disabled_request).unwrap();
    let disabled_html = read(&disabled_result.ideas_index_file_path.as_ref().unwrap());
    assert!(disabled_html.contains(r#"data-layout-id="ideas-table""#));
    assert!(!disabled_html.contains("data-view="));
    assert!(!disabled_html.contains("data-ideas-hierarchy-toggle"));
    std::fs::remove_dir_all(&output_dir).ok();
}

// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_include_folder_path_hierarchy]
#[test]
fn html_export_folder_pages_generated() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let root_idea = idea("reqs/a.rq", "root_idea", "root", r#"{"status":"todo"}"#);
    let child_idea = idea("reqs/sub/b.rq", "child_idea", "child", r#"{"status":"done"}"#);
    store.upsert_document("reqs/a.rq", "hash-a", &[root_idea], &[], None).unwrap();
    store.upsert_document("reqs/sub/b.rq", "hash-b", &[child_idea], &[], None).unwrap();
    let output_dir = temp_out("folder-pages");
    let request = html_request(&output_dir, "folder-test");
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    // Verify folder records exist
    assert!(!snapshot.folders.is_empty(), "folders should be populated");
    assert!(snapshot.folders.iter().any(|f| f.path == "."), "root folder");
    assert!(snapshot.folders.iter().any(|f| f.path == "reqs"), "reqs folder");
    assert!(snapshot.folders.iter().any(|f| f.path == "reqs/sub"), "reqs/sub folder");
    // Verify folder membership attached to ideas
    let reqs_ideas: Vec<_> = snapshot
        .ideas
        .iter()
        .filter(|i| i.folder_ids.contains(&"folder:reqs".to_string()))
        .collect();
    assert!(!reqs_ideas.is_empty(), "reqs idea should have folder membership");
    // Write HTML and verify folder index and detail pages exist
    let result = write_html_export(&snapshot, &request).unwrap();
    let folders_index_path = result.output_dir.join("folders.html");
    assert!(folders_index_path.exists(), "folders.html should exist");
    let reqs_folder = snapshot.folders.iter().find(|f| f.path == "reqs").expect("reqs folder");
    let reqs_folder_path = result.output_dir.join(&reqs_folder.page.path);
    assert!(reqs_folder_path.exists(), "reqs folder detail page should exist");
    let folders_html = read(&folders_index_path);
    assert!(folders_html.contains("Folders index"), "folders index page rendered");
    assert!(folders_html.contains("reqs"), "reqs folder listed");
    assert!(folders_html.contains("reqs/sub"), "reqs/sub folder listed");
    std::fs::remove_dir_all(&output_dir).ok();
}

// rq:["../../../reqlan rq/core_analysis/html_export.rq".html_export_responsive_topbar]
#[test]
fn html_export_responsive_topbar_with_hamburger_menu() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let alpha = idea("reqs/a.rq", "alpha", "alpha summary", r#"{"status":"done"}"#);
    store.upsert_document("reqs/a.rq", "hash-a", &[alpha], &[], None).unwrap();
    let output_dir = temp_out("responsive-topbar");
    let request = ExportRequest {
        format: ExportFormat::Html,
        output_dir: output_dir.clone(),
        export_name: "responsive-topbar".into(),
        workspace_root: std::path::PathBuf::from("/workspace/reqlan"),
        header_link: Some(ExportHeaderLink { href: "/".into(), label: "Back to home".into() }),
        ..ExportRequest::default()
    };
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    let result = write_html_export(&snapshot, &request).unwrap();
    let index_html = read(&result.index_file_path);

    // Hamburger button appears in markup with aria wiring.
    assert!(index_html.contains(r#"class="nav-toggle""#));
    assert!(index_html.contains(r#"aria-label="Toggle navigation""#));
    assert!(index_html.contains(r#"aria-expanded="false""#));
    // Header sits full-width above the padded <main class="layout">.
    let header_at = index_html.find(r#"<header class="topbar">"#).expect("header renders");
    let main_at = index_html.find(r#"<main class="layout">"#).expect("main renders");
    assert!(header_at < main_at, "header renders before the padded layout");
    // Search box lives inside the header, not in the body/content area.
    let header_end = index_html.find("</header>").expect("header closes");
    let search_at = index_html.find(r#"data-global-search"#).expect("search renders");
    assert!(search_at < header_end, "search bar renders inside the header");
    // Hidey bar: inline script wires scroll direction, CSS provides the hide transform.
    assert!(index_html.contains("is-scroll-hidden"));
    assert!(index_html.contains("window.addEventListener('scroll'"));
    // Nav toggle icons are three bars.
    assert_eq!(index_html.matches("nav-toggle-icon").count(), 3);
    // Inline toggle script is present even in print mode.
    assert!(index_html.contains(".nav-toggle"));
    // Styles include the hamburger / media query rules.
    let styles = read(&result.output_dir.join("assets/styles.css"));
    assert!(styles.contains(".nav-toggle"));
    assert!(styles.contains(".topbar.is-scroll-hidden"));
    assert!(styles.contains("@media (max-width: 640px)"));
    assert!(styles.contains(".topbar-left > .nav.nav-open"));
    std::fs::remove_dir_all(&output_dir).ok();
}

#[test]
fn html_export_folder_pages_disabled() {
    let mut store = IndexStore::open_in_memory().unwrap();
    let root_idea = idea("reqs/a.rq", "root_idea", "root", r#"{"status":"todo"}"#);
    store.upsert_document("reqs/a.rq", "hash-a", &[root_idea], &[], None).unwrap();
    let output_dir = temp_out("folder-pages-disabled");
    let mut request = html_request(&output_dir, "folder-disabled");
    request.include_folder_pages = false;
    let snapshot = build_export_snapshot(&store, &request).unwrap();
    assert!(snapshot.folders.is_empty(), "folders should be empty when disabled");
    let result = write_html_export(&snapshot, &request).unwrap();
    let folders_index_path = result.output_dir.join("folders.html");
    assert!(!folders_index_path.exists(), "folders.html should not exist when disabled");
    std::fs::remove_dir_all(&output_dir).ok();
}
