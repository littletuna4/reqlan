/**
 * rq:["../../../reqlan rq/cli/serve.rq".serve]
 * rq:["../../../reqlan rq/cli/serve.rq".serve_command]
 * rq:["../../../reqlan rq/cli/serve.rq".serve_watch]
 * rq:["../../../reqlan rq/cli/serve.rq".serve_render_parity]
 * rq:["../../../reqlan rq/cli/serve.rq".serve_live_reload]
 * rq:["../../../reqlan rq/cli/serve.rq".serve_export_mirror]
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as http from 'node:http';
import { nativeEngineAvailable, resetNativeEngineCache } from '@reqlan/analytical';
import { withAnalysisApi } from '../src/runtime.js';
import { runServe, type ServeOptions } from '../src/serve-server.js';

const cliRoot = resolveCliRoot();
const cliBin = join(cliRoot, 'bin/cli.js');

function resolveCliRoot(): string {
    return dirname(dirname(fileURLToPath(import.meta.url)));
}

const FIXTURE_INITIAL = 'alpha {\n    root\n    see [beta]\n}\n\nbeta {\n    neighbour\n}\n';
const FIXTURE_UPDATED = `${FIXTURE_INITIAL}\ngamma {\n    see [alpha]\n}\n`;

function collectFiles(dir: string): Map<string, string> {
    const result = new Map<string, string>();
    function walk(current: string): void {
        for (const entry of readdirSync(current, { withFileTypes: true })) {
            const full = join(current, entry.name);
            if (entry.isDirectory()) {
                walk(full);
            } else {
                const rel = relative(dir, full).split('\\').join('/');
                result.set('/' + rel, readFileSync(full, 'utf8'));
            }
        }
    }
    walk(dir);
    return result;
}

function baseRequest(outputDir: string, exportName: string) {
    return {
        format: 'html' as const,
        outputDir,
        exportName,
        templateId: 'default',
        printEntryFileName: 'print.html',
        scope: 'workspace' as const,
        sourceFileUri: undefined,
        includeRequirementsPage: true,
        includeGraphPage: true,
        runtimeMode: 'interactive' as const,
        clusterStrategy: 'hybrid' as const,
        includeIdeaPages: true,
        includeFilePages: true,
        includeCodeFilePages: true,
        includeClusterPages: true,
        includeFolderPages: true,
        includeAttributePages: true,
        includePrintPages: true,
        excludeSecretFiles: false,
        excludeIgnoredFiles: false,
        urlBase: undefined,
        headerLink: undefined
    };
}

function serveOptions(root: string, overrides: Partial<ServeOptions> = {}): ServeOptions {
    return {
        workspaceRoot: root,
        outputDir: join(root, 'out'),
        exportName: 'site',
        scope: 'workspace',
        sourceFileUri: undefined,
        runtimeMode: 'interactive',
        clusterStrategy: 'hybrid',
        excludeSecret: false,
        excludeIgnored: false,
        includeFolderPages: true,
        urlBase: undefined,
        headerLink: undefined,
        port: 0,
        host: '127.0.0.1',
        noWatch: true,
        open: false,
        exportDir: undefined,
        liveReload: true,
        ...overrides
    };
}

/**
 * `generatedAt` is the wall-clock second at snapshot build time, so two
 * separately built snapshots always differ in that field. Normalize it for
 * byte comparisons ([serve_render_parity] covers content bytes).
 */
function normalizeTimestamp(body: string): string {
    return body.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z/g, '<generated-at>');
}

async function httpGet(url: string): Promise<{ status: number; contentType: string | null; body: string }> {
    const res = await fetch(url);
    return {
        status: res.status,
        contentType: res.headers.get('content-type'),
        body: await res.text()
    };
}

async function waitFor(predicate: () => Promise<boolean> | boolean, timeoutMs = 10_000, intervalMs = 100): Promise<void> {
    const start = Date.now();
    for (;;) {
        if (await predicate()) {
            return;
        }
        if (Date.now() - start > timeoutMs) {
            throw new Error('waitFor: timed out');
        }
        await new Promise(resolve => setTimeout(resolve, intervalMs));
    }
}

/**
 * Wait until the background snapshot staging has finished and the server
 * responds to page requests (the listener binds before staging completes).
 */
async function waitForReady(base: string): Promise<void> {
    await waitFor(async () => (await httpGet(`${base}/`)).status === 200);
}

