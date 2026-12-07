/**
 * rq:["../../../../reqlan rq/cli/cli_package.rq".commands]
 * rq:["../../../../reqlan rq/core_analysis/export.rq".export_pipeline]
 * rq:["../../../../reqlan rq/extension/export/export.rq".cli_command_preview]
 * rq:["../../../../reqlan rq/core_analysis/search_filters.rq".search_filter_help]
 */
import { Command, Option } from 'clipanion';
import { resolve } from 'node:path';
import {
    toWorkspaceRelativePath,
    type ExportClusterStrategy,
    type ExportRuntimeMode,
    type ExportScope,
    type HeadlessAnalysisApi
} from '@reqlan/analytical/core';
import { withAnalysisApi, resolveWorkspaceRoot } from '../runtime.js';
import { emit } from '../output.js';

const RUNTIME_MODES = new Set<ExportRuntimeMode>(['interactive', 'document', 'print']);
const CLUSTER_STRATEGIES = new Set<ExportClusterStrategy>(['hybrid', 'deterministic']);

type ExportFormatName = 'html' | 'markdown' | 'json' | 'csv' | 'pdf';
type ExportRequestInput = Parameters<HeadlessAnalysisApi['exportHtml']>[0];
type ExportResultLike = Awaited<ReturnType<HeadlessAnalysisApi['exportHtml']>>;

function formatDoneMessage(format: ExportFormatName, result: ExportResultLike): string {
    switch (format) {
        case 'pdf':
            return `Prepared printable HTML at ${result.printFilePath}. Use your browser’s Print → Save as PDF to finish.`;
        case 'markdown':
            return `Exported markdown to ${result.outputDir}`;
        case 'json':
            return `Exported JSON to ${result.indexFilePath}`;
        case 'csv':
            return `Exported CSV to ${result.outputDir}`;
        default:
            return `Exported HTML site to ${result.outputDir}`;
    }
}

abstract class ExportBaseCommand extends Command {
    abstract readonly format: ExportFormatName;

    output = Option.String('-o,--output', {
        description: 'Parent directory for the export folder (default: <cwd>/reqlan-export)'
    });
    name = Option.String('-n,--name', 'reqlan-export', {
        description: 'Export folder name (default: reqlan-export)'
    });
    file = Option.String('-f,--file', {
        description: 'Export only the given .rq file and its local graph'
    });
    clusterStrategy = Option.String('--cluster-strategy', 'hybrid', {
        description: 'Cluster strategy: hybrid | deterministic (default: hybrid)'
    });
    excludeSecret = Option.Boolean('--exclude-secret', false, {
        description: 'Omit ideas hosted in *.secret.rq files'
    });
    excludeIgnored = Option.Boolean('--exclude-ignored', false, {
        description: 'Omit ideas hosted in paths matched by .reqlan/.rqignore'
    });
    filter = Option.String('--filter', {
        description: 'Keep ideas that match search filters, e.g. "has:todo -status:done" (see `reqlan search --help`)'
    });
    cwd = Option.String('--cwd', {
        description: 'Workspace root (default: walk from cwd, or REQLAN_WORKSPACE)'
    });
    json = Option.Boolean('--json', false, {
        description: 'Emit machine-readable JSON with export paths'
    });

    /** Format-specific request fields. Common fields are filled by `buildRequest`. */
    protected abstract formatFields(): Partial<ExportRequestInput>;

    /** Format-specific validation; return an error message to abort. */
    protected validate(): string | undefined {
        return undefined;
    }

    private resolveClusterStrategy(): ExportClusterStrategy | undefined {
        const clusterStrategy = this.clusterStrategy as ExportClusterStrategy;
        if (!CLUSTER_STRATEGIES.has(clusterStrategy)) {
            this.context.stderr.write(
                `Invalid --cluster-strategy "${this.clusterStrategy}". Expected hybrid or deterministic.\n`
            );
            return undefined;
        }
        return clusterStrategy;
    }

