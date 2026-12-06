use crate::click::{self, ClickOptions};
use crate::diff::{self, DiffResult, DiffVerbosity};
use crate::rope::{self, RopeOptions};
use crate::types::{
    from_index_summary, BrokenReferenceDto, ClickResult, CompletionSummary, DeprecationImpact,
    EdgeDto, ExportRequestDto, ExportResultDto, FileReferenceMatch, FileRelatedRequirements,
    GraphSlice, IdeaSummary, InteractionDescriptor, KatzScore, NameAmbiguity, RequirementMatch,
    SearchRequirementsOptions,
};
use reqlan_export::{
    build_export_snapshot, plan_pages, render_planned_page, write_csv_export, write_html_export,
    write_json_export, write_markdown_export, AttributeFilter as ExportAttributeFilter,
    ExportFormat, ExportHeaderLink, ExportRequest, ExportSnapshot,
};
use reqlan_index::ignore::{application_memory_path, ideas_index_path};
use reqlan_index::sync::{
    sync_workspace, to_indexed_uri, SyncFileEvent, SyncOptions, SyncProgress, SyncResult,
};
use reqlan_index::EdgeRecord;
use reqlan_index::{
    check_references, is_deprecated, list_broken_references, parse_attributes, path_glob_matches,
    CheckReferencesOptions, IndexStore, ListBrokenReferencesOptions, SparseWildcardHandling,
    StoreError,
};
use reqlan_search::{
    citation_edge_pairs, hop_distances_from_centers, katz_centrality, resolve_search_context_refs,
    unified_search, UnifiedSearchOptions, CONTEXT_UNREACHABLE_HOP,
};
use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AnalysisError {
    #[error(transparent)]
    Store(#[from] StoreError),
    #[error("export: {0}")]
    Export(String),
    #[error("not_a_repository")]
    NotARepository,
    #[error("bad_revision")]
    BadRevision,
    #[error("{0}")]
    Message(String),
}

pub struct AnalysisRuntime {
    workspace_root: PathBuf,
    memory_path: PathBuf,
    store: IndexStore,
    ready: bool,
    /// True when opened via [`AnalysisRuntime::open_uncached`].
    /// rq:["../../../reqlan rq/core_analysis/check.rq".check_no_cache]
    uncached: bool,
    /// Last sync totals / file events for verbose check after `ensure_ready`.
    /// rq:["../../../reqlan rq/core_analysis/check.rq".check_verbose]
    last_sync: Option<SyncResult>,
    /// Staged export snapshot for on-demand serve rendering; at most one session.
    /// rq:["../../../reqlan rq/cli/serve.rq".serve_on_demand]
    serve: Option<ServeSession>,
}

/// Staged export state for the serve cache: the request that produced the
/// snapshot plus the snapshot itself. Page bytes are rendered per route on
/// demand from here, never held in memory by the JS side.
/// rq:["../../../reqlan rq/cli/serve.rq".serve_on_demand]
struct ServeSession {
    request: ExportRequest,
    snapshot: ExportSnapshot,
}

/// Index open mode for verbose check output.
/// rq:["../../../reqlan rq/core_analysis/check.rq".check_verbose]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CheckIndexMode {
    Disk,
    Memory,
}

impl CheckIndexMode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Disk => "disk",
            Self::Memory => "memory",
        }
    }
}

/// Check issues plus the sync pass that prepared the index.
/// rq:["../../../reqlan rq/core_analysis/check.rq".check_verbose]
#[derive(Debug)]
pub struct CheckReport {
    pub issues: Vec<BrokenReferenceDto>,
    pub index_mode: CheckIndexMode,
    pub sync: SyncProgress,
    pub file_events: Vec<SyncFileEvent>,
}

impl AnalysisRuntime {
    pub fn open(
        workspace_root: impl Into<PathBuf>,
        storage_path: Option<&Path>,
    ) -> Result<Self, AnalysisError> {
        Self::open_inner(workspace_root, storage_path, false)
    }

    /// Open with an in-memory ideas index.
    /// Does not open, read, or write `<base>/.reqlan/ideas-index.sqlite`.
    /// Use for `reqlan check --no-cache` (parse and check from source files only).
    /// rq:["../../../reqlan rq/core_analysis/check.rq".check_no_cache]
    pub fn open_uncached(
        workspace_root: impl Into<PathBuf>,
        storage_path: Option<&Path>,
    ) -> Result<Self, AnalysisError> {
        Self::open_inner(workspace_root, storage_path, true)
    }

    fn open_inner(
        workspace_root: impl Into<PathBuf>,
        storage_path: Option<&Path>,
        no_cache: bool,
    ) -> Result<Self, AnalysisError> {
        let workspace_root = workspace_root.into();
        let memory = application_memory_path(&workspace_root, storage_path);
        let store = if no_cache {
            IndexStore::open_in_memory()?
        } else {
            IndexStore::open(&ideas_index_path(&memory))?
        };
        Ok(Self {
            workspace_root,
            memory_path: memory,
            store,
            ready: false,
            uncached: no_cache,
            last_sync: None,
            serve: None,
        })
    }

