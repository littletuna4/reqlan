/**
 * AnalysisApi-compatible facade over the core Rust engine.
 * rq:["../../../../reqlan rq/core_analysis/rust_port.rq".native_bridge]
 * rq:["../../../../reqlan rq/core_analysis/rust_port.rq".ts_interface]
 */
import type { ClickResult } from './generated.js';
import type {
    CompletionSummary,
    DeprecationImpact,
    FileRelatedRequirements,
    GraphSlice,
    IdeaSummary,
    RopeOptions,
    RopeTuning
} from '../core/types.js';
import type { ExportProgressCallback, ExportRequest, ExportResult } from '../export/types.js';
import type { SqliteIndexStore } from '../index-store/sqlite-store.js';
import { loadNativeEngine, type NativeAnalysisRuntimeHandle } from './load-native.js';
import type {
    CompletionSummary as NativeCompletionSummary,
    DeprecationImpact as NativeDeprecationImpact,
    ExportRequestDto,
    ExportResultDto,
    FileRelatedRequirements as NativeFileRelated,
    GraphSlice as NativeGraphSlice,
    IdeaSummary as NativeIdeaSummary,
    BrokenReferenceDto as NativeBrokenReference,
    DiffResult as NativeDiffResult,
    NameAmbiguity as NativeNameAmbiguity,
    RequirementMatch as NativeRequirementMatch
} from './generated.js';

export interface AnalysisRuntimeOptions {
    workspaceRoot: string;
    storagePath?: string;
    /**
     * Skip the on-disk ideas-index SQLite (`<base>/.reqlan/ideas-index.sqlite`).
     * Index from source into memory for this process only.
     * rq:["../../../../reqlan rq/core_analysis/check.rq".check_no_cache]
     */
    noCache?: boolean;
    /**
     * Record per-file sync actions during the initial ensureReady pass (CLI `-vv` / `-vvv`).
     * rq:["../../../../reqlan rq/core_analysis/check.rq".check_verbose]
     */
    recordFileEvents?: boolean;
}

export interface RequirementMatch {
    idea: IdeaSummary;
    score?: number;
    reasons?: string[];
}

export interface SearchRequirementsOptions {
    /** Relative `.rq` paths, `path#idea` refs, or bare idea names that bias ranking by hop distance. */
    context?: string[];
    /** When true, multiply the text score by `(1 + inbound Katz centrality)`. Default is false. */
    katz?: boolean;
}

export interface KatzScore {
    ideaId: string;
    score: number;
}

export interface ClickOptions {
    /** Existing click session key; omit to start a new session. */
    sessionKey?: string;
    /** Deprecated hop-depth flag; ignored on the unique path. */
    maxDetail?: number;
    /** Max backlink names listed (default 8). */
    maxBacklinks?: number;
    /** Max sibling names listed (default 8). */
    maxSiblings?: number;
    /** Max outbound names listed (default 8). */
    maxOutbound?: number;
    /** Max search hits and ranked ambiguous matches (default 8). */
    maxCandidates?: number;
}

/** `warn` (default), `error`, or `off`. */
export type SparseWildcardHandling = 'warn' | 'error' | 'off';

/**
 * rq:["../../../../reqlan rq/core_analysis/check.rq".check]
 * rq:["../../../../reqlan rq/core_analysis/check.rq".check_glob_patterns]
 * rq:["../../../../reqlan rq/core_analysis/check.rq".check_wildcard_zero]
 * rq:["../../../../reqlan rq/core_analysis/check.rq".check_wildcard_one]
 * rq:["../../../../reqlan rq/core_analysis/check.rq".check_skip_targets]
 * rq:["../../../../reqlan rq/core_analysis/check.rq".check_skip_gitignored_targets]
 */