function sseReloadOnce(url: string, timeoutMs = 10_000): Promise<string> {
    return new Promise<string>((resolvePromise, reject) => {
        let data = '';
        const req = http.get(url, res => {
            res.setEncoding('utf8');
            res.on('data', (chunk: string) => {
                data += chunk;
                if (data.includes('"reload"')) {
                    req.destroy();
                    resolvePromise(data);
                }
            });
        });
        req.setTimeout(timeoutMs, () => {
            req.destroy();
            resolvePromise(data);
        });
        req.on('error', () => resolvePromise(data));
    });
}

describe('reqlan serve', () => {
    let root: string;

    beforeEach(() => {
        resetNativeEngineCache();
        root = mkdtempSync(join(tmpdir(), 'reqlan-serve-'));
        mkdirSync(join(root, '.reqlan'));
        mkdirSync(join(root, '.git'));
        writeFileSync(join(root, 'graph.rq'), FIXTURE_INITIAL);
    });

    afterEach(() => {
        rmSync(root, { recursive: true, force: true });
    });

    it('live server matches export output byte for byte', { timeout: 60_000 }, async () => {
        if (!nativeEngineAvailable()) {
            return;
        }
        const outputDir = join(root, 'out');
        await withAnalysisApi(root, async api => {
            await api.exportHtml(baseRequest(outputDir, 'site'));
            const reference = collectFiles(join(outputDir, 'site'));
            // Live reload off: no client injection, so served bytes are the
            // exact export bytes ([serve_render_parity]).
            const handle = await runServe(api, serveOptions(root, { liveReload: false }));
            try {
                const base = `http://127.0.0.1:${handle.port}`;
                await waitForReady(base);
                for (const [route, body] of reference) {
                    const res = await httpGet(`${base}${route}`);
                    expect(res.status, route).toBe(200);
                    expect(normalizeTimestamp(res.body), route).toBe(normalizeTimestamp(body));
                }
            } finally {
                await handle.close();
            }
        });
    });

    it('serve starts and serves index.html at root', { timeout: 60_000 }, async () => {
        if (!nativeEngineAvailable()) {
            return;
        }
        const outputDir = join(root, 'out');
        await withAnalysisApi(root, async api => {
            // The reference export must use the same runtime mode as the serve.
            await api.exportHtml({ ...baseRequest(outputDir, 'site'), runtimeMode: 'document' });
            const handle = await runServe(api, serveOptions(root, { runtimeMode: 'document' }));
            try {
                const base = `http://127.0.0.1:${handle.port}`;
                await waitForReady(base);
                const index = await httpGet(`${base}/`);
                expect(index.status).toBe(200);
                expect(index.contentType).toContain('text/html');
                expect(normalizeTimestamp(index.body)).toBe(normalizeTimestamp(readFileSync(join(outputDir, 'site', 'index.html'), 'utf8')));

                const asset = await httpGet(`${base}/assets/app.js`);
                expect(asset.status).toBe(200);
                expect(asset.body).toBe(readFileSync(join(outputDir, 'site', 'assets', 'app.js'), 'utf8'));

                const missing = await httpGet(`${base}/no-such-page.html`);
                expect(missing.status).toBe(404);
            } finally {
                await handle.close();
            }
        });
    });

    it('live reload client injected in interactive mode only', { timeout: 60_000 }, async () => {
        if (!nativeEngineAvailable()) {
            return;
        }
        const outputDir = join(root, 'out');
        await withAnalysisApi(root, async api => {
            await api.exportHtml(baseRequest(outputDir, 'site'));
        });
        const file = () => readFileSync(join(outputDir, 'site', 'index.html'), 'utf8');

        // Interactive: injected before </body>.
        await withAnalysisApi(root, async api => {
            const handle = await runServe(api, serveOptions(root, { runtimeMode: 'interactive' }));
            try {
                const base = `http://127.0.0.1:${handle.port}`;
                await waitForReady(base);
                const res = await httpGet(`${base}/`);
                expect(res.body).toContain('/__reqlan__/reload.js');
                expect(normalizeTimestamp(res.body)).toBe(normalizeTimestamp(file().replace(/<\/body>/i, '<script src="/__reqlan__/reload.js"></script></body>')));
                const client = await httpGet(`${base}/__reqlan__/reload.js`);
                expect(client.status).toBe(200);
                expect(client.body).toContain('EventSource');
            } finally {
                await handle.close();
            }
        });

        // Document: byte-for-byte, no injection.
        await withAnalysisApi(root, async api => {
            await api.exportHtml({ ...baseRequest(outputDir, 'site'), runtimeMode: 'document' });
            const handle = await runServe(api, serveOptions(root, { runtimeMode: 'document' }));
            try {
                const base = `http://127.0.0.1:${handle.port}`;
                await waitForReady(base);
                const res = await httpGet(`${base}/`);
                expect(normalizeTimestamp(res.body)).toBe(normalizeTimestamp(file()));
                expect(res.body).not.toContain('/__reqlan__/reload.js');
            } finally {
                await handle.close();
            }
        });

        // Live reload disabled: SSE and reload.js both 404.
        await withAnalysisApi(root, async api => {
            const handle = await runServe(api, serveOptions(root, { liveReload: false }));
            try {
                const base = `http://127.0.0.1:${handle.port}`;
                await waitForReady(base);
                expect((await httpGet(`${base}/__reqlan__/reload.js`)).status).toBe(404);
                expect((await httpGet(`${base}/__reqlan__/events`)).status).toBe(404);
                expect((await httpGet(`${base}/`)).body).not.toContain('/__reqlan__/reload.js');
            } finally {
                await handle.close();
            }
        });
    });

    it('sse endpoint streams reload events', { timeout: 60_000 }, async () => {
        if (!nativeEngineAvailable()) {
            return;
        }
        await withAnalysisApi(root, async api => {
            const handle = await runServe(api, serveOptions(root, { noWatch: false }));
            try {
                const base = `http://127.0.0.1:${handle.port}`;
                await waitForReady(base);
                const reload = sseReloadOnce(`${base}/__reqlan__/events`);
                // Give the SSE connection a moment to register before mutating.
                await new Promise(resolve => setTimeout(resolve, 200));
                writeFileSync(join(root, 'graph.rq'), FIXTURE_UPDATED);
                const data = await reload;
                expect(data).toContain('"ready"');
                expect(data).toContain('"reload"');
            } finally {
                await handle.close();
            }
        });
    });

    it('serve command starts server and watches base', { timeout: 60_000 }, async () => {
        if (!nativeEngineAvailable()) {
            return;
        }
        await withAnalysisApi(root, async api => {
            const handle = await runServe(api, serveOptions(root, { noWatch: false }));
            try {
                const base = `http://127.0.0.1:${handle.port}`;
                await waitForReady(base);
                writeFileSync(join(root, 'graph.rq'), FIXTURE_UPDATED);
                await waitFor(async () => {
                    const res = await httpGet(`${base}/data/export.json`);
                    return res.status === 200 && res.body.includes('"gamma"');
                }, 15_000);
            } finally {
                await handle.close();
            }
        });
    });

    it('serve respects url-base and header-link', { timeout: 60_000 }, async () => {
        if (!nativeEngineAvailable()) {
            return;
        }
        await withAnalysisApi(root, async api => {
            const handle = await runServe(api, serveOptions(root, {
                urlBase: '/spec',
                headerLink: { href: 'https://example.com', label: 'Example' }
            }));
            try {
                const base = `http://127.0.0.1:${handle.port}`;
                await waitForReady(base);
                const res = await httpGet(`${base}/spec/`);
                expect(res.status).toBe(200);
                expect(res.body).toContain('/spec/');
                expect(res.body).toContain('href="https://example.com"');
                expect(res.body).toContain('>Example</a>');
            } finally {
                await handle.close();
            }
        });
    });

    it('export dir mirror matches export command', { timeout: 60_000 }, async () => {
        if (!nativeEngineAvailable()) {
            return;
        }
        const outputDir = join(root, 'out');
        const mirror = join(root, 'mirror');
        await withAnalysisApi(root, async api => {
            await api.exportHtml(baseRequest(outputDir, 'site'));
            const reference = collectFiles(join(outputDir, 'site'));
            const handle = await runServe(api, serveOptions(root, { exportDir: mirror }));
            try {
                await waitFor(() => existsSync(join(mirror, 'index.html')), 30_000);
                const mirrored = collectFiles(mirror);
                expect([...mirrored.keys()].sort()).toEqual([...reference.keys()].sort());
                for (const [route, body] of reference) {
                    expect(normalizeTimestamp(mirrored.get(route) ?? ''), route).toBe(normalizeTimestamp(body));
                }
            } finally {
                await handle.close();
            }
        });
    });

    it('serve export-dir mirrors every rebuild', { timeout: 60_000 }, async () => {
        if (!nativeEngineAvailable()) {
            return;
        }
        const outputDir = join(root, 'out');
        const mirror = join(root, 'mirror');
        await withAnalysisApi(root, async api => {
            const handle = await runServe(api, serveOptions(root, { noWatch: false, exportDir: mirror }));
            try {
                await waitFor(() => existsSync(join(mirror, 'index.html')), 30_000);
                writeFileSync(join(root, 'graph.rq'), FIXTURE_UPDATED);
                await waitFor(() => {
                    const target = join(mirror, 'data', 'export.json');
                    return existsSync(target) && readFileSync(target, 'utf8').includes('"gamma"');
                }, 15_000);
                // Refresh the reference export against the updated source.
                await api.exportHtml(baseRequest(outputDir, 'site'));
                const reference = collectFiles(join(outputDir, 'site'));
                const mirrored = collectFiles(mirror);
                expect([...mirrored.keys()].sort()).toEqual([...reference.keys()].sort());
                for (const [route, body] of reference) {
                    expect(normalizeTimestamp(mirrored.get(route) ?? ''), route).toBe(normalizeTimestamp(body));
                }
            } finally {
                await handle.close();
            }
        });
    });

    it('serve command accepts all flags', { timeout: 60_000 }, async () => {
        if (!nativeEngineAvailable()) {
            return;
        }
        const mirror = join(root, 'mirror');
        const child = spawn(process.execPath, [
            cliBin,
            'serve',
            '--cwd', root,
            '--output', join(root, 'out'),
            '--name', 'site',
            '--port', '0',
            '--host', '127.0.0.1',
            '--no-watch',
            '--no-live-reload',
            '--exclude-secret',
            '--exclude-ignored',
            '--include-folder-pages',
            '--runtime-mode', 'interactive',
            '--cluster-strategy', 'hybrid',
            '--url-base', '/spec',
            '--header-href', 'https://example.com',
            '--header-label', 'Example',
            '--export-dir', mirror
        ], { env: { ...process.env, REQLAN_WORKSPACE: root } });
        let stdout = '';
        let stderr = '';
        try {
            await new Promise<void>((resolvePromise, reject) => {
                const timer = setTimeout(() => reject(new Error(`timeout waiting for listening line; stdout=${stdout} stderr=${stderr}`)), 45_000);
                child.stdout.on('data', (chunk: Buffer) => {
                    stdout += chunk.toString();
                    if (stdout.includes('listening on http://')) {
                        clearTimeout(timer);
                        resolvePromise();
                    }
                });
                child.stderr.on('data', (chunk: Buffer) => {
                    stderr += chunk.toString();
                });
                child.on('error', reject);
                child.on('exit', code => reject(new Error(`exited early with code ${code}; stdout=${stdout} stderr=${stderr}`)));
            });
            // The mirror is written after the background snapshot staging finishes.
            await waitFor(() => existsSync(join(mirror, 'index.html')), 30_000);
            child.kill('SIGTERM');
            const code = await new Promise<number | null>(resolvePromise => child.on('close', resolvePromise));
            expect(code).toBe(0);
            expect(existsSync(join(mirror, 'index.html'))).toBe(true);
        } finally {
            child.kill('SIGKILL');
        }
    });

    it('serve command rejects invalid flags', { timeout: 30_000 }, () => {
        const env = { ...process.env, REQLAN_WORKSPACE: root };
        const badMode = spawnSync(process.execPath, [cliBin, 'serve', '--cwd', root, '--runtime-mode', 'bogus'], { encoding: 'utf8', env });
        expect(badMode.status).toBe(1);
        expect(badMode.stderr).toContain('--runtime-mode');
        const badPort = spawnSync(process.execPath, [cliBin, 'serve', '--cwd', root, '--port', 'not-a-port'], { encoding: 'utf8', env });
        expect(badPort.status).toBe(1);
        expect(badPort.stderr).toContain('--port');
        const badHeader = spawnSync(process.execPath, [cliBin, 'serve', '--cwd', root, '--header-href', 'https://example.com'], { encoding: 'utf8', env });
        expect(badHeader.status).toBe(1);
        expect(badHeader.stderr).toContain('--header-href');
    });
});