    pub fn index_mode(&self) -> CheckIndexMode {
        if self.uncached {
            CheckIndexMode::Memory
        } else {
            CheckIndexMode::Disk
        }
    }

    pub fn ensure_ready(&mut self) -> Result<(), AnalysisError> {
        self.ensure_ready_for_check(false)
    }

    /// Soft-sync the index; optionally record per-file events for verbose check.
    /// rq:["../../../reqlan rq/core_analysis/check.rq".check_verbose]
    pub fn ensure_ready_for_check(
        &mut self,
        record_file_events: bool,
    ) -> Result<(), AnalysisError> {
        self.ensure_ready_sync(record_file_events)?;
        Ok(())
    }

    fn ensure_ready_sync(&mut self, record_file_events: bool) -> Result<SyncResult, AnalysisError> {
        if self.ready {
            if !record_file_events {
                return Ok(self.last_sync_snapshot());
            }
            // Reuse a prior recording pass when present (open already recorded for -vv/-vvv).
            if self.last_sync.as_ref().is_some_and(|sync| !sync.file_events.is_empty()) {
                return Ok(self.last_sync_snapshot());
            }
            // Uncached: hard rebuild so verbose lines are the from-source pass, not a
            // second soft sync that mtime-skips the process-local in-memory rows.
            // rq:["../../../reqlan rq/core_analysis/check.rq".check_verbose]
            // rq:["../../../reqlan rq/core_analysis/check.rq".check_no_cache]
            return self.run_sync(self.uncached, true, Vec::new(), Vec::new());
        }
        self.run_sync(false, record_file_events, Vec::new(), Vec::new())
    }

    fn last_sync_snapshot(&self) -> SyncResult {
        match &self.last_sync {
            Some(result) => SyncResult {
                progress: result.progress.clone(),
                file_issues: result.file_issues.clone(),
                file_events: result.file_events.clone(),
            },
            None => SyncResult {
                progress: SyncProgress::default(),
                file_issues: Vec::new(),
                file_events: Vec::new(),
            },
        }
    }

    fn run_sync(
        &mut self,
        hard_rebuild: bool,
        record_file_events: bool,
        path_globs: Vec<String>,
        include_files: Vec<PathBuf>,
    ) -> Result<SyncResult, AnalysisError> {
        let cancel = AtomicBool::new(false);
        let result = sync_workspace(
            &mut self.store,
            &SyncOptions {
                workspace_root: self.workspace_root.clone(),
                hard_rebuild,
                path_globs,
                include_files,
                record_file_events,
            },
            &cancel,
        )?;
        self.last_sync = Some(SyncResult {
            progress: result.progress.clone(),
            file_issues: result.file_issues.clone(),
            file_events: result.file_events.clone(),
        });
        self.ready = true;
        Ok(result)
    }

    pub fn sync(&mut self, hard: bool) -> Result<(), AnalysisError> {
        self.run_sync(hard, false, Vec::new(), Vec::new())?;
        Ok(())
    }

    pub fn search_requirements(
        &mut self,
        query: &str,
        limit: usize,
        options: Option<&SearchRequirementsOptions>,
    ) -> Result<Vec<RequirementMatch>, AnalysisError> {
        self.ensure_ready()?;
        let context_refs = options.map(|opts| opts.context.clone()).unwrap_or_default();
        let use_katz = options.is_some_and(|opts| opts.katz);

        // Resolve context idea ids from refs
        let context_refs: Vec<String> = if context_refs.is_empty() {
            vec![]
        } else {
            resolve_search_context_refs(&self.store, &self.workspace_root, &context_refs)?
        };

        // Run unified search
        let result = unified_search(
            &self.store,
            query,
            if context_refs.is_empty() { None } else { Some(&context_refs) },
            use_katz,
            UnifiedSearchOptions { limit: Some(limit), offset: 0, require_query: false },
        )?;

        // Apply context reranking
        let ranked = if context_refs.is_empty() {
            result.hits
        } else {
            rerank_unified_with_context(&self.store, result.hits, &context_refs)?
        };

        // Apply Katz bias
        let ranked = if use_katz { apply_katz_to_unified(ranked, &self.store)? } else { ranked };

        // Convert to RequirementMatch
        let matches: Vec<RequirementMatch> =
            ranked.into_iter().take(limit).map(convert_to_match).collect();

        Ok(matches)
    }