export interface CheckOptions {
    /**
     * Path globs for the recursive scan.
     * A file that matches any glob is included.
     * One glob selects the same files as a single path glob.
     * Omit the list to scan the whole base.
     */
    pathGlobs?: string[];
    /**
     * Extra paths.
     * A file outside the globs is checked as that file.
     * A directory outside the globs is not walked.
     */
    paths?: string[];
    /** How to handle a wildcard that matches 0 ideas. */
    wildcardZero?: SparseWildcardHandling;
    /** How to handle a wildcard that matches 1 idea. */
    wildcardOne?: SparseWildcardHandling;
    /** How to handle unused imports. */
    unusedImports?: SparseWildcardHandling;
    /** Omit issues whose missing target matches one of these globs. */
    skipTargets?: string[];
    /** Omit file-reference issues whose missing target is gitignored. */
    skipGitignoredTargets?: boolean;
    /**
     * Record per-file sync actions (`files` on the report).
     * rq:["../../../../reqlan rq/core_analysis/check.rq".check_verbose]
     */
    recordFileEvents?: boolean;
}

/** Sync totals from the check index pass. */
export interface CheckSyncProgress {
    processed: number;
    total: number;
    skippedMtime: number;
    indexed: number;
    errors: number;
    cancelled: boolean;
}

export type CheckSyncFileAction = 'indexed' | 'skipped_mtime' | 'error' | 'skipped';

export interface CheckSyncFileEvent {
    file: string;
    action: CheckSyncFileAction;
    detail?: string | null;
}

/**
 * Check issues plus sync diagnostics for CLI `-v` / `-vv` / `-vvv`.
 * rq:["../../../../reqlan rq/core_analysis/check.rq".check_verbose]
 */
export interface CheckReport {
    issues: NativeBrokenReference[];
    indexMode: 'disk' | 'memory';
    sync: CheckSyncProgress;
    files: CheckSyncFileEvent[];
}

export type { ClickResult, RopeOptions, RopeTuning };
export type NameAmbiguity = NativeNameAmbiguity;

// Proto-decoded payloads cross the native boundary as JSON.
export interface InteractionResultDto {
    name: string;
    payload: number[];
}
export interface ServeApiResponseDto {
    payload: number[];
    interactions: InteractionResultDto[];
}

export interface InteractionDescriptor {
    name: string;
    description: string;
    parameters: Record<string, string>;
}

export class NativeAnalysisApi {
    private readonly native: NativeAnalysisRuntimeHandle;
    private closed = false;
    private readonly recordFileEventsOnReady: boolean;

    constructor(options: AnalysisRuntimeOptions) {
        const engine = loadNativeEngine();
        this.recordFileEventsOnReady = options.recordFileEvents === true;
        this.native = engine.NativeAnalysisRuntime.open(
            options.workspaceRoot,
            options.storagePath,
            options.noCache === true
        );
    }

    /**
     * Release SQLite artifacts held by this runtime.
     * rq:["../../../../reqlan rq/extension/index-host/sqlite-artifact-lifecycle.rq".analysis_api_dispose]
     */
    close(): void {
        if (this.closed) {
            return;
        }
        this.closed = true;
        const close = this.native.close;
        if (typeof close === 'function') {
            close.call(this.native);
        }
    }

    async ensureReady(recordFileEvents?: boolean): Promise<void> {
        this.native.ensureReady(recordFileEvents ?? this.recordFileEventsOnReady);
    }

    /**
     * Re-sync the workspace index so subsequent reads see on-disk changes.
     * Incremental (mtime-based) unless `hard` is set.
     * rq:["../../../../reqlan rq/cli/serve.rq".serve_watch]
     */
    async sync(hard = false): Promise<void> {
        const sync = this.native.sync;
        if (typeof sync !== 'function') {
            throw new Error(
                'Native engine predates the `sync` binding. Rebuild crates/reqlan-napi or refresh the staged host binary.'
            );
        }
        sync.call(this.native, hard);
    }

    async searchRequirements(
        query: string,
        limit = 8,
        options?: SearchRequirementsOptions
    ): Promise<RequirementMatch[]> {
        const matches = this.native.searchRequirements(
            query,
            limit,
            options?.context,
            options?.katz
        ) as NativeRequirementMatch[];
        return matches.map(match => ({
            idea: toIdea(match.idea),
            score: match.score ?? undefined,
            reasons: match.reasons ?? undefined
        }));
    }

