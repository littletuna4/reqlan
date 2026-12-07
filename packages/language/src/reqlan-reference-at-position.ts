/**
 * Locates file path references at a cursor position and resolves them to files, folders, or missing paths.
 * Missing targets are omitted here so go-to-definition can still try import-path resolution
 * (for example `from "./target"` → `./target.rq`). Diagnostics still underline those refs.
 * rq:["../../../reqlan rq/extension/language/support/language-server-errors.rq".file_reference_errors]
 */
import type { CstNode, FileSystemProvider, LangiumDocument, LangiumDocuments } from 'langium';
import { CstUtils, GrammarUtils } from 'langium';
import type { Position, LocationLink } from 'vscode-languageserver';
import {
    findCommentReferencePartAt,
    resolveCommentDefinitionLinks,
    resolveFileUri
} from './reqlan-comment-resolver.js';
import { findEmbeddedFileReferenceAt } from './reqlan-embedded-file-references.js';
import {
    classifyReferenceUri,
    listFolderFileNames,
    resolveEmbeddedFileReferenceLink,
    resolveFileReferenceLink,
    type ReferenceResolution,
    type ResolvedFileLink
} from './reqlan-file-link-resolver.js';
import {
    isFileReference,
    isFileSymbolReference,
    type FileReference,
    type FileSymbolReference
} from './generated/ast.js';
import type { PathResolveContext } from './reqlan-path-resolve.js';

export const REQLAN_OPEN_FOLDER_COMMAND = 'reqlan.openFolderReference';
export const REQLAN_FILE_REFERENCE_AT_REQUEST = 'reqlan/fileReferenceAt';
export const REQLAN_COMMENT_DEFINITION_REQUEST = 'reqlan/commentDefinition';

export function folderReferenceCommandTarget(folderUri: string): string {
    return `command:${REQLAN_OPEN_FOLDER_COMMAND}?${encodeURIComponent(JSON.stringify([folderUri]))}`;
}

export function findFileReferenceAtPosition(
    document: LangiumDocument,
    position: Position,
    documents: LangiumDocuments,
    fileSystem: FileSystemProvider,
    context?: PathResolveContext
): ResolvedFileLink | undefined {
    const pathContext = { ...context, fileSystem: context?.fileSystem ?? fileSystem };
    const commentPart = findCommentReferencePartAt(document, position);
    if (commentPart?.property === 'path' && commentPart.reference.path) {
        return resolvePathReference(
            document,
            commentPart.reference.path,
            commentPart.reference.range,
            documents,
            fileSystem,
            pathContext
        );
    }
    const embeddedReference = findEmbeddedFileReferenceAt(document, position);
    if (embeddedReference) {
        return navigableFileLink(
            resolveEmbeddedFileReferenceLink(embeddedReference, document, documents, fileSystem, pathContext),
            position
        );
    }
    const fileReference = findFileReferenceNodeAtPosition(document, position);
    if (fileReference) {
        return navigableFileLink(
            resolveFileReferenceLink(fileReference.node, documents, fileSystem, pathContext),
            position
        );
    }
    return undefined;
}

/** On the anchor segment, the link goes to the only anchor occurrence. rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor] */
function navigableFileLink(link: ResolvedFileLink | undefined, position: Position): ResolvedFileLink | undefined {
    if (!link || link.resolution === 'missing') {
        return undefined;
    }
    const anchor = link.anchor;
    if (anchor?.targetRange && rangeContainsPosition(anchor.sourceRange, position)) {
        return { ...link, sourceRange: anchor.sourceRange, targetRange: anchor.targetRange };
    }
    return link;
}

function rangeContainsPosition(range: ResolvedFileLink['sourceRange'], position: Position): boolean {
    return range.start.line === position.line
        && range.start.character <= position.character
        && position.character <= range.end.character;
}

function resolvePathReference(
    document: LangiumDocument,
    path: string,
    sourceRange: ResolvedFileLink['sourceRange'],
    documents: LangiumDocuments,
    fileSystem: FileSystemProvider,
    context?: PathResolveContext
): ResolvedFileLink | undefined {
    const targetUri = resolveFileUri(path, document, context);
    const resolution = classifyReferenceUri(targetUri, documents, fileSystem);
    if (resolution === 'missing') {
        return undefined;
    }
    if (resolution === 'folder') {
        return {
            sourceRange,
            targetUri: targetUri.toString(),
            resolution,
            folderFiles: listFolderFileNames(fileSystem, targetUri)
        };
    }
    const targetDocument = documents.getDocument(targetUri);
    const target = targetDocument?.parseResult.value.$cstNode;
    if (!targetDocument || !target) {
        return undefined;
    }
    return {
        sourceRange,
        targetUri: targetDocument.textDocument.uri,
        targetRange: target.range,
        resolution: 'file'
    };
}

function findFileReferenceNodeAtPosition(
    document: LangiumDocument,
    position: Position
): { node: FileReference | FileSymbolReference; pathNode: CstNode } | undefined {
    const root = document.parseResult.value.$cstNode;
    if (!root) {
        return undefined;
    }
    const offset = document.textDocument.offsetAt(position);
    let current: CstNode | undefined = CstUtils.findLeafNodeAtOffset(root, offset);
    while (current) {
        const assignment = GrammarUtils.findAssignment(current);
        const container = current.astNode;
        if ((isFileReference(container) || isFileSymbolReference(container)) && assignment?.feature === 'file') {
            const pathNode = GrammarUtils.findNodeForProperty(container.$cstNode, 'file');
            if (pathNode) {
                return { node: container, pathNode };
            }
        }
        current = current.container;
    }
    return undefined;
}

export interface FileReferenceAtRequestResult {
    sourceRange: ResolvedFileLink['sourceRange'];
    targetUri: string;
    resolution: ReferenceResolution;
    folderFiles?: string[];
}

export function findCommentDefinitionAtPosition(
    document: LangiumDocument,
    position: Position,
    documents: LangiumDocuments,
    context?: PathResolveContext
): LocationLink[] | undefined {
    const commentPart = findCommentReferencePartAt(document, position);
    if (commentPart?.property !== 'idea') {
        return undefined;
    }
    return resolveCommentDefinitionLinks(commentPart.reference, document, documents, context);
}

export function fileReferenceAtRequestResult(
    link: ResolvedFileLink
): FileReferenceAtRequestResult {
    return {
        sourceRange: link.sourceRange,
        targetUri: link.targetUri,
        resolution: link.resolution ?? 'file',
        folderFiles: link.folderFiles
    };
}