    /// Inbound Katz centrality for every indexed idea. The top score is 1.
    /// rq:["../../../reqlan rq/modelling/advanced_analysis.rq".katz_centrality]
    pub fn katz_centrality(&mut self) -> Result<Vec<KatzScore>, AnalysisError> {
        self.ensure_ready()?;
        let scores = self.katz_score_map()?;
        let mut rows: Vec<KatzScore> =
            scores.into_iter().map(|(idea_id, score)| KatzScore { idea_id, score }).collect();
        rows.sort_by(|left, right| {
            right
                .score
                .partial_cmp(&left.score)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| left.idea_id.cmp(&right.idea_id))
        });
        Ok(rows)
    }

    fn katz_score_map(&self) -> Result<HashMap<String, f64>, AnalysisError> {
        let ideas = self.store.list_all_ideas()?;
        let edges = self.store.get_all_edges()?;
        let node_ids: Vec<String> = ideas.iter().map(|idea| idea.id.clone()).collect();
        let pairs = citation_edge_pairs(&node_ids, &edges);
        Ok(katz_centrality(&node_ids, &pairs))
    }

    pub fn list_requirements(&mut self, limit: usize) -> Result<Vec<IdeaSummary>, AnalysisError> {
        self.ensure_ready()?;
        Ok(self.store.list_all_ideas()?.into_iter().take(limit).map(from_index_summary).collect())
    }

    pub fn get_file_context(
        &mut self,
        file_path: &str,
    ) -> Result<FileRelatedRequirements, AnalysisError> {
        self.ensure_ready()?;
        let file_uri = to_indexed_uri(&self.workspace_root, file_path);
        let ideas_in_file = self.store.get_ideas_in_file(&file_uri)?;
        let file_name = file_uri.rsplit('/').next().unwrap_or(&file_uri).to_string();
        let mut referencing = HashSet::new();
        let mut folder_referencing = HashSet::new();
        for edge in self.store.get_all_edges()? {
            if let Some(target) = &edge.target_id {
                if ideas_in_file.iter().any(|idea| &idea.id == target) {
                    referencing.insert(edge.source_id.clone());
                }
            }
            if edge.kind == reqlan_index::EdgeKind::FileReference {
                if let Some(target_file) = &edge.target_file {
                    match match_file_reference(target_file, &file_uri, &file_name) {
                        Some("file") => {
                            referencing.insert(edge.source_id);
                        }
                        Some("folder") => {
                            folder_referencing.insert(edge.source_id);
                        }
                        _ => {}
                    }
                }
            }
        }
        let load = |ids: HashSet<String>| -> Result<Vec<IdeaSummary>, AnalysisError> {
            let mut ideas = Vec::new();
            for id in ids {
                if let Some(idea) = self.store.get_idea(&id)? {
                    ideas.push(from_index_summary(idea));
                }
            }
            Ok(ideas)
        };
        let referencing_ideas = load(referencing.clone())?;
        let folder_referencing_ideas = load(folder_referencing)?
            .into_iter()
            .filter(|idea| !referencing.contains(&idea.id))
            .collect();
        let comment_linked_ideas = {
            let mut ids = HashSet::new();
            for key in [&file_name, &file_uri] {
                for edge in self.store.get_edges_referencing_file(key)? {
                    if edge.kind == reqlan_index::EdgeKind::CommentLink {
                        ids.insert(edge.source_id);
                    }
                }
            }
            load(ids)?
        };
        Ok(FileRelatedRequirements {
            file_uri,
            ideas_in_file: ideas_in_file.into_iter().map(from_index_summary).collect(),
            referencing_ideas,
            comment_linked_ideas,
            folder_referencing_ideas,
        })
    }

    pub fn get_local_graph(
        &mut self,
        file_path: &str,
        depth: u32,
    ) -> Result<Option<GraphSlice>, AnalysisError> {
        self.ensure_ready()?;
        let file_uri = to_indexed_uri(&self.workspace_root, file_path);
        let ideas = self.store.get_ideas_in_file(&file_uri)?;
        let Some(center) = ideas.first() else {
            return Ok(None);
        };
        Ok(Some(self.local_graph(&center.id, depth)?))
    }

    pub fn summarize_subtree(
        &mut self,
        requirement_name: &str,
        depth: u32,
    ) -> Result<Option<GraphSlice>, AnalysisError> {
        let matches = self.search_requirements(requirement_name, 1, None)?;
        let Some(center) = matches.first() else {
            return Ok(None);
        };
        Ok(Some(self.local_graph(&center.idea.id, depth)?))
    }

    /// Compact local context with session-aware unique / ambiguous / search / revisit paths.
    /// rq:["../../../reqlan rq/cli/click.rq".click]
    /// Compare ideas between two git revisions. Does not read or write the ideas index.
    /// rq:["../../../reqlan rq/cli/diff.rq".diff]
    pub fn diff_ideas(
        &self,
        from: Option<&str>,
        to: Option<&str>,
        verbosity: DiffVerbosity,
    ) -> Result<DiffResult, AnalysisError> {
        diff::diff_ideas(&self.workspace_root, from, to, verbosity)
    }

    pub fn click(&mut self, options: ClickOptions<'_>) -> Result<ClickResult, AnalysisError> {
        self.ensure_ready()?;
        click::click(&self.store, &self.workspace_root, &self.memory_path, options)
    }

    /// rq:["../../../reqlan rq/core_analysis/rope.rq".rope]
    pub fn rope(&mut self, options: RopeOptions<'_>) -> Result<ClickResult, AnalysisError> {
        self.ensure_ready()?;
        rope::rope(&self.store, &self.workspace_root, &self.memory_path, options)
    }

    /// Classify a name or target as none, unique, or ambiguous.
    /// rq:["../../../reqlan rq/cli/click.rq".click_ambiguity]
    pub fn check_name_ambiguity(&mut self, name: &str) -> Result<NameAmbiguity, AnalysisError> {
        self.ensure_ready()?;
        click::check_name_ambiguity(&self.store, &self.workspace_root, name)
    }

    fn local_graph(&self, center_id: &str, depth: u32) -> Result<GraphSlice, AnalysisError> {
        let mut nodes = HashMap::new();
        let mut edges = HashMap::new();
        let mut visited = HashSet::new();
        let mut queue = VecDeque::from([(center_id.to_string(), depth)]);
        while let Some((current, remaining)) = queue.pop_front() {
            // Track visited per node; if already visited, handle appropriately (skip).
            if visited.contains(&current) {
                continue;
            }
            visited.insert(current.clone());
            if let Some(idea) = self.store.get_idea(&current)? {
                nodes.insert(idea.id.clone(), idea);
            }
            let outbound = self.store.get_edges_from(&current)?;
            let inbound = self.store.get_edges_to(&current)?;
            for edge in outbound.into_iter().chain(inbound) {
                edges.insert(edge.id.clone(), edge.clone());
                if remaining > 0 {
                    let next = if edge.source_id == current {
                        edge.target_id
                    } else {
                        Some(edge.source_id)
                    };
                    if let Some(next_id) = next {
                        queue.push_back((next_id, remaining - 1));
                    }
                }
            }
        }
        Ok(GraphSlice {
            center_id: center_id.to_string(),
            depth,
            nodes: nodes.into_values().map(from_index_summary).collect(),
            edges: edges
                .into_values()
                .map(|edge| EdgeDto {
                    id: edge.id,
                    source_id: edge.source_id,
                    target_id: edge.target_id,
                    target_file: edge.target_file,
                    kind: edge.kind.as_str().to_string(),
                    label: edge.label,
                })
                .collect(),
        })
    }

    pub fn get_completion_status(&mut self) -> Result<CompletionSummary, AnalysisError> {
        self.ensure_ready()?;
        let ideas = self.store.list_all_ideas()?;
        let raw = self.store.all_idea_records()?;
        let mut by_status: std::collections::BTreeMap<String, u32> =
            std::collections::BTreeMap::new();
        let mut by_tag: std::collections::BTreeMap<String, u32> = std::collections::BTreeMap::new();
        let mut outstanding = Vec::new();
        let mut deprecated = Vec::new();
        const OUTSTANDING: &[&str] = &["pending", "todo", "open", "in_progress", "blocked", "stub"];
        for idea in ideas {
            let record = raw.iter().find(|entry| entry.id == idea.id);
            let attributes =
                parse_attributes(record.map(|r| r.attributes_json.as_str()).unwrap_or("{}"));
            let status = idea.status.clone().unwrap_or_else(|| "unspecified".into());
            *by_status.entry(status.clone()).or_insert(0) += 1;
            for tag in &idea.tags {
                *by_tag.entry(tag.clone()).or_insert(0) += 1;
            }
            if is_deprecated(&attributes)
                || idea.tags.iter().any(|tag| tag.eq_ignore_ascii_case("deprecated"))
            {
                deprecated.push(from_index_summary(idea));
            } else if OUTSTANDING.contains(&status.to_lowercase().as_str())
                || idea
                    .tags
                    .iter()
                    .any(|tag| ["todo", "stub", "open"].contains(&tag.to_lowercase().as_str()))
            {
                outstanding.push(from_index_summary(idea));
            }
        }
        Ok(CompletionSummary {
            total: by_status.values().copied().sum(),
            by_status,
            by_tag,
            outstanding,
            deprecated,
        })
    }

    pub fn list_broken_references(
        &mut self,
        path_glob: Option<&str>,
        include_comment_references: bool,
    ) -> Result<Vec<BrokenReferenceDto>, AnalysisError> {
        self.ensure_ready()?;
        let rows = list_broken_references(
            &self.store,
            &self.workspace_root,
            ListBrokenReferencesOptions {
                path_glob,
                include_comment_references,
                ..Default::default()
            },
        )?;
        Ok(rows.into_iter().map(to_broken_dto).collect())
    }

    /// rq:["../../../reqlan rq/core_analysis/check.rq".check]
    /// rq:["../../../reqlan rq/core_analysis/check.rq".check_glob_patterns]
    /// rq:["../../../reqlan rq/core_analysis/check.rq".check_wildcard_zero]
    /// rq:["../../../reqlan rq/core_analysis/check.rq".check_wildcard_one]
    /// rq:["../../../reqlan rq/core_analysis/check.rq".check_skip_targets]
    /// rq:["../../../reqlan rq/core_analysis/check.rq".check_skip_gitignored_targets]
    /// rq:["../../../reqlan rq/core_analysis/check.rq".check_unused_imports]
    #[allow(clippy::too_many_arguments)]
    pub fn check(
        &mut self,
        path_globs: &[&str],
        paths: &[&str],
        wildcard_zero: SparseWildcardHandling,
        wildcard_one: SparseWildcardHandling,
        skip_targets: &[&str],
        skip_gitignored_targets: bool,
        unused_imports: Option<SparseWildcardHandling>,
    ) -> Result<Vec<BrokenReferenceDto>, AnalysisError> {
        Ok(self
            .check_report(
                path_globs,
                paths,
                wildcard_zero,
                wildcard_one,
                skip_targets,
                skip_gitignored_targets,
                unused_imports,
                false,
            )?
            .issues)
    }

    /// Same as [`AnalysisRuntime::check`], with sync totals and optional per-file events.
    /// rq:["../../../reqlan rq/core_analysis/check.rq".check_verbose]
    #[allow(clippy::too_many_arguments)]
    pub fn check_report(
        &mut self,
        path_globs: &[&str],
        paths: &[&str],
        wildcard_zero: SparseWildcardHandling,
        wildcard_one: SparseWildcardHandling,
        skip_targets: &[&str],
        skip_gitignored_targets: bool,
        unused_imports: Option<SparseWildcardHandling>,
        record_file_events: bool,
    ) -> Result<CheckReport, AnalysisError> {
        let scan = prepare_check_scan(&self.workspace_root, path_globs, paths)?;
        let sync = if scan.globs.is_empty() || self.ready {
            self.ensure_ready_sync(record_file_events)?
        } else {
            self.run_sync(false, record_file_events, scan.globs.clone(), scan.include_files)?
        };
        let glob_refs: Vec<&str> = scan.globs.iter().map(String::as_str).collect();
        let extra_refs: Vec<&str> = scan.extra_files.iter().map(String::as_str).collect();
        let rows = check_references(
            &self.store,
            &self.workspace_root,
            CheckReferencesOptions {
                path_globs: &glob_refs,
                extra_files: &extra_refs,
                wildcard_zero,
                wildcard_one,
                skip_targets,
                skip_gitignored_targets,
                unused_imports,
            },
        )?;
        Ok(CheckReport {
            issues: rows.into_iter().map(to_broken_dto).collect(),
            index_mode: self.index_mode(),
            sync: sync.progress,
            file_events: sync.file_events,
        })
    }

    pub fn get_deprecation_impact(&mut self) -> Result<Vec<DeprecationImpact>, AnalysisError> {
        self.ensure_ready()?;
        let ideas = self.store.list_all_ideas()?;
        let raw = self.store.all_idea_records()?;
        let mut impacts = Vec::new();
        for idea in ideas {
            let record = raw.iter().find(|entry| entry.id == idea.id);
            let attributes =
                parse_attributes(record.map(|r| r.attributes_json.as_str()).unwrap_or("{}"));
            if !is_deprecated(&attributes) {
                continue;
            }
            let dependents = self
                .store
                .get_edges_to(&idea.id)?
                .into_iter()
                .filter_map(|edge| self.store.get_idea(&edge.source_id).ok().flatten())
                .map(from_index_summary)
                .collect();
            impacts.push(DeprecationImpact { deprecated: from_index_summary(idea), dependents });
        }
        Ok(impacts)
    }

    pub fn export(&mut self, request: ExportRequestDto) -> Result<ExportResultDto, AnalysisError> {
        self.ensure_ready()?;
        let format = match request.format.as_str() {
            "markdown" => ExportFormat::Markdown,
            "json" => ExportFormat::Json,
            "csv" => ExportFormat::Csv,
            _ => ExportFormat::Html,
        };
        let native = ExportRequest {
            format,
            output_dir: PathBuf::from(&request.output_dir),
            export_name: request.export_name,
            workspace_root: request
                .workspace_root
                .map(PathBuf::from)
                .unwrap_or_else(|| self.workspace_root.clone()),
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
                .map(|f| ExportAttributeFilter {
                    key: f.key,
                    value: f.value,
                    not_present: f.not_present,
                })
                .collect(),
            max_graph_nodes: request.max_graph_nodes.map(|n| n as usize),
            url_base: request.url_base,
            header_link: request
                .header_link
                .map(|link| ExportHeaderLink { href: link.href, label: link.label }),
        };
        let snapshot = build_export_snapshot(&self.store, &native)?;
        let result = match format {
            ExportFormat::Json => write_json_export(&snapshot, &native),
            ExportFormat::Csv => write_csv_export(&snapshot, &native),
            ExportFormat::Markdown => write_markdown_export(&snapshot, &native),
            _ => write_html_export(&snapshot, &native),
        }
        .map_err(|error| AnalysisError::Export(error.to_string()))?;
        Ok(ExportResultDto {
            output_dir: result.output_dir.to_string_lossy().into_owned(),
            index_file_path: result.index_file_path.to_string_lossy().into_owned(),
            print_file_path: result.print_file_path.to_string_lossy().into_owned(),
            data_file_path: result.data_file_path.to_string_lossy().into_owned(),
        })
    }

    /// Stage (or restage) the export snapshot for on-demand serve rendering.
    /// Drops any previous session first, so watch-mode edits re-render from fresh index state.
    /// rq:["../../../reqlan rq/cli/serve.rq".serve_on_demand]
    pub fn serve_stage_snapshot(
        &mut self,
        request: crate::proto::RenderHtmlRequest,
    ) -> Result<(), AnalysisError> {
        self.ensure_ready()?;
        let native = crate::render_request::to_export_request(&self.workspace_root, request);
        let snapshot = build_export_snapshot(&self.store, &native)?;
        self.serve = Some(ServeSession { request: native, snapshot });
        Ok(())
    }

    /// Drop the staged snapshot; the next `serve_stage_snapshot` rebuilds it from the index.
    /// rq:["../../../reqlan rq/cli/serve.rq".serve_on_demand]
    pub fn serve_drop_snapshot(&mut self) {
        self.serve = None;
    }

    /// Render every planned page into `cache_dir`; returns the number of pages written.
    /// rq:["../../../reqlan rq/cli/serve.rq".serve_export_mirror]
    pub fn serve_render_all(&self, cache_dir: &Path) -> Result<u64, AnalysisError> {
        let (request, snapshot) = self.serve_session()?;
        let plans = plan_pages(snapshot, request)
            .map_err(|error| AnalysisError::Export(error.to_string()))?;
        let mut written = 0u64;
        for plan in &plans {
            let content = render_planned_page(snapshot, plan);
            write_cache_page(cache_dir, &plan.path, content.as_bytes())?;
            written += 1;
        }
        Ok(written)
    }

    /// Render one route (e.g. `ideas/foo.html`) into `cache_dir`; `false` when the route is unknown.
    /// The route never reaches the filesystem for reads: it is matched against trusted planned paths.
    /// Duplicate paths in the plan must resolve to the LAST plan, matching the
    /// export's sequential writes where the last write wins.
    /// rq:["../../../reqlan rq/cli/serve.rq".serve_on_demand]
    pub fn serve_render_page(&self, cache_dir: &Path, route: &str) -> Result<bool, AnalysisError> {
        self.serve_render_page_inner(cache_dir, route)
    }

    fn serve_render_page_inner(
        &self,
        cache_dir: &Path,
        route: &str,
    ) -> Result<bool, AnalysisError> {
        let (request, snapshot) = self.serve_session()?;
        let rel = PathBuf::from(route);
        let plans = plan_pages(snapshot, request)
            .map_err(|error| AnalysisError::Export(error.to_string()))?;
        let Some(plan) = plans.into_iter().rev().find(|plan| plan.path == rel) else {
            return Ok(false);
        };
        let content = render_planned_page(snapshot, &plan);
        write_cache_page(cache_dir, &plan.path, content.as_bytes())?;
        Ok(true)
    }

    fn serve_session(&self) -> Result<(&ExportRequest, &ExportSnapshot), AnalysisError> {
        let session = self.serve.as_ref().ok_or_else(|| {
            AnalysisError::Message(
                "serve snapshot is not staged; call serve_stage_snapshot first".to_string(),
            )
        })?;
        Ok((&session.request, &session.snapshot))
    }

    /// Handle a named serve API call; payloads are JSON bytes in, JSON bytes out.
    /// rq:["../../../reqlan rq/cli/serve.rq".serve_proto_api]
    pub fn serve_api(
        &mut self,
        request: crate::proto::ServeApiRequest,
    ) -> Result<crate::proto::ServeApiResponse, AnalysisError> {
        crate::serve_api::dispatch(self, request)
    }

    pub fn resolve_requirement_reference(
        &mut self,
        name: Option<&str>,
    ) -> Result<Vec<IdeaSummary>, AnalysisError> {
        let query = name.unwrap_or("").trim();
        if query.is_empty() {
            return self.list_requirements(12);
        }
        Ok(self
            .search_requirements(query, 8, None)?
            .into_iter()
            .map(|match_| match_.idea)
            .collect())
    }

    pub fn resolve_file_reference(
        &mut self,
        path_prefix: Option<&str>,
    ) -> Result<Vec<FileReferenceMatch>, AnalysisError> {
        self.ensure_ready()?;
        let prefix = path_prefix.unwrap_or("").trim().to_string();
        let mut files: Vec<String> =
            self.store.list_all_ideas()?.into_iter().map(|idea| idea.file_uri).collect();
        files.sort();
        files.dedup();
        let mut results = Vec::new();
        for path in
            files.into_iter().filter(|path| prefix.is_empty() || path.contains(&prefix)).take(12)
        {
            let related = self.get_file_context(&path).unwrap_or(FileRelatedRequirements {
                file_uri: path.clone(),
                ideas_in_file: Vec::new(),
                referencing_ideas: Vec::new(),
                comment_linked_ideas: Vec::new(),
                folder_referencing_ideas: Vec::new(),
            });
            results.push(FileReferenceMatch {
                path,
                ideas: related.ideas_in_file.into_iter().take(4).collect(),
            });
        }
        Ok(results)
    }

    pub fn list_interactions() -> Vec<InteractionDescriptor> {
        vec![
            desc(
                "search_requirements",
                "Search requirements by keyword across names, summaries, tags, and references.",
            ),
            desc("list_requirements", "List indexed requirements in the workspace."),
            desc("file_context", "Get requirements in, referencing, or comment-linked to a file."),
            desc(
                "local_graph",
                "Get the local requirement graph around the first requirement in a file.",
            ),
            desc(
                "click",
                "Return unique idea/file context, ranked ambiguous matches, or search hits. Pass sessionKey on the next click.",
            ),
            desc(
                "list_broken_references",
                "List unresolved idea references, optionally scoped by path glob and comment references.",
            ),
            desc(
                "check",
                "Check idea, comment, and file references. Skip lines after //rq-ignore-error.",
            ),
            desc("export_html", "Export the requirement graph as a multi-file static HTML site."),
        ]
    }
}