    /**
     * Inbound Katz centrality for every indexed idea. The top score is 1.
     * rq:["../../../../reqlan rq/modelling/advanced_analysis.rq".katz_centrality]
     */
    async katzCentrality(): Promise<KatzScore[]> {
        return this.native.katzCentrality() as KatzScore[];
    }

    async listRequirements(limit = 50): Promise<IdeaSummary[]> {
        return (this.native.listRequirements(limit) as NativeIdeaSummary[]).map(toIdea);
    }

    async getFileContext(filePath: string): Promise<FileRelatedRequirements> {
        const related = this.native.getFileContext(filePath) as NativeFileRelated;
        return {
            fileUri: related.fileUri,
            ideasInFile: related.ideasInFile.map(toIdea),
            referencingIdeas: related.referencingIdeas.map(toIdea),
            commentLinkedIdeas: related.commentLinkedIdeas.map(toIdea),
            folderReferencingIdeas: related.folderReferencingIdeas.map(toIdea)
        };
    }

    async getLocalGraph(filePath: string, depth = 1): Promise<GraphSlice | undefined> {
        const graph = this.native.getLocalGraph(filePath, depth) as NativeGraphSlice | null;
        return graph ? toGraph(graph) : undefined;
    }

    async summarizeSubtree(requirementName: string, depth = 2): Promise<GraphSlice | undefined> {
        const graph = this.native.summarizeSubtree(requirementName, depth) as NativeGraphSlice | null;
        return graph ? toGraph(graph) : undefined;
    }

    /**
     * rq:["../../../../reqlan rq/cli/click.rq".click]
     * rq:["../../../../reqlan rq/cli/click.rq".click_session]
     * rq:["../../../../reqlan rq/core_analysis/rope.rq".rope]
     */
    async click(target: string, options?: ClickOptions): Promise<ClickResult> {
        return this.native.click(
            target,
            options?.sessionKey,
            options?.maxDetail,
            options?.maxBacklinks,
            options?.maxSiblings,
            options?.maxOutbound,
            options?.maxCandidates
        ) as ClickResult;
    }

    /**
     * rq:["../../../../reqlan rq/core_analysis/rope.rq".rope]
     */
    async rope(target: string, options?: RopeOptions): Promise<ClickResult> {
        return this.native.rope(
            target,
            options?.sessionKey,
            options?.fray,
            this._resolveTuning(options?.tuning)
        ) as ClickResult;
    }

    private _resolveTuning(tuning: string | undefined): "default" | "focused" | "exploratory" | "deep" {
        if (!tuning) return "default";
        switch (tuning.toLowerCase()) {
            case "focused": return "focused";
            case "exploratory": return "exploratory";
            case "deep": return "deep";
            default: return "default";
        }
    }

    /**
     * rq:["../../../../reqlan rq/cli/click.rq".click_ambiguity]
     */
    /**
     * rq:["../../../../reqlan rq/cli/diff.rq".diff]
     * rq:["../../../../reqlan rq/cli/diff.rq".diff_verbosity]
     */
    async diffIdeas(
        from?: string,
        to?: string,
        verbosity?: 'summary' | 'references' | 'text'
    ): Promise<NativeDiffResult> {
        return this.native.diffIdeas(from, to, verbosity) as NativeDiffResult;
    }

    async checkNameAmbiguity(name: string): Promise<NameAmbiguity> {
        return this.native.checkNameAmbiguity(name) as NativeNameAmbiguity;
    }

    async getCompletionStatus(): Promise<CompletionSummary> {
        const summary = this.native.getCompletionStatus() as NativeCompletionSummary;
        return {
            total: summary.total,
            byStatus: toCountRecord(summary.byStatus),
            byTag: toCountRecord(summary.byTag),
            outstanding: summary.outstanding.map(toIdea),
            deprecated: summary.deprecated.map(toIdea)
        };
    }

