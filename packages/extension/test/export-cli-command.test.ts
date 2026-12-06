/**
 * rq:["../../../reqlan rq/extension/export/export.rq".cli_command_preview]
 */
import { describe, expect, test } from 'vitest';
import { defaultExportFormSettings, type ExportFormSettings } from '../src/export_module/export-form-settings-types.js';
import { buildExportCliCommand } from '../src/export_module/export-cli-command.js';

const BASE = '/repo/base';

function settings(overrides: Partial<ExportFormSettings> = {}): ExportFormSettings {
    return { ...defaultExportFormSettings(BASE), ...overrides };
}

function command(overrides: Partial<ExportFormSettings> = {}, context: { sourceFilePath?: string; resolvedOutputDir?: string } = {}): string {
    const s = settings(overrides);
    return buildExportCliCommand(s, {
        baseRoot: BASE,
        resolvedOutputDir: context.resolvedOutputDir ?? `${BASE}/reqlan-export`,
        sourceFilePath: context.sourceFilePath,
    });
}

describe('buildExportCliCommand', () => {
    test('default HTML settings produce the minimal command', () => {
        expect(command()).toBe(`reqlan export html --cwd ${BASE} --output ${BASE}/reqlan-export`);
    });

    test('HTML advanced options map to flags', () => {
        const value = command({
            runtimeMode: 'document',
            clusterStrategy: 'deterministic',
            templateId: 'default',
            maxGraphNodes: 50,
            printEntryFileName: 'print.html',
            urlBase: '/spec',
            headerHref: '/',
            headerLabel: 'Home',
            includeGraphPage: false,
            includePrintPages: false,
            excludeSecretFiles: true,
            excludeIgnoredFiles: true,
            exportName: 'spec-site'
        });
        expect(value).toBe(
            `reqlan export html --cwd ${BASE} --output ${BASE}/reqlan-export --name spec-site` +
            ' --cluster-strategy deterministic --exclude-secret --exclude-ignored' +
            ' --runtime-mode document --max-graph-nodes 50 --url-base /spec' +
            ' --header-href / --header-label Home' +
            ' --no-include-graph-page --no-include-print-pages'
        );
    });

    test('current-file scope emits the base-relative -f flag', () => {
        const value = command({ scope: 'currentFile' }, { sourceFilePath: 'reqlan rq/cli/cli_package.rq' });
        expect(value).toContain(`-f 'reqlan rq/cli/cli_package.rq'`);
    });

    test('markdown emits only lean markdown flags', () => {
        expect(command({ format: 'markdown' })).toBe(`reqlan export markdown --cwd ${BASE} --output ${BASE}/reqlan-export`);
        expect(command({ format: 'markdown', includeIdeaPages: false }))
            .toBe(`reqlan export markdown --cwd ${BASE} --output ${BASE}/reqlan-export --no-include-idea-pages`);
    });

    test('json and csv emit no page-family flags', () => {
        expect(command({ format: 'json' })).toBe(`reqlan export json --cwd ${BASE} --output ${BASE}/reqlan-export`);
        expect(command({ format: 'csv', includeIdeaPages: false, includeGraphPage: false }))
            .toBe(`reqlan export csv --cwd ${BASE} --output ${BASE}/reqlan-export`);
    });

    test('pdf emits print entry file only when custom', () => {
        expect(command({ format: 'pdf' })).toBe(`reqlan export pdf --cwd ${BASE} --output ${BASE}/reqlan-export`);
        expect(command({ format: 'pdf', printEntryFileName: 'report.html' }))
            .toBe(`reqlan export pdf --cwd ${BASE} --output ${BASE}/reqlan-export --print-entry-file report.html`);
    });

    test('args with spaces or quotes are shell-quoted', () => {
        const s = settings({ exportName: "my export" });
        const value = buildExportCliCommand(s, {
            baseRoot: '/repo/my base',
            resolvedOutputDir: "/repo/out/it's",
        });
        expect(value).toBe(`reqlan export html --cwd '/repo/my base' --output '/repo/out/it'\\''s' --name 'my export'`);
    });
});