fn desc(name: &str, description: &str) -> InteractionDescriptor {
    InteractionDescriptor {
        name: name.into(),
        description: description.into(),
        parameters: std::collections::BTreeMap::new(),
    }
}

fn to_broken_dto(row: reqlan_index::BrokenReference) -> BrokenReferenceDto {
    BrokenReferenceDto {
        file_uri: row.file_uri,
        source_id: row.source_id,
        source_name: row.source_name,
        kind: row.kind,
        label: row.label,
        source_line: row.source_line,
        snippet: row.snippet,
        severity: row.severity,
        match_count: row.match_count,
    }
}

fn match_file_reference(
    target_file: &str,
    file_uri: &str,
    file_name: &str,
) -> Option<&'static str> {
    let target = target_file.replace('\\', "/").trim_end_matches('/').to_string();
    let file = file_uri.replace('\\', "/");
    if target.is_empty() {
        return None;
    }
    if target == file
        || target.ends_with(&format!("/{file_name}"))
        || file.ends_with(&format!("/{target}"))
    {
        return Some("file");
    }
    if (!target.contains('.') || target_file.ends_with('/'))
        && (file == target || file.starts_with(&format!("{target}/")))
    {
        return Some("folder");
    }
    if file.contains(&target) || target.contains(&file) {
        return Some("file");
    }
    None
}