    async getDeprecationImpact(): Promise<DeprecationImpact[]> {
        const impacts = this.native.getDeprecationImpact() as NativeDeprecationImpact[];
        return impacts.map(impact => ({
            deprecated: toIdea(impact.deprecated),
            dependents: impact.dependents.map(toIdea)
        }));
    }

    async listBrokenReferences(options?: {
        pathGlob?: string;
        includeCommentReferences?: boolean;
    }): Promise<NativeBrokenReference[]> {
        return this.native.listBrokenReferences(
            options?.pathGlob,
            options?.includeCommentReferences ?? false
        ) as NativeBrokenReference[];
    }

    /**
     * Enumerate the unique attribute keys used across all indexed ideas.
     *
     * Delegates to the provided {@link SqliteIndexStore} via the index store's
     * native SQL connection (`listAttributeIdeaRows`), aggregating rows with
     * the shared {@link aggregateAttributesFromRows}. When no store is supplied
     * the method returns an empty array.
     */
    async enumerateProjectAttributes(store?: SqliteIndexStore): Promise<string[]> {
        if (!store) {
            return [];
        }
        return store.enumerateProjectAttributes();
    }

    /**
     * rq:["../../../../reqlan rq/core_analysis/check.rq".check]
     * rq:["../../../../reqlan rq/core_analysis/check.rq".check_glob_patterns]
     * rq:["../../../../reqlan rq/core_analysis/check.rq".check_wildcard_zero]
     * rq:["../../../../reqlan rq/core_analysis/check.rq".check_wildcard_one]
     * rq:["../../../../reqlan rq/core_analysis/check.rq".check_skip_targets]
     * rq:["../../../../reqlan rq/core_analysis/check.rq".check_skip_gitignored_targets]
     */
    async check(options?: CheckOptions): Promise<NativeBrokenReference[]> {
        const report = await this.checkReport(options);
        return report.issues;
    }

    /**
     * Check with sync diagnostics for CLI verbosity.
     * rq:["../../../../reqlan rq/core_analysis/check.rq".check_verbose]
     */
    async checkReport(options?: CheckOptions): Promise<CheckReport> {
        return this.native.checkReferences(
            options?.pathGlobs,
            options?.paths,
            options?.wildcardZero,
            options?.wildcardOne,
            options?.skipTargets,
            options?.skipGitignoredTargets,
            options?.unusedImports,
            options?.recordFileEvents === true
        ) as CheckReport;
    }

    async exportHtml(
        request: Omit<ExportRequest, 'workspaceRoot'> & { workspaceRoot?: string },
        _onProgress?: ExportProgressCallback
    ): Promise<ExportResult> {
        return this.exportFormat('html', request);
    }

    /**
     * Stage the serve snapshot for on-demand rendering. Heavy, runs as a background task.
     * Drops any previously staged snapshot first, so watch-mode edits re-render from fresh index state.
     * rq:["../../../../reqlan rq/cli/serve.rq".serve_on_demand]
     */
    async primeServeSnapshot(
        request: Omit<ExportRequest, 'workspaceRoot'> & { workspaceRoot?: string }
    ): Promise<void> {
        const dto = this.toExportDto('html', request);
        await this.native.serveStageSnapshot(dto);
    }

    /** Drop the staged serve snapshot; the next `primeServeSnapshot` rebuilds it from the index. */
    dropServeSnapshot(): void {
        this.native.serveDropSnapshot();
    }

    /**
     * Render one route (e.g. `/ideas/foo.html`) into `cacheDir`; `false` when the route is unknown.
     * rq:["../../../../reqlan rq/cli/serve.rq".serve_on_demand]
     */
    async renderServePage(cacheDir: string, route: string): Promise<boolean> {
        const normalized = route.replace(/\\/g, '/').replace(/^\/+/, '');
        return this.native.serveRenderPage(cacheDir, normalized);
    }