    async execute(): Promise<number> {
        const clusterStrategy = this.resolveClusterStrategy();
        if (!clusterStrategy) {
            return 1;
        }

        const validationError = this.validate();
        if (validationError) {
            this.context.stderr.write(`${validationError}\n`);
            return 1;
        }

        const exportName = this.name.trim() || 'reqlan-export';
        if (/[\\/]/.test(exportName)) {
            this.context.stderr.write('Export name cannot contain path separators.\n');
            return 1;
        }

        const workspaceRoot = resolveWorkspaceRoot(this.cwd);
        const outputDir = resolve(this.output?.trim() || resolve(workspaceRoot, 'reqlan-export'));
        const scope: ExportScope = this.file ? 'currentFile' : 'workspace';
        const sourceFileUri = this.file
            ? toWorkspaceRelativePath(resolve(workspaceRoot, this.file), workspaceRoot)
            : undefined;

        const request: ExportRequestInput = {
            format: this.format,
            outputDir,
            exportName,
            workspaceRoot,
            templateId: 'default',
            scope,
            sourceFileUri,
            includeRequirementsPage: true,
            includeGraphPage: true,
            printEntryFileName: 'print.html',
            maxGraphNodes: 120,
            clusterStrategy,
            includeIdeaPages: true,
            includeFilePages: true,
            includeCodeFilePages: true,
            includeClusterPages: true,
            includeFolderPages: true,
            includeAttributePages: true,
            includePrintPages: true,
            excludeSecretFiles: this.excludeSecret,
            excludeIgnoredFiles: this.excludeIgnored,
            filter: this.filter?.trim() || undefined,
            ...this.formatFields()
        };

        try {
            await withAnalysisApi(this.cwd, async api => {
                const result = await this.callApi(api, request);
                if (this.json) {
                    emit({
                        outputDir: result.outputDir,
                        indexFilePath: result.indexFilePath,
                        printFilePath: result.printFilePath,
                        graphFilePath: result.graphFilePath,
                        dataFilePath: result.dataFilePath
                    }, true);
                    return;
                }
                emit(formatDoneMessage(this.format, result), false);
            });
            return 0;
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            this.context.stderr.write(`${message}\n`);
            return 1;
        }
    }

    private callApi(
        api: HeadlessAnalysisApi,
        request: ExportRequestInput
    ): Promise<ExportResultLike> {
        switch (this.format) {
            case 'markdown':
                return api.exportMarkdown(request);
            case 'json':
                return api.exportJson(request);
            case 'csv':
                return api.exportCsv(request);
            default:
                // html and pdf both render through the HTML writer; pdf forces print mode.
                return api.exportHtml(request);
        }
    }
}

/** Shared lean (document) fields for markdown / json / csv. Mirrors the export form. */
function leanFields(includeIdeaPages: boolean): Partial<ExportRequestInput> {
    return {
        runtimeMode: 'document',
        includeRequirementsPage: false,
        includeGraphPage: false,
        includeIdeaPages,
        includeFilePages: false,
        includeCodeFilePages: false,
        includeClusterPages: false,
        includeAttributePages: false,
        includePrintPages: false,
        urlBase: undefined,
        headerLink: undefined
    };
}

export class ExportHtmlCommand extends ExportBaseCommand {
    override readonly format = 'html';

    static override paths = [['export'], ['export', 'html']];

    static override usage = Command.Usage({
        description: 'Export the requirement graph as a multi-file static HTML site.',
        details: `
            Writes an HTML export under <output>/<name>/.
            Use --exclude-secret to omit *.secret.rq files from the export.
            Use --exclude-ignored to omit paths matched by .reqlan/.rqignore.
            Negate any --include-*-page flag with --no-include-*-page to skip that page family.
        `,
        examples: [
            ['Workspace HTML export', '$0 export --output ./reqlan-export --name workspace'],
            ['Public non-secret graph', '$0 export html --exclude-secret --output ./out --name spec'],
            ['Only open work', '$0 export html --filter "has:todo -status:done" --output ./out --name todo'],
            [
                'Site embed with mount + home link',
                '$0 export html --exclude-secret --url-base /spec --header-href / --header-label reqlan --output ./out --name spec'
            ],
            ['Current-file scope', '$0 export --file ./reqlan\\ rq/cli/cli_package.rq --output ./tmp']
        ]
    });