struct CheckScan {
    globs: Vec<String>,
    include_files: Vec<PathBuf>,
    extra_files: Vec<String>,
}

/// rq:["../../../reqlan rq/core_analysis/check.rq".check_glob_patterns]
fn prepare_check_scan(
    workspace_root: &Path,
    path_globs: &[&str],
    paths: &[&str],
) -> Result<CheckScan, AnalysisError> {
    let mut globs = Vec::new();
    for glob in path_globs {
        let trimmed = glob.trim();
        if trimmed.is_empty() {
            return Err(AnalysisError::Message("path glob must not be empty".to_string()));
        }
        globs.push(trimmed.to_string());
    }
    let mut include_files = Vec::new();
    let mut extra_files = Vec::new();
    for raw in paths {
        let raw = raw.trim();
        if raw.is_empty() {
            return Err(AnalysisError::Message("path must not be empty".to_string()));
        }
        let path = if Path::new(raw).is_absolute() {
            PathBuf::from(raw)
        } else {
            workspace_root.join(raw)
        };
        if !path.exists() {
            return Err(AnalysisError::Message(format!("path does not exist: {raw}")));
        }
        if path.is_dir() {
            continue;
        }
        if !path.is_file() {
            return Err(AnalysisError::Message(format!("path is not a file or directory: {raw}")));
        }
        if globs.is_empty() {
            continue;
        }
        let uri = normalize_scope_uri(&to_indexed_uri(workspace_root, raw));
        include_files.push(path);
        if !globs.iter().any(|glob| path_glob_matches(glob, &uri)) {
            extra_files.push(uri);
        }
    }
    Ok(CheckScan { globs, include_files, extra_files })
}