    /**
     * Render every planned page into `cacheDir`; used by the export mirror.
     * rq:["../../../../reqlan rq/cli/serve.rq".serve_export_mirror]
     */
    async renderServePages(cacheDir: string): Promise<number> {
        return this.native.serveRenderAll(cacheDir);
    }

    /**
     * Named dispatch over the serve protobuf API; the payload is JSON-encoded.
     * rq:["../../../../reqlan rq/cli/serve.rq".serve_proto_api]
     */
    async serveApi(request: { name: string; payload: Buffer }): Promise<Buffer> {
        const response = this.native.serveApi({
            name: request.name,
            payload: Array.from(request.payload)
        }) as ServeApiResponseDto;
        return Buffer.from(response.payload);
    }

    async exportMarkdown(
        request: Omit<ExportRequest, 'workspaceRoot'> & { workspaceRoot?: string },
        _onProgress?: ExportProgressCallback
    ): Promise<ExportResult> {
        return this.exportFormat('markdown', request);
    }

    async exportJson(
        request: Omit<ExportRequest, 'workspaceRoot'> & { workspaceRoot?: string },
        _onProgress?: ExportProgressCallback
    ): Promise<ExportResult> {
        return this.exportFormat('json', request);
    }

    async exportCsv(
        request: Omit<ExportRequest, 'workspaceRoot'> & { workspaceRoot?: string },
        _onProgress?: ExportProgressCallback
    ): Promise<ExportResult> {
        return this.exportFormat('csv', request);
    }

    async resolveRequirementReference(name?: string): Promise<IdeaSummary[]> {
        return (this.native.resolveRequirementReference(name) as NativeIdeaSummary[]).map(toIdea);
    }

    async resolveFileReference(pathPrefix?: string): Promise<Array<{ path: string; ideas: IdeaSummary[] }>> {
        return this.native.resolveFileReference(pathPrefix) as Array<{ path: string; ideas: IdeaSummary[] }>;
    }

    listInteractions(): InteractionDescriptor[] {
        return [
            {
                name: 'search_requirements',
                description: 'Search requirements by keyword across names, summaries, tags, and references.',
                parameters: { query: 'Search text', limit: 'Optional maximum number of matches' }
            },
            {
                name: 'list_requirements',
                description: 'List indexed requirements in the workspace.',
                parameters: { limit: 'Optional maximum number of requirements' }
            },
            {
                name: 'file_context',
                description: 'Get requirements in, referencing, or comment-linked to a file.',
                parameters: { filePath: 'Relative or absolute path to a .rq file' }
            },
            {
                name: 'local_graph',
                description: 'Get the local requirement graph around the first requirement in a file.',
                parameters: { filePath: 'Relative or absolute path to a .rq file', depth: 'Optional hop depth' }
            },
            {
                name: 'click',
                description:
                    'Return closest ideas for an idea, file, or path. Pass sessionKey on later calls to avoid resurfacing.',
                parameters: {
                    target: 'Idea name, path#idea, .rq file, or indexed path',
                    sessionKey: 'Optional click session key from a prior click',
                    maxDetail: 'Optional hop depth (default 1)'
                }
            },
            {
                name: 'rope',
                description:
                    'Return compact context for a target idea, respecting cardinality, fray, and click-session deduplication.',
                parameters: {
                    target: 'Idea name, path#idea, .rq file, or indexed code file',
                    sessionKey: 'Optional click session key from a prior click',
                    fray: 'Optional number of adjacent ideas to include (default 2)',
                    tuning: 'Optional tuning mode: default, focused, exploratory, deep'
                }
            },
            {
                name: 'summarize_subtree',
                description: 'Summarise a requirement subtree rooted at a named requirement.',
                parameters: { requirementName: 'Requirement name or search text', depth: 'Optional hop depth' }
            },
            {
                name: 'requirement_reference',
                description: 'Resolve a requirement by name for compact chat or MCP context.',
                parameters: { name: 'Optional requirement name or search text' }
            },
            {
                name: 'file_reference',
                description: 'Resolve requirements indexed in matching .rq files.',
                parameters: { path: 'Optional path fragment filter' }
            },
            {
                name: 'completion_status',
                description: 'Summarise completion and deprecation status across the workspace graph.',
                parameters: {}
            },
            {
                name: 'list_broken_references',
                description:
                    'List unresolved idea references. Optional path glob scopes the base; comment references are included only when requested.',
                parameters: {
                    pathGlob: 'Optional path glob over a subset of the base',
                    includeCommentReferences: 'Optional: include unresolved rq:[…] comment references'
                }
            },
            {
                name: 'check',
                description:
                    'Check idea, comment, and file references. Skip lines after //rq-ignore-error.',
                // rq:["../../../../reqlan rq/language/syntax.rq".comment_reference_ignore]
                parameters: {
                    pathGlobs: 'Optional path globs. A file that matches any glob is in the scan.',
                    paths: 'Optional extra paths. A file outside the globs is checked alone.',
                    wildcardZero: 'warn (default), error, or off for 0-match wildcards',
                    wildcardOne: 'warn (default), error, or off for 1-match wildcards',
                    unusedImports: 'warn (default), error, or off for unused imports',
                    skipTargets: 'Optional globs; omit issues whose missing target matches',
                    skipGitignoredTargets: 'Optional: omit missing file targets that gitignore ignores'
                }
            },
            {
                name: 'export_html',
                description: 'Export the requirement graph as a multi-file static HTML site.',
                parameters: {
                    outputDir: 'Parent directory for the export folder',
                    exportName: 'Export folder name',
                    excludeSecretFiles: 'Optional: omit *.secret.rq files',
                    excludeIgnoredFiles: 'Optional: omit .rqignore-matched files'
                }
            },
            {
                name: 'list_interactions',
                description: 'Discover available requirement graph interactions and parameters.',
                parameters: {}
            }
        ];
    }

