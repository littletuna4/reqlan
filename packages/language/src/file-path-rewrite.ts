/**
 * Recompute relative file paths when a referencing file moves to a new directory,
 * or when a referenced target file moves and inbound paths must be updated.
 * rq:["../../../reqlan rq/extension/host/configuration.rq".configuration_import_roots]
 * rq:["../../../reqlan rq/language/imports.rq".configuration_import_root_alias]
 * rq:["../../../reqlan rq/extension/mutation/mutation-hooks.rq".move_file]
 * rq:["../../../reqlan rq/extension/mutation/refactor_support.rq".refactor_file_moves]
 * rq:["../../../reqlan rq/extension/mutation/mutation-hooks.rq".rename_file]
 * rq:["../../../reqlan rq/extension/mutation/refactor_support.rq".comment_reference_refactor_support]
 */
import { URI, UriUtils } from 'langium';
import type { Range } from 'vscode-languageserver';
import { importPathWithImplicitExtension } from './reqlan-imports.js';
import {
    DEFAULT_IMPORT_ROOT_ALIAS,
    matchImportRootMapping,
    type ImportRootMapping
} from './reqlan-path-resolve.js';

export interface PathReference {
    path: string;
    range: Range;
    /** Idea name when this path came from a qualified comment reference. */
    idea?: string;
    /** `L#n` / `:anchor` text after the path inside `range`; a rewrite keeps it. rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor] */
    suffix?: string;
}

export interface PathRewriteEdit {
    range: Range;
    newText: string;
}

export interface PathRewriteOptions {
    /** Alias mappings; defaults to the single `@` alias. */
    importRoots?: readonly ImportRootMapping[];
}

function rewriteImportRoots(options?: PathRewriteOptions): readonly ImportRootMapping[] {
    return options?.importRoots ?? [{ alias: DEFAULT_IMPORT_ROOT_ALIAS }];
}

function ensureDotRelative(path: string): string {
    return path.startsWith('.') ? path : `./${path}`;
}

function uriWithoutExtension(uri: URI): string {
    const uriString = uri.toString();
    const ext = UriUtils.extname(uri);
    return ext ? uriString.slice(0, uriString.length - ext.length) : uriString;
}

function urisReferToSameTarget(left: URI, right: URI): boolean {
    return left.toString() === right.toString()
        || uriWithoutExtension(left) === uriWithoutExtension(right);
}

function pathHadExplicitExtension(path: string): boolean {
    const basename = path.slice(path.lastIndexOf('/') + 1);
    return basename.includes('.', 1);
}

function normalizePosixPath(path: string): string {
    return path.replace(/\\/g, '/').replace(/\/+$/, '');
}

function pathEndsWithSegment(absolute: string, segment: string): boolean {
    const abs = normalizePosixPath(absolute);
    const rel = normalizePosixPath(segment).replace(/^\/+/, '');
    return rel.length > 0 && (abs === rel || abs.endsWith(`/${rel}`));
}

/**
 * Keep an import-root alias when the target file or folder moves inside that root.
 * `@/old/foo.rq` becomes `@/new/foo.rq`. A move of the referencing file does not use this.
 */
function rewriteAliasedPathToMovedTarget(
    path: string,
    oldTargetUri: URI,
    newTargetUri: URI,
    options?: PathRewriteOptions
): string | undefined {
    const matched = matchImportRootMapping(path, rewriteImportRoots(options));
    if (!matched) {
        return undefined;
    }
    const oldPath = normalizePosixPath(oldTargetUri.path);
    const newPath = normalizePosixPath(newTargetUri.path);
    const remainder = matched.remainder;
    const implicit = importPathWithImplicitExtension(remainder);
    const matchedRemainder = pathEndsWithSegment(oldPath, remainder)
        ? remainder
        : (implicit && pathEndsWithSegment(oldPath, implicit) ? implicit : undefined);
    if (!matchedRemainder) {
        return undefined;
    }
    const prefix = oldPath.slice(0, oldPath.length - matchedRemainder.length);
    if (!newPath.startsWith(prefix)) {
        return undefined;
    }
    let newRemainder = newPath.slice(prefix.length);
    if (!pathHadExplicitExtension(remainder) && newRemainder.endsWith('.rq')) {
        newRemainder = newRemainder.slice(0, -'.rq'.length);
    }
    const rewritten = `${matched.mapping.alias}/${newRemainder}`;
    return rewritten === path ? undefined : rewritten;
}