fn normalize_scope_uri(path: &str) -> String {
    let mut path = path.replace('\\', "/");
    while let Some(stripped) = path.strip_prefix("./") {
        path = stripped.to_string();
    }
    path
}

fn convert_to_match(hit: reqlan_search::UnifiedSearchHit) -> RequirementMatch {
    let kind = match hit.kind {
        reqlan_search::UnifiedHitKind::Idea => crate::types::RequirementMatchKind::Idea,
        reqlan_search::UnifiedHitKind::File => crate::types::RequirementMatchKind::File,
    };
    let idea_kind = match hit.kind {
        reqlan_search::UnifiedHitKind::Idea => "block".to_string(),
        reqlan_search::UnifiedHitKind::File => "oneliner".to_string(),
    };
    RequirementMatch {
        kind,
        idea: IdeaSummary {
            id: hit.id,
            name: hit.name,
            kind: idea_kind,
            file_uri: hit.file_uri,
            line_start: hit.line_start,
            summary: hit.summary,
            status: None,
            status_key: String::new(),
            tags: vec![],
            tags_keys: vec![],
        },
        score: Some(hit.score),
        reasons: Some(hit.reasons),
    }
}

fn rerank_unified_with_context(
    store: &IndexStore,
    matches: Vec<reqlan_search::UnifiedSearchHit>,
    context_idea_ids: &[String],
) -> Result<Vec<reqlan_search::UnifiedSearchHit>, StoreError> {
    if matches.is_empty() {
        return Ok(matches);
    }

    // Get all edges for hop distance computation
    let hop_edges: Vec<(String, String)> = store
        .get_all_edges()?
        .into_iter()
        .filter_map(|edge: EdgeRecord| edge.target_id.map(|target| (edge.source_id, target)))
        .collect();

    let distances = hop_distances_from_centers(context_idea_ids, &hop_edges);

    // For files, compute min hop over their contained ideas
    let mut file_to_ideas: HashMap<String, Vec<String>> = HashMap::new();
    let all_ideas = store.list_all_ideas()?;
    for idea in all_ideas {
        file_to_ideas.entry(idea.file_uri).or_default().push(idea.id);
    }

    let mut ranked = Vec::with_capacity(matches.len());
    for mut hit in matches {
        let hop = match hit.kind {
            reqlan_search::UnifiedHitKind::Idea => distances.get(&hit.id).copied(),
            reqlan_search::UnifiedHitKind::File => {
                if let Some(child_ids) = file_to_ideas.get(&hit.file_uri) {
                    child_ids.iter().filter_map(|id| distances.get(id)).min().copied()
                } else {
                    None
                }
            }
        };
        let effective = hop.unwrap_or(CONTEXT_UNREACHABLE_HOP);
        let reason = hop
            .map(|h| format!("context:{} hops", h))
            .unwrap_or_else(|| "context:unreachable".into());
        hit.score *= 0.5_f64.powi(effective as i32);
        hit.reasons.push(reason);
        ranked.push(hit);
    }

    ranked.sort_by(|left, right| {
        right.score.partial_cmp(&left.score).unwrap_or(std::cmp::Ordering::Equal)
    });

    Ok(ranked)
}

