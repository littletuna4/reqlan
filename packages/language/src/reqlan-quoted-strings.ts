/**
 * Shared helpers for reqlan double- and single-quoted string literals.
 */

/** Capturing group for one quoted string (double or single). */
export const REQLAN_QUOTED_STRING_CAPTURE = '(?:"(?:\\\\.|[^"\\\\])*"|\'(?:\\\\.|[^\'\\\\])*\')';

export const REQLAN_QUOTED_STRING_PATTERN = new RegExp(REQLAN_QUOTED_STRING_CAPTURE, 'g');

export function reqlanStringDelimiter(text: string): '"' | "'" | undefined {
    if (text.startsWith('"')) {
        return '"';
    }
    if (text.startsWith("'")) {
        return "'";
    }
    return undefined;
}

/** `rawOffsets[i]` is where unquoted character `i` starts in the raw text; the last entry is where the content ends. */
export interface UnquotedReqlanString {
    value: string;
    rawOffsets: number[];
}

const ESCAPE_OR_CHARACTER = /\\(.)|[\s\S]/g;

export function unquoteReqlanStringWithOffsets(text: string): UnquotedReqlanString {
    const delimiter = reqlanStringDelimiter(text);
    if (!delimiter || !text.endsWith(delimiter)) {
        return { value: text, rawOffsets: Array.from({ length: text.length + 1 }, (_, offset) => offset) };
    }
    let value = '';
    const rawOffsets: number[] = [];
    for (const match of text.slice(1, -1).matchAll(ESCAPE_OR_CHARACTER)) {
        rawOffsets.push(1 + (match.index ?? 0));
        value += match[1] ?? match[0];
    }
    rawOffsets.push(Math.max(1, text.length - 1));
    return { value, rawOffsets };
}

export function unquoteReqlanString(text: string): string {
    return unquoteReqlanStringWithOffsets(text).value;
}

export function parseReqlanQuotedString(quoted: string): string {
    return unquoteReqlanString(quoted);
}