    runtimeMode = Option.String('--runtime-mode', 'interactive', {
        description: 'HTML runtime mode: interactive | document | print (default: interactive)'
    });
    templateId = Option.String('--template-id', 'default', {
        description: 'Export template id (default: default)'
    });
    maxGraphNodes = Option.String('--max-graph-nodes', {
        description: 'Max neighbourhood graph nodes (default: 120)'
    });
    printEntryFile = Option.String('--print-entry-file', {
        description: 'Print entry file name (default: print.html)'
    });
    includeRequirementsPage = Option.Boolean('--include-requirements-page', true, {
        description: 'Generate the requirements overview page (default: true)'
    });
    includeGraphPage = Option.Boolean('--include-graph-page', true, {
        description: 'Generate the graph page (default: true)'
    });
    includeIdeaPages = Option.Boolean('--include-idea-pages', true, {
        description: 'Generate per-idea pages (default: true)'
    });
    includeFilePages = Option.Boolean('--include-file-pages', true, {
        description: 'Generate requirement file pages (default: true)'
    });
    includeCodeFilePages = Option.Boolean('--include-code-file-pages', true, {
        description: 'Generate code file pages (default: true)'
    });
    includeFolderPages = Option.Boolean('--include-folder-pages', true, {
        description: 'Generate folder detail pages for the folder hierarchy (default: true)'
    });
    includeClusterPages = Option.Boolean('--include-cluster-pages', true, {
        description: 'Generate cluster pages (default: true)'
    });
    includeAttributePages = Option.Boolean('--include-attribute-pages', true, {
        description: 'Generate attribute pages (default: true)'
    });
    includePrintPages = Option.Boolean('--include-print-pages', true, {
        description: 'Generate print pages (default: true)'
    });
    urlBase = Option.String('--url-base', {
        description: 'Absolute URL prefix for the export mount (e.g. /spec or /reqlan/spec)'
    });
    headerHref = Option.String('--header-href', {
        description: 'Optional topbar link href back to a parent site'
    });
    headerLabel = Option.String('--header-label', {
        description: 'Optional topbar link label (requires --header-href)'
    });

    protected override validate(): string | undefined {
        const runtimeMode = this.runtimeMode as ExportRuntimeMode;
        if (!RUNTIME_MODES.has(runtimeMode)) {
            return `Invalid --runtime-mode "${this.runtimeMode}". Expected interactive, document, or print.`;
        }
        const headerHref = this.headerHref?.trim();
        const headerLabel = this.headerLabel?.trim();
        if ((headerHref && !headerLabel) || (!headerHref && headerLabel)) {
            return 'Both --header-href and --header-label are required when setting a header link.';
        }
        if (this.maxGraphNodes !== undefined) {
            const value = Number.parseInt(this.maxGraphNodes, 10);
            if (!Number.isFinite(value) || value < 1) {
                return `Invalid --max-graph-nodes "${this.maxGraphNodes}". Expected a positive integer.`;
            }
        }
        return undefined;
    }

    protected override formatFields(): Partial<ExportRequestInput> {
        const runtimeMode = this.runtimeMode as ExportRuntimeMode;
        const headerHref = this.headerHref?.trim();
        const headerLabel = this.headerLabel?.trim();
        const maxGraphNodes = this.maxGraphNodes !== undefined
            ? Number.parseInt(this.maxGraphNodes, 10)
            : 120;
        return {
            runtimeMode,
            templateId: this.templateId.trim() || 'default',
            maxGraphNodes,
            printEntryFileName: this.printEntryFile?.trim() || 'print.html',
            includeRequirementsPage: this.includeRequirementsPage,
            includeGraphPage: this.includeGraphPage,
            includeIdeaPages: this.includeIdeaPages,
            includeFilePages: this.includeFilePages,
            includeCodeFilePages: this.includeCodeFilePages,
            includeFolderPages: this.includeFolderPages,
            includeClusterPages: this.includeClusterPages,
            includeAttributePages: this.includeAttributePages,
            includePrintPages: this.includePrintPages,
            urlBase: this.urlBase?.trim() || undefined,
            headerLink: headerHref && headerLabel
                ? { href: headerHref, label: headerLabel }
                : undefined
        };
    }
}

