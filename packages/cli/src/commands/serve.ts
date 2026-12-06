/**
 * Live-reload server command for the requirement graph.
 * rq:["../../../../reqlan rq/cli/serve.rq".serve_command]
 * rq:["../../../../reqlan rq/cli/serve.rq".serve_watch]
 */
import { Command, Option } from 'clipanion';
import { resolve } from 'node:path';
import { toWorkspaceRelativePath, type ExportClusterStrategy, type ExportRuntimeMode, type ExportScope } from '@reqlan/analytical/core';
import { withAnalysisApi, resolveWorkspaceRoot } from '../runtime.js';
import { runServe, DEFAULT_SERVE_HOST, DEFAULT_SERVE_PORT, SERVE_RUNTIME_MODES, SERVE_CLUSTER_STRATEGIES, waitForShutdownSignal } from '../serve-server.js';

export class ServeCommand extends Command {
    static override paths = [['serve']];

    static override usage = Command.Usage({
        description: 'serve live-reload requirement graph.',
        details: [
            'Use $0 serve to start a server that watches file changes and renders the requirement graph.',
            'Same flags as export plus --port, --host, --no-watch, --open, --export-dir.',
            'Examples: $0 serve, $0 serve --port 3000, $0 serve --open.'
        ].join('\n'),
        examples: [
            ['Start the live-reload server', '$0 serve'],
            ['Serve on a custom port', '$0 serve --port 3000'],
            ['Serve and open the browser', '$0 serve --open']
        ]
    });

    output = Option.String('-o,--output', {
        description: 'Parent directory for the export folder (default: <cwd>/reqlan-export)'
    });
    name = Option.String('-n,--name', 'reqlan-export', {
        description: 'Export folder name (default: reqlan-export)'
    });
    file = Option.String('-f,--file', {
        description: 'Serve only the given .rq file and its local graph'
    });
    runtimeMode = Option.String('--runtime-mode', 'interactive', {
        description: 'HTML runtime mode: interactive | document | print (default: interactive)'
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
    includeFolderPages = Option.Boolean('--include-folder-pages', true, {
        description: 'Generate folder detail pages for the folder hierarchy (default: true)'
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
    cwd = Option.String('--cwd', {
        description: 'Workspace root (default: walk from cwd, or REQLAN_WORKSPACE)'
    });
    port = Option.String('--port', {
        description: `HTTP port (default: ${DEFAULT_SERVE_PORT})`
    });
    host = Option.String('--host', {
        description: `Bind address (default: ${DEFAULT_SERVE_HOST})`
    });
    noWatch = Option.Boolean('--no-watch', false, {
        description: 'Disable file watching'
    });
    noLiveReload = Option.Boolean('--no-live-reload', false, {
        description: 'Disable the SSE endpoint and the reload client injection'
    });
    exportDir = Option.String('--export-dir', {
        description: 'Mirror the static site into this directory on every rebuild'
    });
    open = Option.Boolean('--open', false, {
        description: 'Open the browser after starting the server'
    });

    async execute(): Promise<number> {
        const runtimeMode = this.runtimeMode as ExportRuntimeMode;
        if (!SERVE_RUNTIME_MODES.has(runtimeMode)) {
            this.context.stderr.write(
                `Invalid --runtime-mode "${this.runtimeMode}". Expected interactive, document, or print.\n`
            );
            return 1;
        }
        const clusterStrategy = this.clusterStrategy as ExportClusterStrategy;
        if (!SERVE_CLUSTER_STRATEGIES.has(clusterStrategy)) {
            this.context.stderr.write(
                `Invalid --cluster-strategy "${this.clusterStrategy}". Expected hybrid or deterministic.\n`
            );
            return 1;
        }

        const headerHref = this.headerHref?.trim();
        const headerLabel = this.headerLabel?.trim();
        if ((headerHref && !headerLabel) || (!headerHref && headerLabel)) {
            this.context.stderr.write(
                'Both --header-href and --header-label are required when setting a header link.\n'
            );
            return 1;
        }

        const exportName = this.name.trim() || 'reqlan-export';
        if (/[\\/]/.test(exportName)) {
            this.context.stderr.write('Export name cannot contain path separators.\n');
            return 1;
        }

        const port = this.port !== undefined ? Number.parseInt(this.port, 10) : DEFAULT_SERVE_PORT;
        if (!Number.isInteger(port) || port < 0 || port > 65535) {
            this.context.stderr.write(
                `Invalid --port "${this.port}". Expected an integer between 0 and 65535.\n`
            );
            return 1;
        }
        const host = this.host?.trim() || DEFAULT_SERVE_HOST;

        const workspaceRoot = resolveWorkspaceRoot(this.cwd);
        const outputDir = resolve(this.output?.trim() || resolve(workspaceRoot, 'reqlan-export'));
        const exportDir = this.exportDir?.trim() ? resolve(this.exportDir.trim()) : undefined;
        const scope: ExportScope = this.file ? 'currentFile' : 'workspace';
        const sourceFileUri = this.file
            ? toWorkspaceRelativePath(resolve(workspaceRoot, this.file), workspaceRoot)
            : undefined;

        try {
            await withAnalysisApi(this.cwd, async api => {
                const handle = await runServe(api, {
                    workspaceRoot,
                    outputDir,
                    exportName,
                    scope,
                    sourceFileUri,
                    runtimeMode,
                    clusterStrategy,
                    excludeSecret: this.excludeSecret,
                    excludeIgnored: this.excludeIgnored,
                    includeFolderPages: this.includeFolderPages,
                    urlBase: this.urlBase?.trim() || undefined,
                    headerLink: headerHref && headerLabel
                        ? { href: headerHref, label: headerLabel }
                        : undefined,
                    port,
                    host,
                    noWatch: this.noWatch,
                    open: this.open,
                    exportDir,
                    liveReload: !this.noLiveReload
                });
                await waitForShutdownSignal();
                await handle.close();
            });
            return 0;
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            this.context.stderr.write(`${message}\n`);
            return 1;
        }
    }
}
