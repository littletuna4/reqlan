/**
 * rq:["../../../reqlan rq/extension/language/support/open-file-sequencing.rq".token_colour_sequence]
 * rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
 * rq:["../../../reqlan rq/reference_types.rq".reference_edgecase]
 */
import { beforeAll, describe, expect, test } from 'vitest';
import { INITIAL, type IGrammar } from 'vscode-textmate';
import { loadReqlanTextMateGrammar } from './load-textmate-grammar.js';

const LABEL_SCOPE = 'entity.name.label.reqlan';
const PATH_SCOPE = 'string.other.link.reqlan';

let textMateGrammar: IGrammar;

beforeAll(async () => {
    textMateGrammar = await loadReqlanTextMateGrammar();
});

function scopedText(line: string, scope: string): string[] {
    const { tokens } = textMateGrammar.tokenizeLine(line, INITIAL);
    return tokens
        .filter(token => token.scopes.includes(scope))
        .map(token => line.slice(token.startIndex, token.endIndex));
}

describe('TextMate file reference anchor highlighting', () => {
    // rq:["../../../reqlan rq/extension/language/support/open-file-sequencing.rq".token_colour_sequence]
    test('scopes the anchor apart from the path', () => {
        for (const line of [
            'demo { see ["./app.test.ts:lists items"] }',
            'demo { see [\'./app.test.ts:lists items\'] }'
        ]) {
            const quote = line.includes('"') ? '"' : '\'';
            expect(scopedText(line, LABEL_SCOPE), line).toEqual(['lists items']);
            expect(scopedText(line, PATH_SCOPE), line).toEqual([`${quote}./app.test.ts:`, quote]);
        }
    });

    // rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
    test('keeps colons after the first in the anchor', () => {
        const line = 'demo { see ["./a.test.ts:e2e: say \\"hi\\" now"] }';
        expect(scopedText(line, LABEL_SCOPE)).toEqual(['e2e: say \\"hi\\" now']);
        expect(scopedText(line, PATH_SCOPE)).toEqual(['"./a.test.ts:', '"']);
    });

    // rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
    test('does not scope a URL scheme or Windows drive colon as an anchor', () => {
        expect(scopedText('demo { see ["https://host/app.ts"] }', LABEL_SCOPE)).toEqual([]);
        expect(scopedText('demo { see ["C:/repo/app.ts"] }', LABEL_SCOPE)).toEqual([]);
        expect(scopedText('demo { see ["C:\\\\repo\\\\app.ts"] }', LABEL_SCOPE)).toEqual([]);
        expect(scopedText('demo { see ["https://host/app.ts:e2e: lists"] }', LABEL_SCOPE)).toEqual(['e2e: lists']);
        expect(scopedText('demo { see ["C:/repo/app.ts:lists"] }', LABEL_SCOPE)).toEqual(['lists']);
    });

    // rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
    test('scopes an escaped colon as the anchor colon', () => {
        const line = 'demo { see ["./a.ts\\:lists"] }';
        expect(scopedText(line, LABEL_SCOPE)).toEqual(['lists']);
        expect(scopedText(line, PATH_SCOPE)).toEqual(['"./a.ts\\:', '"']);
        expect(scopedText('demo { see ["C\\:/repo/app.ts"] }', LABEL_SCOPE)).toEqual([]);
        expect(scopedText('demo { see ["https\\://host/app.ts"] }', LABEL_SCOPE)).toEqual([]);
    });

    // rq:["../../../reqlan rq/reference_types.rq".reference_edgecase]
    test('does not scope unbracketed quoted strings', () => {
        const line = 'demo { see "./app.test.ts:lists items" now }';
        expect(scopedText(line, LABEL_SCOPE)).toEqual([]);
        expect(scopedText(line, PATH_SCOPE)).toEqual([]);
    });
});