fn apply_katz_to_unified(
    matches: Vec<reqlan_search::UnifiedSearchHit>,
    store: &IndexStore,
) -> Result<Vec<reqlan_search::UnifiedSearchHit>, StoreError> {
    // Get all idea ids from matches
    let node_ids: Vec<String> = matches
        .iter()
        .filter(|hit| hit.kind == reqlan_search::UnifiedHitKind::Idea)
        .map(|hit| hit.id.clone())
        .collect();

    if node_ids.is_empty() {
        return Ok(matches);
    }

    // Get edges among these ideas
    let edges: Vec<(String, String)> = store
        .get_all_edges()?
        .into_iter()
        .filter_map(|edge: EdgeRecord| edge.target_id.map(|target| (edge.source_id, target)))
        .filter(|(s, t)| node_ids.iter().any(|id| id == s) && node_ids.iter().any(|id| id == t))
        .collect();

    let katz_scores: HashMap<String, f64> = katz_centrality(&node_ids, &edges);

    let mut ranked = Vec::with_capacity(matches.len());
    for mut hit in matches {
        if hit.kind == reqlan_search::UnifiedHitKind::Idea {
            if let Some(katz) = katz_scores.get(&hit.id) {
                hit.score *= 1.0 + katz;
                hit.reasons.push(format!("katz:{:.3}", katz));
            }
        }
        ranked.push(hit);
    }

    ranked.sort_by(|left, right| {
        right.score.partial_cmp(&left.score).unwrap_or(std::cmp::Ordering::Equal)
    });

    Ok(ranked)
}