    formatIdea(idea: IdeaSummary): string {
        const location = `${idea.fileUri}:${idea.lineStart + 1}`;
        const tags = idea.tags.length > 0 ? `\nTags: ${idea.tags.join(', ')}` : '';
        const status = idea.status ? `\nStatus: ${idea.status}` : '';
        return `### ${idea.name} (${location})\n${idea.summary || '(no summary)'}${status}${tags}`;
    }

    /**
     * rq:["../../../../reqlan rq/cli/click.rq".click_output]
     * rq:["../../../../reqlan rq/cli/click.rq".agent_advisory]
     */
    formatClickResult(result: ClickResult, options?: FormatClickResultOptions): string {
        const colour = options?.colour === true;
        if (options?.graph === true && result.kind === 'rope') {
            const lines = [`sessionKey: ${result.sessionKey}`, `kind: ${result.kind}`, ''];
            pushGraphChain(lines, result, colour);
            lines.push('');
            lines.push('Pass sessionKey on the next click.');
            return lines.join('\n');
        }
        const lines = [`sessionKey: ${result.sessionKey}`, `kind: ${result.kind}`, ''];
        if (result.target) {
            const target = result.target;
            const label = target.kind === 'file' ? 'file' : 'idea';
            lines.push(
                `${label}: ${paint(target.name, ANSI_BOLD, colour)} ${paint(`(${target.fileUri})`, ANSI_DIM, colour)}`
            );
            if (target.content) {
                lines.push(paint(target.content, ANSI_DIM, colour));
            }
            if (target.status) {
                lines.push(`status: ${target.status}`);
            }
            lines.push('');
        }
        pushNameList(lines, 'outbound', result.outbound);
        pushNameList(lines, 'backlinks', result.backlinks);
        pushNameList(lines, 'commentRefs', result.commentRefs);
        pushNameList(lines, 'siblings', result.siblings);
        if (result.connected && result.connected.length > 0) {
            lines.push('connected:');
            for (const item of result.connected) {
                lines.push(`- ${item.name} (${item.fileUri})`);
                if (item.content) {
                    lines.push(`  ${item.content}`);
                }
            }
            lines.push('');
        }
        if (result.candidates && result.candidates.length > 0) {
            lines.push(result.kind === 'rope' ? 'chain:' : 'candidates:');
            for (const item of result.candidates) {
                const facts = [
                    item.hops !== undefined && item.hops !== null ? `hops=${item.hops}` : undefined,
                    item.score !== undefined && item.score !== null ? `score=${item.score}` : undefined
                ]
                    .filter((part): part is string => part !== undefined)
                    .join(' ');
                const suffix = facts.length > 0 ? ` ${paint(facts, ANSI_DIM, colour)}` : '';
                lines.push(`- ${paint(item.name, ANSI_CYAN, colour)} ${paint(`(${item.fileUri})`, ANSI_DIM, colour)}${suffix}`);
                if (item.summary) {
                    pushIndented(lines, item.summary, '  ', colour);
                }
            }
            lines.push('');
        }
        lines.push('Pass sessionKey on the next click.');
        return lines.join('\n');
    }

