/**
 * Live-reload HTTP server for the requirement graph.
 * Pages are rendered by the native engine into a dedicated on-disk cache and
 * served from files; nothing is held in memory.
 * Kept separate from the clipanion command so tests can drive it directly.
 * rq:["../../../reqlan rq/cli/serve.rq".serve]
 * rq:["../../../reqlan rq/cli/serve.rq".serve_command]
 * rq:["../../../reqlan rq/cli/serve.rq".serve_live_reload]
 * rq:["../../../reqlan rq/cli/serve.rq".serve_export_mirror]
 * rq:["../../../reqlan rq/cli/serve.rq".serve_on_demand]
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { watch, type FSWatcher } from 'node:fs';
import { createReadStream, existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { cp, mkdir, readFile, rename, rm } from 'node:fs/promises';
import { resolve, relative, dirname, basename, join, extname, isAbsolute } from 'node:path';
import type { ExportClusterStrategy, ExportRuntimeMode, ExportScope, HeadlessAnalysisApi } from '@reqlan/analytical/core';

export const SERVE_RUNTIME_MODES = new Set<ExportRuntimeMode>(['interactive', 'document', 'print']);
export const SERVE_CLUSTER_STRATEGIES = new Set<ExportClusterStrategy>(['hybrid', 'deterministic']);

export const DEFAULT_SERVE_PORT = 4444;
export const DEFAULT_SERVE_HOST = '127.0.0.1';
const WATCH_DEBOUNCE_MS = 150;

const RELOAD_CLIENT_SOURCE = [
    '(function () {',
    '  if (typeof EventSource === "undefined") { return; }',
    '  try {',
    // `route` tells the server which page this tab has open, so rebuilds can
    // re-render connected pages eagerly before the reload event arrives.
    '    var route = encodeURIComponent(location.pathname + location.search);',
    '    var source = new EventSource("/__reqlan__/events?route=" + route);',
    '    source.onmessage = function (event) {',
    '      try {',
    '        var data = JSON.parse(event.data);',
    '        if (data && data.type === "reload") { location.reload(); }',
    '      } catch (error) {}',
    '    };',
    '    source.onerror = function () {};',
    '  } catch (error) {}',
    '})();'
].join('\n');

const CONTENT_TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.map': 'application/json; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8'
};

function contentTypeFor(route: string): string {
    return CONTENT_TYPES[extname(route).toLowerCase()] ?? 'application/octet-stream';
}

function injectReloadClient(source: string): string {
    if (source.includes('/__reqlan__/reload.js')) {
        return source;
    }
    return source.replace(/<\/body>/i, '<script src="/__reqlan__/reload.js"></script></body>');
}

export interface ServeOptions {
    workspaceRoot: string;
    outputDir: string;
    exportName: string;
    scope: ExportScope;
    sourceFileUri: string | undefined;
    runtimeMode: ExportRuntimeMode;
    clusterStrategy: ExportClusterStrategy;
    excludeSecret: boolean;
    excludeIgnored: boolean;
    includeFolderPages: boolean;
    urlBase: string | undefined;
    headerLink: { href: string; label: string } | undefined;
    port: number;
    host: string;
    noWatch: boolean;
    open: boolean;
    exportDir: string | undefined;
    liveReload: boolean;
}

export interface ServeHandle {
    /** Actual port the server bound to (differs from options.port when port is 0). */
    port: number;
    /** Stop watching, drop SSE clients, and close the HTTP server. */
    close(): Promise<void>;
}

type ServeApi = Pick<HeadlessAnalysisApi, 'renderServePage' | 'primeServeSnapshot' | 'renderServePages' | 'dropServeSnapshot'> & Pick<Partial<HeadlessAnalysisApi>, 'ensureReady' | 'sync'>;

/**
 * Mirror the staged cache directory to `targetDir` via a temp sibling directory
 * and rename. Keeps the mirror byte-identical to the served cache.
 * rq:["../../../reqlan rq/cli/serve.rq".serve_export_mirror]
 */
async function mirrorSite(targetDir: string, sourceDir: string): Promise<void> {
    const parent = dirname(targetDir);
    await mkdir(parent, { recursive: true });
    const tmp = join(parent, `.${basename(targetDir)}.tmp-${process.pid}-${Date.now()}`);
    const prev = join(parent, `.${basename(targetDir)}.old-${process.pid}-${Date.now()}`);
    await rm(tmp, { recursive: true, force: true });
    await cp(sourceDir, tmp, { recursive: true });
    const hadTarget = existsSync(targetDir);
    if (hadTarget) {
        await rename(targetDir, prev);
    }
    try {
        await rename(tmp, targetDir);
    } catch (error) {
        if (hadTarget) {
            await rename(prev, targetDir);
        }
        throw error;
    }
    if (hadTarget) {
        await rm(prev, { recursive: true, force: true });
    }
}

