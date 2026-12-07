/**
 * rq:["../../../reqlan rq/core_analysis/search_filters.rq".search_filter_help]
 */
import { describe, expect, test } from 'vitest';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const cliBin = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'bin/cli.js');

function help(args: string[]): string {
    return spawnSync(process.execPath, [cliBin, ...args, '--help'], { encoding: 'utf8' }).stdout ?? '';
}

describe('search filter help', () => {
    test('search --help lists every filter form with examples', () => {
        const out = help(['search']);
        for (const form of ['has:key', '-has:key', 'has:~key', 'key:value', 'key~value', 'owner:"Jane Doe"']) {
            expect(out).toContain(form);
        }
        expect(out).toContain('has:todo -status:done');
    });

    test('export --help points --filter at search help', () => {
        expect(help(['export', 'json'])).toContain('--filter');
    });
});