    private toExportDto(
        format: string,
        request: Omit<ExportRequest, 'workspaceRoot'> & { workspaceRoot?: string }
    ): ExportRequestDto {
        const dto: ExportRequestDto = {
            format,
            outputDir: request.outputDir,
            exportName: request.exportName,
            workspaceRoot: request.workspaceRoot,
            templateId: request.templateId,
            scope: request.scope,
            sourceFileUri: request.sourceFileUri,
            includeRequirementsPage: request.includeRequirementsPage ?? false,
            includeGraphPage: request.includeGraphPage ?? false,
            printEntryFileName: request.printEntryFileName,
            excludeSecretFiles: request.excludeSecretFiles ?? false,
            excludeIgnoredFiles: request.excludeIgnoredFiles ?? false,
            runtimeMode: request.runtimeMode,
            clusterStrategy: request.clusterStrategy,
            includeIdeaPages: request.includeIdeaPages ?? true,
            includeFilePages: request.includeFilePages ?? true,
            includeCodeFilePages: request.includeCodeFilePages ?? true,
            includeClusterPages: request.includeClusterPages ?? true,
            includeFolderPages: request.includeFolderPages ?? true,
            includeAttributePages: request.includeAttributePages ?? true,
            includePrintPages: request.includePrintPages ?? true,
            attributeFilters: request.attributeFilters ?? [],
            maxGraphNodes: request.maxGraphNodes,
            urlBase: request.urlBase,
            headerLink: request.headerLink
        };
        return dto;
    }

    private exportFormat(
        format: string,
        request: Omit<ExportRequest, 'workspaceRoot'> & { workspaceRoot?: string }
    ): ExportResult {
        const dto = this.toExportDto(format, request);
        const result = this.native.exportGraph(dto) as ExportResultDto;
        return {
            outputDir: result.outputDir,
            indexFilePath: result.indexFilePath,
            printFilePath: result.printFilePath,
            dataFilePath: result.dataFilePath
        };
    }
}

function toCountRecord(counts: Partial<Record<string, number>> | undefined): Record<string, number> {
    const result: Record<string, number> = {};
    for (const [key, value] of Object.entries(counts ?? {})) {
        if (typeof value === 'number') {
            result[key] = value;
        }
    }
    return result;
}

function toIdea(idea: NativeIdeaSummary): IdeaSummary {
    return {
        id: idea.id,
        name: idea.name,
        kind: idea.kind as IdeaSummary['kind'],
        fileUri: idea.fileUri,
        lineStart: idea.lineStart,
        summary: idea.summary,
        status: idea.status ?? undefined,
        statusKey: idea.statusKey,
        tags: idea.tags,
        tagsKeys: idea.tagsKeys
    };
}