export class ExportMarkdownCommand extends ExportBaseCommand {
    override readonly format = 'markdown';

    static override paths = [['export', 'markdown']];

    static override usage = Command.Usage({
        description: 'Export the requirement graph as markdown (README index plus idea pages).',
        details: `
            Writes README.md with an idea index under <output>/<name>/.
            With --include-idea-pages (default), each idea also gets its own .md file under ideas/.
            Use --exclude-secret to omit *.secret.rq files from the export.
            Use --exclude-ignored to omit paths matched by .reqlan/.rqignore.
        `,
        examples: [
            ['Workspace markdown export', '$0 export markdown --output ./docs --name spec'],
            ['Inline ideas in README', '$0 export markdown --no-include-idea-pages --output ./docs --name spec']
        ]
    });

    includeIdeaPages = Option.Boolean('--include-idea-pages', true, {
        description: 'Write per-idea markdown files under ideas/ (default: true)'
    });

    protected override formatFields(): Partial<ExportRequestInput> {
        return leanFields(this.includeIdeaPages);
    }
}

export class ExportJsonCommand extends ExportBaseCommand {
    override readonly format = 'json';

    static override paths = [['export', 'json']];

    static override usage = Command.Usage({
        description: 'Export the requirement graph as structured JSON.',
        details: `
            Writes export.json with ideas, files, clusters, attributes, and references
            under <output>/<name>/.
            Use --exclude-secret to omit *.secret.rq files from the export.
            Use --exclude-ignored to omit paths matched by .reqlan/.rqignore.
        `,
        examples: [
            ['Workspace JSON export', '$0 export json --output ./out --name spec']
        ]
    });

    protected override formatFields(): Partial<ExportRequestInput> {
        return leanFields(false);
    }
}

export class ExportCsvCommand extends ExportBaseCommand {
    override readonly format = 'csv';

    static override paths = [['export', 'csv']];

    static override usage = Command.Usage({
        description: 'Export ideas and references as CSV tables.',
        details: `
            Writes ideas.csv (tags and attributes as columns) and references.csv
            under <output>/<name>/.
            Use --exclude-secret to omit *.secret.rq files from the export.
            Use --exclude-ignored to omit paths matched by .reqlan/.rqignore.
        `,
        examples: [
            ['Workspace CSV export', '$0 export csv --output ./out --name spec']
        ]
    });

    protected override formatFields(): Partial<ExportRequestInput> {
        return leanFields(false);
    }
}

export class ExportPdfCommand extends ExportBaseCommand {
    override readonly format = 'pdf';

    static override paths = [['export', 'pdf']];

    static override usage = Command.Usage({
        description: 'Prepare a print-oriented HTML report to save as PDF.',
        details: `
            Builds a print-mode HTML report under <output>/<name>/ and prints its path.
            Open the file in a browser and use Print → Save as PDF to finish.
            Use --exclude-secret to omit *.secret.rq files from the export.
            Use --exclude-ignored to omit paths matched by .reqlan/.rqignore.
        `,
        examples: [
            ['Workspace PDF report', '$0 export pdf --output ./out --name spec']
        ]
    });

    printEntryFile = Option.String('--print-entry-file', {
        description: 'Print entry file name (default: print.html)'
    });

    protected override formatFields(): Partial<ExportRequestInput> {
        return {
            format: 'pdf',
            runtimeMode: 'print',
            printEntryFileName: this.printEntryFile?.trim() || 'print.html',
            includeRequirementsPage: false,
            includeGraphPage: false,
            includeIdeaPages: false,
            includeFilePages: false,
            includeCodeFilePages: false,
            includeClusterPages: false,
            includeAttributePages: false,
            includePrintPages: true,
            urlBase: undefined,
            headerLink: undefined
        };
    }
}

/** Backwards-compatible alias for the default HTML export command. */
export { ExportHtmlCommand as ExportCommand };