export function relativePathWithoutExtension(dirname: string, targetUri: URI): string {
    let relativePath = UriUtils.relative(dirname, uriWithoutExtension(targetUri));
    return ensureDotRelative(relativePath);
}

export function rewriteRelativePath(
    path: string,
    oldFileUri: URI,
    newFileUri: URI,
    options?: PathRewriteOptions
): string | undefined {
    if (!path || path.startsWith('file://')) {
        return undefined;
    }
    if (matchImportRootMapping(path, rewriteImportRoots(options)) !== undefined) {
        return undefined;
    }
    const oldDir = UriUtils.dirname(oldFileUri);
    const newDir = UriUtils.dirname(newFileUri);
    const resolved = UriUtils.resolvePath(oldDir, path);
    const relativePath = ensureDotRelative(UriUtils.relative(newDir, resolved));
    return relativePath === path ? undefined : relativePath;
}

/**
 * When the *target* of a path moves, recompute the path as seen from the referencing file.
 */
export function rewritePathToMovedTarget(
    path: string,
    referencingFileUri: URI,
    oldTargetUri: URI,
    newTargetUri: URI,
    options?: PathRewriteOptions
): string | undefined {
    if (!path || path.startsWith('file://')) {
        return undefined;
    }
    const aliased = rewriteAliasedPathToMovedTarget(path, oldTargetUri, newTargetUri, options);
    if (aliased !== undefined) {
        return aliased;
    }
    if (matchImportRootMapping(path, rewriteImportRoots(options)) !== undefined) {
        return undefined;
    }
    const refDir = UriUtils.dirname(referencingFileUri);
    const candidates = [UriUtils.resolvePath(refDir, path)];
    const withExt = importPathWithImplicitExtension(path);
    if (withExt) {
        candidates.push(UriUtils.resolvePath(refDir, withExt));
    }
    if (!candidates.some(candidate => urisReferToSameTarget(candidate, oldTargetUri))) {
        return undefined;
    }

    const keepExtension = pathHadExplicitExtension(path);
    const newRelative = keepExtension
        ? ensureDotRelative(UriUtils.relative(refDir, newTargetUri))
        : relativePathWithoutExtension(refDir.toString(), newTargetUri);
    return newRelative === path ? undefined : newRelative;
}

export function rewriteQuotedPath(
    path: string,
    oldFileUri: URI,
    newFileUri: URI,
    options?: PathRewriteOptions
): string | undefined {
    const rewritten = rewriteRelativePath(path, oldFileUri, newFileUri, options);
    return rewritten === undefined ? undefined : JSON.stringify(rewritten);
}

function asUri(value: string | URI): URI {
    return typeof value === 'string' ? URI.parse(value) : value;
}

export function buildPathRewriteEdits(
    references: PathReference[],
    oldFileUri: string | URI,
    newFileUri: string | URI,
    formatReplacement: (path: string, newPath: string, range: Range) => string | undefined,
    options?: PathRewriteOptions
): PathRewriteEdit[] {
    const oldUri = asUri(oldFileUri);
    const newUri = asUri(newFileUri);
    const edits: PathRewriteEdit[] = [];
    for (const reference of references) {
        const newPath = rewriteRelativePath(reference.path, oldUri, newUri, options);
        if (newPath === undefined) {
            continue;
        }
        const newText = formatReplacement(reference.path, newPath + (reference.suffix ?? ''), reference.range);
        if (newText === undefined) {
            continue;
        }
        edits.push({ range: reference.range, newText });
    }
    return edits;
}

export function buildInboundPathRewriteEdits(
    references: PathReference[],
    referencingFileUri: string | URI,
    oldTargetUri: string | URI,
    newTargetUri: string | URI,
    formatReplacement: (path: string, newPath: string, range: Range) => string | undefined,
    options?: PathRewriteOptions
): PathRewriteEdit[] {
    const referencingUri = asUri(referencingFileUri);
    const oldUri = asUri(oldTargetUri);
    const newUri = asUri(newTargetUri);
    const edits: PathRewriteEdit[] = [];
    for (const reference of references) {
        const newPath = rewritePathToMovedTarget(
            reference.path,
            referencingUri,
            oldUri,
            newUri,
            options
        );
        if (newPath === undefined) {
            continue;
        }
        const newText = formatReplacement(reference.path, newPath + (reference.suffix ?? ''), reference.range);
        if (newText === undefined) {
            continue;
        }
        edits.push({ range: reference.range, newText });
    }
    return edits;
}
