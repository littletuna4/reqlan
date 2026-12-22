/**
 * Parses file path strings from bracket references, including L# line suffixes and :anchor suffixes.
 * rq:["../../../reqlan rq/language/syntax.rq".reference_file]
 * rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
 */

export interface ParsedFileReference {
    filePath: string;
    lineStart?: number;
    lineEnd?: number;
    anchor?: string;
}

/** Anchor occurrences in a target text. `offset` is set only for exactly one occurrence. */
export interface AnchorMatch {
    count: number;
    offset?: number;
}

const LINE_SUFFIX_PATTERN = /^(.*?)L#(\d+)(?:-(\d+))?$/;

export function parseFileReferenceString(file: string): ParsedFileReference {
    const anchorParsed = parseAnchorSuffix(file);
    const lineMatch = LINE_SUFFIX_PATTERN.exec(anchorParsed.filePath);
    if (!lineMatch) {
        return anchorParsed;
    }
    const lineStart = Number.parseInt(lineMatch[2], 10);
    return {
        filePath: lineMatch[1],
        lineStart,
        lineEnd: lineMatch[3] ? Number.parseInt(lineMatch[3], 10) : lineStart,
        anchor: anchorParsed.anchor
    };
}

function parseAnchorSuffix(file: string): { filePath: string; anchor?: string } {
    for (let index = 0; index < file.length; index++) {
        if (file[index] !== ':') {
            continue;
        }
        if (isUriSchemeColon(file, index) || isWindowsDriveColon(file, index)) {
            continue;
        }
        const anchor = file.slice(index + 1);
        if (!anchor) {
            return { filePath: file };
        }
        return {
            filePath: file.slice(0, index),
            anchor
        };
    }
    return { filePath: file };
}

/** `https://` / `file://` — the colon that starts `://`. */
function isUriSchemeColon(file: string, index: number): boolean {
    return file[index + 1] === '/' && file[index + 2] === '/';
}

/** Drive letter in `C:\…` or `file://C:/…`. */
function isWindowsDriveColon(file: string, index: number): boolean {
    const previous = file[index - 1];
    const next = file[index + 1];
    return previous !== undefined
        && /[A-Za-z]/.test(previous)
        && (next === '\\' || next === '/');
}

const NON_RQ_FILE_EXTENSION = /\.[^./\\]+$/;

/**
 * True when a bracketed quoted path is an arbitrary file reference, not an inline .rq import path.
 */
export function isOpaqueFileReferencePath(path: string): boolean {
    const parsed = parseFileReferenceString(path);
    if (parsed.anchor !== undefined || parsed.lineStart !== undefined) {
        return true;
    }
    const filePath = parsed.filePath;
    if (/\.rq$/i.test(filePath)) {
        return false;
    }
    return NON_RQ_FILE_EXTENSION.test(filePath);
}

/**
 * Literal, case-sensitive search. Overlapping occurrences count. Same rule as `reqlan_parse::find_anchor`.
 * Occurrences that overlap `excluded` (the reference's own text when it targets its source file) do not count,
 * as in `reqlan_parse::find_anchor_outside`.
 */
export function findAnchorInText(text: string, anchor: string, excluded?: { start: number; end: number }): AnchorMatch {
    let count = 0;
    let first: number | undefined;
    for (let at = anchor ? text.indexOf(anchor) : -1; at !== -1; at = text.indexOf(anchor, at + 1)) {
        if (excluded && at < excluded.end && excluded.start < at + anchor.length) {
            continue;
        }
        first ??= at;
        count++;
    }
    return count === 1 ? { count, offset: first } : { count };
}