function toGraph(graph: NativeGraphSlice): GraphSlice {
    return {
        centerId: graph.centerId,
        depth: graph.depth,
        nodes: graph.nodes.map(toIdea),
        edges: graph.edges.map(edge => ({
            id: edge.id,
            sourceId: edge.sourceId,
            targetId: edge.targetId ?? undefined,
            targetFile: edge.targetFile ?? undefined,
            kind: edge.kind as GraphSlice['edges'][number]['kind'],
            label: edge.label ?? undefined
        }))
    };
}

/** rq:["../../../../reqlan rq/core_analysis/rope.rq".rope-output] */
export interface FormatClickResultOptions {
    /** ANSI-colour the text render; terminal-only, never JSON or MCP. */
    colour?: boolean;
    /** Linearised graph render for the rope chain (box-drawing tree). */
    graph?: boolean;
}

const ANSI_RESET = '\x1b[0m';
const ANSI_BOLD = '\x1b[1m';
const ANSI_DIM = '\x1b[2m';
const ANSI_CYAN = '\x1b[36m';

function paint(text: string, code: string, colour: boolean): string {
    return colour ? `${code}${text}${ANSI_RESET}` : text;
}

/** Push `text` with `indent` on every line so multi-line context stays aligned. */
function pushIndented(lines: string[], text: string, indent: string, colour: boolean): void {
    for (const line of text.split('\n')) {
        lines.push(paint(`${indent}${line}`, ANSI_DIM, colour));
    }
}

/** Node rows hang off their `via` parent; unknown parents fall back to the root. */
function pushGraphChain(
    lines: string[],
    result: ClickResult,
    colour: boolean
): void {
    const candidates = result.candidates ?? [];
    const rootId = result.target?.id ?? '';
    const children = new Map<string, NonNullable<ClickResult['candidates']>>();
    for (const item of candidates) {
        const key = item.via ?? rootId;
        const rows = children.get(key);
        if (rows) {
            rows.push(item);
        } else {
            children.set(key, [item]);
        }
    }
    const draw = (
        node: {
            id: string;
            name: string;
            fileUri: string;
            summary?: string | null;
            hops?: number | null;
            score?: number | null;
        },
        branch: string,
        subtree: string,
        isRoot: boolean
    ): void => {
        const facts = [
            node.hops !== undefined && node.hops !== null ? `hops=${node.hops}` : undefined,
            node.score !== undefined && node.score !== null ? `score=${node.score}` : undefined
        ]
            .filter((part): part is string => part !== undefined)
            .join(' ');
        const suffix = facts.length > 0 ? ` ${paint(facts, ANSI_DIM, colour)}` : '';
        const label = isRoot
            ? paint(node.name, ANSI_BOLD, colour)
            : paint(node.name, ANSI_CYAN, colour);
        lines.push(`${branch}${label} ${paint(`(${node.fileUri})`, ANSI_DIM, colour)}${suffix}`);
        if (node.summary) {
            pushIndented(lines, node.summary, isRoot ? '   ' : branch.replace(/\S/g, ' '), colour);
        }
        const rows = children.get(node.id) ?? [];
        rows.forEach((child, index) => {
            const last = index === rows.length - 1;
            draw(
                child,
                `${subtree}${last ? '└─ ' : '├─ '}`,
                `${subtree}${last ? '   ' : '│  '}`,
                false
            );
        });
    };
    draw(
        {
            id: rootId,
            name: result.target?.name ?? '',
            fileUri: result.target?.fileUri ?? '',
            summary: result.target?.content,
            hops: null,
            score: null
        },
        '',
        '',
        true
    );
}

function pushNameList(
    lines: string[],
    title: string,
    list: ClickResult['outbound'] | undefined
): void {
    if (!list) {
        return;
    }
    lines.push(`${title} (${list.total}):`);
    for (const item of list.items) {
        const file = item.fileUri ? ` (${item.fileUri})` : '';
        lines.push(`- ${item.name}${file}`);
    }
    if (list.omitted > 0) {
        lines.push(`+ ${list.omitted} more`);
    }
    lines.push('');
}
