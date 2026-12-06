/**
 * Builds the `reqlan export …` command preview shown in the export form.
 * Pure and Node-free so the webview can import it.
 * rq:["../../../../reqlan rq/extension/export/export.rq".cli_command_preview]
 */
import type { ExportFormSettings } from './export-form-settings-types.js';

export type ExportCliCommandContext = {
    /** Absolute path of the selected base root; emitted as `--cwd`. */
    baseRoot: string;
    /** Resolved absolute output directory; emitted as `--output`. */
    resolvedOutputDir: string;
    /** Base-relative posix path of the active `.rq` file (current-file scope). */
    sourceFilePath?: string;
};

const SHELL_SAFE = /^[A-Za-z0-9_@%+=:,./-]+$/;

function quoteShellArg(value: string): string {
    if (SHELL_SAFE.test(value)) {
        return value;
    }
    return `'${value.split(`'`).join(`'\\''`)}'`;
}

export function buildExportCliCommand(
    settings: ExportFormSettings,
    context: ExportCliCommandContext
): string {
    const parts = ['reqlan', 'export', settings.format];
    parts.push('--cwd', quoteShellArg(context.baseRoot));
    if (settings.scope === 'currentFile' && context.sourceFilePath) {
        parts.push('-f', quoteShellArg(context.sourceFilePath));
    }
    const output = context.resolvedOutputDir.trim() || settings.outputDir.trim();
    if (output) {
        parts.push('--output', quoteShellArg(output));
    }
    const exportName = settings.exportName.trim();
    if (exportName && exportName !== 'reqlan-export') {
        parts.push('--name', quoteShellArg(exportName));
    }
    if (settings.clusterStrategy !== 'hybrid') {
        parts.push('--cluster-strategy', settings.clusterStrategy);
    }
    if (settings.excludeSecretFiles) {
        parts.push('--exclude-secret');
    }
    if (settings.excludeIgnoredFiles) {
        parts.push('--exclude-ignored');
    }

    switch (settings.format) {
        case 'html':
            appendHtmlFlags(parts, settings);
            break;
        case 'markdown':
            if (!settings.includeIdeaPages) {
                parts.push('--no-include-idea-pages');
            }
            break;
        case 'pdf':
            appendPrintEntryFile(parts, settings.printEntryFileName);
            break;
        default:
            break;
    }
    return parts.join(' ');
}

function appendHtmlFlags(parts: string[], settings: ExportFormSettings): void {
    if (settings.runtimeMode !== 'interactive') {
        parts.push('--runtime-mode', settings.runtimeMode);
    }
    const templateId = settings.templateId.trim();
    if (templateId && templateId !== 'default') {
        parts.push('--template-id', quoteShellArg(templateId));
    }
    if (Number.isFinite(settings.maxGraphNodes) && settings.maxGraphNodes !== 120) {
        parts.push('--max-graph-nodes', String(Math.floor(settings.maxGraphNodes)));
    }
    appendPrintEntryFile(parts, settings.printEntryFileName);
    const urlBase = settings.urlBase.trim();
    if (urlBase) {
        parts.push('--url-base', quoteShellArg(urlBase));
    }
    const headerHref = settings.headerHref.trim();
    if (headerHref) {
        parts.push('--header-href', quoteShellArg(headerHref));
    }
    const headerLabel = settings.headerLabel.trim();
    if (headerLabel) {
        parts.push('--header-label', quoteShellArg(headerLabel));
    }
    appendNegatedFlag(parts, 'include-requirements-page', settings.includeRequirementsPage);
    appendNegatedFlag(parts, 'include-graph-page', settings.includeGraphPage);
    appendNegatedFlag(parts, 'include-idea-pages', settings.includeIdeaPages);
    appendNegatedFlag(parts, 'include-file-pages', settings.includeFilePages);
    appendNegatedFlag(parts, 'include-code-file-pages', settings.includeCodeFilePages);
    appendNegatedFlag(parts, 'include-folder-pages', settings.includeFolderPages);
    appendNegatedFlag(parts, 'include-cluster-pages', settings.includeClusterPages);
    appendNegatedFlag(parts, 'include-attribute-pages', settings.includeAttributePages);
    appendNegatedFlag(parts, 'include-print-pages', settings.includePrintPages);
}

function appendPrintEntryFile(parts: string[], printEntryFileName: string): void {
    const trimmed = printEntryFileName.trim();
    if (trimmed && trimmed !== 'print.html') {
        parts.push('--print-entry-file', quoteShellArg(trimmed));
    }
}

function appendNegatedFlag(parts: string[], flag: string, enabled: boolean): void {
    if (!enabled) {
        parts.push(`--no-${flag}`);
    }
}
