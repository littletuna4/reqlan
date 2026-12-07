/**
 * Core analytical engine for CLI and MCP: Rust via napi, no Langium.
 * rq:["../../../../reqlan rq/core_analysis/rust_port.rq".native_bridge]
 * rq:["../../../../reqlan rq/core_analysis/rust_port.rq".cutover]
 */
export { createBase } from '../core/create-base.js';
export type { CreateBaseResult } from '../core/create-base.js';
export { barrelPage, planBarrelPage, rewriteSiblingRefs } from '../core/barrel-page.js';
export { planIdeaDelete, planIdeaMove } from '../core/idea-refactor-plan.js';
export type {
    PlanIdeaMoveOptions,
    PlannerDocumentEdits,
    PlannerFileText,
    PlannerTextEdit
} from '../core/idea-refactor-plan.js';
export type {
    BarrelPageChildPlan,
    BarrelPageOptions,
    BarrelPagePlan,
    BarrelPagePlanOptions,
    BarrelPageResult
} from '../core/barrel-page.js';
export { toWorkspaceRelativePath } from '../core/path-relative.js';
export { SEARCH_FILTER_HELP, SEARCH_FILTER_HINT } from '../core/search-filter-help.js';
export type {
    CompletionSummary,
    FileRelatedRequirements,
    GraphSlice,
    IdeaSummary
} from '../core/types.js';
export type { BrokenReferenceDto } from './generated.js';
export type {
    ExportClusterStrategy,
    ExportRuntimeMode,
    ExportScope
} from '../export/types.js';
export { NativeAnalysisApi } from './native-analysis-api.js';
export type {
    AnalysisRuntimeOptions,
    CheckOptions,
    CheckReport,
    CheckSyncFileAction,
    CheckSyncFileEvent,
    CheckSyncProgress,
    ClickOptions,
    ClickResult,
    NameAmbiguity,
    InteractionDescriptor,
    KatzScore,
    RequirementMatch,
    RopeOptions,
    RopeTuning,
    SearchRequirementsOptions,
    SparseWildcardHandling
} from './native-analysis-api.js';
export type { FormatClickResultOptions } from './native-analysis-api.js';
export {
    openAnalysisApi,
    type HeadlessAnalysisApi,
    type OpenedAnalysisApi
} from './open-analysis-api.js';
export { extractIdeaNames, analyzeLocalSymbolic, parseAlignSnapshot, parseReqlanSource } from './parse-source.js';
export type {
    LocalSymbolicDocument,
    LocalSymbolicEdge,
    LocalSymbolicIdea,
    LocalSymbolicImportBinding,
    LocalSymbolicImportRoot,
    NativeAlignRef,
    NativeAlignSnapshot,
    NativeParseDiagnostic,
    NativeParseElement,
    NativeParseResult
} from './parse-source.js';
export {
    dedupeIdeaSummaries,
    localSymbolicIdeaById,
    localSymbolicIdeaSummary,
    localSymbolicNeighborIdeas,
    localSymbolicReferenceRowsForIdea,
    localSymbolicReferencesForIdea,
    mergeReferenceRows
} from '../core/local-symbolic-references.js';
export type { LocalSymbolicIdeaReferences } from '../core/local-symbolic-references.js';
/** rq:["../../../../reqlan rq/language/syntax.rq".comment_reference_ignore] */
export { findRqIgnoreErrorTargetLines } from './ignore-error.js';
export {
    addNativeEngineSearchDirs,
    hostNativeBindingSpec
} from './load-native.js';
export type { HostNativeBindingSpec } from './load-native.js';