/**
 * Map a request pathname onto a trusted cache-relative page path.
 * Returns undefined for traversal attempts; aliases `/` and directory URLs
 * onto their `index.html` pages.
 * rq:["../../../reqlan rq/cli/serve.rq".serve_on_demand]
 */
function normalizePagePath(pathname: string): string | undefined {
    if (!pathname.startsWith('/') || pathname.includes('\\')) {
        return undefined;
    }
    for (const segment of pathname.split('/')) {
        if (segment === '..' || segment === '.') {
            return undefined;
        }
    }
    if (pathname === '/') {
        return '/index.html';
    }
    if (pathname.endsWith('/')) {
        return `${pathname}index.html`;
    }
    return pathname;
}

export async function runServe(
    api: ServeApi,
    options: ServeOptions
): Promise<ServeHandle> {
    const {
        workspaceRoot,
        outputDir,
        exportName,
        scope,
        sourceFileUri,
        runtimeMode,
        clusterStrategy,
        excludeSecret,
        excludeIgnored,
        includeFolderPages,
        urlBase,
        headerLink,
        port,
        host,
        noWatch,
        open,
        exportDir,
        liveReload
    } = options;

    // Verbose startup banner (the page cache line follows, after bind)
    console.log(`[reqlan serve] workspace root: ${workspaceRoot}`);
    console.log(`[reqlan serve] scope: ${scope}${sourceFileUri ? ` (${sourceFileUri})` : ''}`);
    console.log(`[reqlan serve] runtime mode: ${runtimeMode}, cluster strategy: ${clusterStrategy}`);
    if (urlBase) {
        console.log(`[reqlan serve] url base: ${urlBase}`);
    }
    if (headerLink) {
        console.log(`[reqlan serve] header link: ${headerLink.label} -> ${headerLink.href}`);
    }
    console.log(`[reqlan serve] live reload: ${liveReload ? 'enabled (SSE /__reqlan__/events)' : 'disabled (--no-live-reload)'}`);
    console.log(`[reqlan serve] export mirror: ${exportDir ?? 'disabled'}`);

    // Serialized build queue: snapshot staging, rebuilds, and on-demand page
    // renders all go through here so cache wipes can never race a render.
    let buildQueue: Promise<void> = Promise.resolve();
    function enqueueBuild<T>(task: () => Promise<T>): Promise<T> {
        const run = buildQueue.then(task, task);
        buildQueue = run.then(() => {}, () => {});
        return run;
    }

    // State
    let server: Server | undefined;
    let watcher: FSWatcher | undefined;
    let debounceTimer: ReturnType<typeof setTimeout> | undefined;
    /** Connected live-reload clients and the page route each has open. */
    const sseClients = new Map<ServerResponse, string>();
    const ignoredRoots = [resolve(outputDir)];
    if (exportDir) {
        ignoredRoots.push(resolve(exportDir));
    }
    let snapshotReady = false;
    /** On-disk page cache; assigned after bind, keyed by the actual bound port. */
    let cacheDir: string;

    // Serve request for the staged snapshot (same request `reqlan export` uses).
    function serveRequest() {
        return {
            format: 'html' as const,
            outputDir,
            exportName,
            templateId: 'default',
            printEntryFileName: 'print.html',
            scope,
            sourceFileUri,
            includeRequirementsPage: true,
            includeGraphPage: true,
            includeIdeaPages: true,
            includeFilePages: true,
            includeCodeFilePages: true,
            includeClusterPages: true,
            includeFolderPages,
            includeAttributePages: true,
            includePrintPages: true,
            excludeSecretFiles: excludeSecret,
            excludeIgnoredFiles: excludeIgnored,
            urlBase,
            headerLink,
            runtimeMode,
            clusterStrategy
        };
    }

    /** Stage a fresh export snapshot from the current index state. */
    async function stageSnapshot(): Promise<void> {
        // First call runs the initial sync; later calls no-op, so the
        // incremental sync below is what makes watch rebuilds see edits.
        await api.ensureReady?.(false);
        await api.sync?.(false);
        await api.dropServeSnapshot();
        await api.primeServeSnapshot(serveRequest());
        snapshotReady = true;
    }

    /** Copy the staged cache to the export mirror. Failures are logged, not fatal. */
    async function mirror(): Promise<void> {
        if (!exportDir) {
            return;
        }
        try {
            const pages = await api.renderServePages(cacheDir);
            await mirrorSite(exportDir, cacheDir);
            console.log(`[reqlan serve] mirrored ${pages} pages to ${exportDir}`);
        } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            console.error(`[reqlan serve] export mirror failed (serving from cache): ${msg}`);
        }
    }

    /** Re-render the page each connected client currently has open. */
    async function renderOpenPages(): Promise<void> {
        const routes = new Set<string>();
        for (const route of sseClients.values()) {
            const normalized = normalizePagePath(route);
            if (normalized) {
                routes.add(normalized);
            }
        }
        for (const route of routes) {
            await api.renderServePage(cacheDir, route).catch(() => false);
        }
    }

    // Broadcast SSE reload event to all connected clients
    function broadcastReload(): void {
        if (!liveReload) {
            return;
        }
        const payload = `data: ${JSON.stringify({ type: 'reload', timestamp: Date.now() })}\n\n`;
        for (const [client] of sseClients) {
            try {
                client.write(payload);
            } catch {
                sseClients.delete(client);
            }
        }
    }

    server = createServer((req: IncomingMessage, res: ServerResponse): void => {
        let url: URL;
        try {
            url = new URL(req.url ?? '/', `http://localhost:${port}`);
        } catch {
            res.writeHead(400).end('Bad Request');
            return;
        }
        let pathname = url.pathname;

        // Strip urlBase prefix if present
        if (urlBase) {
            const base = urlBase.replace(/\/+$/, '');
            if (pathname === base || pathname.startsWith(base + '/')) {
                pathname = pathname === base ? '/' : pathname.slice(base.length) || '/';
            }
        }

        // SSE endpoint; the `route` query names the page this client has open.
        if (pathname === '/__reqlan__/events') {
            if (!liveReload || req.method !== 'GET') {
                res.writeHead(404).end('Not Found');
                return;
            }
            res.writeHead(200, {
                'Content-Type': 'text/event-stream',
                'Cache-Control': 'no-cache',
                Connection: 'keep-alive',
                'Access-Control-Allow-Origin': '*'
            });
            res.write(`data: ${JSON.stringify({ type: 'ready' })}\n\n`);
            sseClients.set(res, url.searchParams.get('route') ?? '');
            req.on('close', () => sseClients.delete(res));
            return;
        }

        // Reload client script
        if (pathname === '/__reqlan__/reload.js') {
            if (!liveReload || req.method !== 'GET') {
                res.writeHead(404).end('Not Found');
                return;
            }
            res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
            res.end(RELOAD_CLIENT_SOURCE);
            return;
        }

        // Serve static pages from the cache, rendering on demand when missing.
        const pagePath = normalizePagePath(pathname);
        if (!pagePath) {
            res.writeHead(400).end('Bad Request');
            return;
        }
        const cacheFile = join(cacheDir, pagePath.slice(1));
        const isHtml = pagePath.endsWith('.html');
        const respond = async (): Promise<void> => {
            if (!snapshotReady) {
                res.writeHead(503, { 'Retry-After': '1' });
                res.end('export snapshot is staging; retry shortly');
                return;
            }
            if (!existsSync(cacheFile)) {
                const rendered = await enqueueBuild(() =>
                    api.renderServePage(cacheDir, pagePath).catch(() => false)
                );
                if (!rendered) {
                    res.writeHead(404).end('Not Found');
                    return;
                }
            }
            if (isHtml && liveReload && runtimeMode === 'interactive') {
                // Only HTML pages are decoded in this process (they are small);
                // the live-reload client is injected at read time.
                const body = await readFile(cacheFile, 'utf8');
                res.writeHead(200, { 'Content-Type': contentTypeFor(pagePath) });
                res.end(injectReloadClient(body));
                return;
            }
            res.writeHead(200, { 'Content-Type': contentTypeFor(pagePath) });
            createReadStream(cacheFile).pipe(res);
        };
        respond().catch(error => {
            const msg = error instanceof Error ? error.message : String(error);
            if (!res.headersSent) {
                res.writeHead(500).end(`serve error: ${msg}`);
            } else {
                res.destroy();
            }
        });
    });

    // Start server
    await new Promise<void>((resolveListen, rejectListen) => {
        if (!server) {
            rejectListen(new Error('Server not created'));
            return;
        }
        if (typeof server.once === 'function') {
            server.once('error', rejectListen);
        }
        server.listen(port, host, () => resolveListen());
    });
    const address = server.address();
    const actualPort = typeof address === 'object' && address ? address.port : port;
    console.log(`[reqlan serve] listening on http://${host}:${actualPort}/`);

    // On-disk page cache: the served site lives here, rendered by the native
    // engine on demand. JS never holds page bytes. Keyed by the actual bound
    // port so concurrent serve sessions on the same workspace never share (and
    // wipe) each other's rendered pages; port 0 binds an ephemeral port, so the
    // dir must be named after the bound port, not the requested one.
    // rq:["../../../reqlan rq/cli/serve.rq".serve_on_demand]
    cacheDir = resolve(workspaceRoot, '.reqlan', 'serve-cache', `${exportName}-${actualPort}`);
    ignoredRoots.push(cacheDir);
    console.log(`[reqlan serve] page cache: ${cacheDir}`);

    // Wipe any stale cache from a previous run on this port before staging.
    await rm(cacheDir, { recursive: true, force: true });

    // Startup: bind the HTTP listener immediately; stage the snapshot in the
    // background. Requests before the snapshot is ready get 503 (Retry-After).
    // rq:["../../../reqlan rq/cli/serve.rq".serve_on_demand]
    console.log('[reqlan serve] staging export snapshot in background...');
    enqueueBuild(async () => {
        const started = Date.now();
        try {
            await stageSnapshot();
            await mirror();
            console.log(`[reqlan serve] snapshot staged in ${Date.now() - started}ms`);
        } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            console.error(`[reqlan serve] snapshot staging failed: ${msg}`);
        }
    });

    // File watcher
    if (!noWatch) {
        console.log(`[reqlan serve] watching: ${workspaceRoot} (debounce ${WATCH_DEBOUNCE_MS}ms)`);
        watcher = watch(workspaceRoot, { recursive: true }, (eventType, filename) => {
            if (!filename) {
                return;
            }
            const absolutePath = resolve(workspaceRoot, filename);
            // Skip changes inside ignored roots (cache, export dir, mirror dir) to avoid rebuild loops
            for (const root of ignoredRoots) {
                const rel = relative(root, absolutePath);
                if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) {
                    return;
                }
            }
            // Only react to requirement sources and ignore-config files; the
            // ideas index and serve cache live under .reqlan and must not loop.
            if (!filename.endsWith('.rq') && !filename.endsWith('.rqignore')) {
                return;
            }
            if (debounceTimer) {
                clearTimeout(debounceTimer);
            }
            debounceTimer = setTimeout(() => {
                enqueueBuild(async () => {
                    try {
                        const started = Date.now();
                        await stageSnapshot();
                        // Invalidate the whole cache: a global-snapshot rebuild
                        // can change any page, so precise closure is not
                        // computable. Pages render on demand; connected pages
                        // re-render eagerly so their reload lands on fresh bytes.
                        await rm(cacheDir, { recursive: true, force: true });
                        await renderOpenPages();
                        await mirror();
                        console.log(`[reqlan serve] rebuilt in ${Date.now() - started}ms (${sseClients.size} connected page(s) re-rendered); reload sent to ${sseClients.size} client(s)`);
                        broadcastReload();
                    } catch (error) {
                        const msg = error instanceof Error ? error.message : String(error);
                        console.error(`[reqlan serve] Rebuild failed: ${msg}`);
                    }
                });
            }, WATCH_DEBOUNCE_MS);
        });
    } else {
        console.log('[reqlan serve] watching: disabled (--no-watch)');
    }
    console.log('[reqlan serve] ready - press Ctrl-C to stop');

    // Open browser if requested
    if (open) {
        const url = `http://${host === '0.0.0.0' ? 'localhost' : host}:${actualPort}`;
        const command = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
        const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
        execFile(command, args, () => {});
    }

    const close = async (): Promise<void> => {
        if (debounceTimer) {
            clearTimeout(debounceTimer);
            debounceTimer = undefined;
        }
        if (watcher) {
            watcher.close();
            watcher = undefined;
        }
        for (const [client] of sseClients) {
            try {
                client.end();
            } catch {
                // already closed
            }
        }
        sseClients.clear();
        if (server) {
            await new Promise<void>(resolveClose => server?.close(() => resolveClose()));
            server = undefined;
        }
    };

    return { port: actualPort, close };
}


/** Resolve once on SIGTERM or SIGINT; removes the listeners afterwards. */
export function waitForShutdownSignal(): Promise<void> {
    return new Promise<void>(resolveSignal => {
        const onSignal = (): void => {
            process.off('SIGTERM', onSignal);
            process.off('SIGINT', onSignal);
            resolveSignal();
        };
        process.on('SIGTERM', onSignal);
        process.on('SIGINT', onSignal);
    });
}