/// Atomically write a rendered page into the serve cache: temp sibling in the
/// same directory, then rename into place.
/// rq:["../../../reqlan rq/cli/serve.rq".serve_on_demand]
fn write_cache_page(
    cache_dir: &Path,
    rel_path: &Path,
    content: &[u8],
) -> Result<(), AnalysisError> {
    let target = cache_dir.join(rel_path);
    let parent = target.parent().ok_or_else(|| {
        AnalysisError::Message(format!("invalid serve cache path {}", rel_path.display()))
    })?;
    std::fs::create_dir_all(parent).map_err(|error| {
        AnalysisError::Message(format!("serve cache mkdir {} failed: {error}", parent.display()))
    })?;
    static TMP_COUNTER: AtomicU64 = AtomicU64::new(0);
    let seq = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let file_name = target.file_name().and_then(|name| name.to_str()).unwrap_or("page");
    let tmp = parent.join(format!(".{file_name}.tmp-{}-{seq}", std::process::id()));
    std::fs::write(&tmp, content).map_err(|error| {
        AnalysisError::Message(format!("serve cache write {} failed: {error}", tmp.display()))
    })?;
    std::fs::rename(&tmp, &target).map_err(|error| {
        let _ = std::fs::remove_file(&tmp);
        AnalysisError::Message(format!("serve cache rename {} failed: {error}", target.display()))
    })
}
