/**
 * Extension-host commands for unresolved-reference quick fixes and reference search.
 * Happy path uses LSP custom requests / index APIs — not Langium DI.
 * rq:["../../../../reqlan rq/extension/language/support/features-imports.rq".import_error]
 * rq:["../../../../reqlan rq/extension/host/features-commands.rq".search_code_actions]
 * rq:["../../../../reqlan rq/extension/host/features-commands.rq".create_all_unresolved_ideas]
 * rq:["../../../../reqlan rq/extension/language/support/language-server-rust.rq".language_server_rust]
 */
import * as path from 'node:path';
import {
    REQLAN_IMPORT_ERROR_CREATE_COMMAND,
    REQLAN_IMPORT_ERROR_SEARCH_COMMAND,
    REQLAN_REFERENCE_SEARCH_SITE_REQUEST,
    REQLAN_SEARCH_REFERENCE_COMMAND,
    defaultNewIdeaFileName,
    fromImportStatement,
    ideaNamesFromCreateArgs,
    newFileIdeaText,
    relativeRqImportPath,
    type ImportErrorCommandArgs,
    type SearchReferenceCommandArgs
} from '@reqlan/language';
import * as vscode from 'vscode';
import type { LanguageClient } from 'vscode-languageclient/node';
import { State } from 'vscode-languageclient/node';
import type { IndexService } from '../analytical_submodule/index-store/index-service.js';
import { ReferenceSearchPanel } from './reference-search-panel.js';

/** Server quick fix argument: the `file:` URI string of the missing file. */
const CREATE_REFERENCED_FILE_COMMAND = 'reqlan.createReferencedFile';

export function registerImportErrorCommands(
    context: vscode.ExtensionContext,
    index: IndexService,
    getClient: () => LanguageClient | undefined = () => undefined
): void {
    context.subscriptions.push(
        vscode.commands.registerCommand(CREATE_REFERENCED_FILE_COMMAND, async (fileUri?: string) => {
            if (fileUri) {
                await createReferencedFile(vscode.Uri.parse(fileUri));
            }
        }),
        vscode.commands.registerCommand(
            REQLAN_SEARCH_REFERENCE_COMMAND,
            async (args?: SearchReferenceCommandArgs) => {
                const resolved = args ?? await resolveSearchArgsFromEditor(getClient);
                if (!resolved?.documentUri || resolved.range === undefined) {
                    return;
                }
                await ReferenceSearchPanel.show(index, {
                    documentUri: resolved.documentUri,
                    refText: resolved.refText ?? '',
                    range: resolved.range,
                    mode: resolved.mode ?? 'replace',
                    context: resolved.context
                });
            }
        ),
        vscode.commands.registerCommand(
            REQLAN_IMPORT_ERROR_SEARCH_COMMAND,
            async (args?: ImportErrorCommandArgs) => {
                if (!args?.documentUri || !args.refText) {
                    return;
                }
                await ReferenceSearchPanel.show(index, {
                    ...args,
                    mode: 'replace'
                });
            }
        ),
        vscode.commands.registerCommand(
            REQLAN_IMPORT_ERROR_CREATE_COMMAND,
            async (args?: ImportErrorCommandArgs) => {
                if (!args?.documentUri || ideaNamesFromCreateArgs(args).length === 0) {
                    return;
                }
                await createFileAndImport(args);
            }
        )
    );
}

/**
 * Code actions intentionally omit command arguments so VS Code does not cache
 * them under a disposable delegating id (see "Actual command not found … /N").
 * Resolve the search site from the active editor via the language server, or a
 * local text fallback when the client is not yet running.
 */
async function resolveSearchArgsFromEditor(
    getClient: () => LanguageClient | undefined
): Promise<SearchReferenceCommandArgs | undefined> {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== 'reqlan') {
        void vscode.window.showErrorMessage('Open a .rq file and place the cursor on a reference or word.');
        return undefined;
    }

    const documentUri = editor.document.uri.toString();
    const text = editor.document.getText();
    const selectionRange = editor.selection;

    const client = getClient();
    if (client && client.state === State.Running) {
        try {
            const site = await client.sendRequest<SearchReferenceCommandArgs | null>(
                REQLAN_REFERENCE_SEARCH_SITE_REQUEST,
                {
                    uri: documentUri,
                    text,
                    range: {
                        start: {
                            line: selectionRange.start.line,
                            character: selectionRange.start.character
                        },
                        end: {
                            line: selectionRange.end.line,
                            character: selectionRange.end.character
                        }
                    }
                }
            );
            if (site) {
                return site;
            }
        } catch (error) {
            console.error('[reqlan] reference search site request failed:', error);
        }
    }

    const localSite = resolveSearchSiteLocally(documentUri, text, {
        start: { line: selectionRange.start.line, character: selectionRange.start.character },
        end: { line: selectionRange.end.line, character: selectionRange.end.character }
    }, editor);
    if (localSite) {
        return localSite;
    }

    const selected = editor.document.getText(editor.selection).trim();
    const refText = selected || wordAtPosition(editor.document, editor.selection.active);
    if (!refText) {
        if (!client || client.state !== State.Running) {
            void vscode.window.showErrorMessage('Reqlan language server is not ready yet. Try again in a moment.');
        } else {
            void vscode.window.showInformationMessage('Place the cursor inside a [reference] or idea-body word to search.');
        }
        return undefined;
    }

    return {
        documentUri,
        refText,
        range: selected
            ? {
                start: { line: editor.selection.start.line, character: editor.selection.start.character },
                end: { line: editor.selection.end.line, character: editor.selection.end.character }
            }
            : wordRangeAtPosition(editor.document, editor.selection.active) ?? {
                start: { line: editor.selection.start.line, character: editor.selection.start.character },
                end: { line: editor.selection.end.line, character: editor.selection.end.character }
            },
        mode: selected.startsWith('[') ? 'replace' : 'wrap'
    };
}



/** Text fallback when the language client is unavailable — no Langium DI. */
function resolveSearchSiteLocally(
    documentUri: string,
    text: string,
    range: { start: { line: number; character: number }; end: { line: number; character: number } },
    editor: vscode.TextEditor
): SearchReferenceCommandArgs | undefined {
    const selected = editor.document.getText(editor.selection).trim();
    if (selected.startsWith('[') && selected.endsWith(']')) {
        const inner = selected.slice(1, -1).trim();
        const idea = inner.includes('.') ? inner.slice(inner.lastIndexOf('.') + 1).replace(/^["']|["']$/g, '') : inner;
        if (idea) {
            const startPos = { line: range.start.line, character: range.start.character + 1 };
            const endPos = { line: range.end.line, character: range.end.character - 1 };
            return { documentUri, refText: idea, range: { start: startPos, end: endPos }, mode: 'replace' };
        }
    }
    const line = text.split(/\r?\n/)[range.start.line] ?? '';
    const bracket = line.match(/\[([^\]]*)\]/);
    if (bracket?.[1]) {
        const inner = bracket[1].trim();
        const idea = inner.includes('.')
            ? inner.slice(inner.lastIndexOf('.') + 1).replace(/^["']|["']$/g, '')
            : inner;
        if (idea) {
            const lineText = text.split(/\r?\n/)[range.start.line] ?? '';
            const openBracketIdx = lineText.indexOf('[');
            if (openBracketIdx !== -1) {
                const startChar = openBracketIdx + 1;
                const endChar = startChar + bracket[1].length;
                return {
                    documentUri,
                    refText: idea,
                    range: { start: { line: range.start.line, character: startChar }, end: { line: range.start.line, character: endChar } },
                    mode: 'replace'
                };
            }
        }
    }
    const word = wordAtPosition(editor.document, editor.selection.active);
    if (!word) {
        return undefined;
    }
    return {
        documentUri,
        refText: word,
        range: wordRangeAtPosition(editor.document, editor.selection.active) ?? range,
        mode: 'wrap'
    };
}

function wordAtPosition(document: vscode.TextDocument, position: vscode.Position): string {
    const range = document.getWordRangeAtPosition(position, /[A-Za-z0-9_]+/);
    return range ? document.getText(range) : '';
}

function wordRangeAtPosition(
    document: vscode.TextDocument,
    position: vscode.Position
): { start: { line: number; character: number }; end: { line: number; character: number } } | undefined {
    const word = document.getWordRangeAtPosition(position, /[A-Za-z0-9_]+/);
    if (!word) {
        return undefined;
    }
    return {
        start: { line: word.start.line, character: word.start.character },
        end: { line: word.end.line, character: word.end.character }
    };
}

async function createFileAndImport(args: ImportErrorCommandArgs): Promise<void> {
    const names = ideaNamesFromCreateArgs(args);
    if (names.length === 0) {
        return;
    }
    const sourceUri = vscode.Uri.parse(args.documentUri);
    const defaultName = defaultNewIdeaFileName(names);
    const defaultUri = vscode.Uri.joinPath(dirnameUri(sourceUri), defaultName);
    const relativeDefault = vscode.workspace.asRelativePath(defaultUri);
    const only = names.length === 1 ? names[0] : undefined;
    const title = only
        ? `Create idea '${only}'`
        : `Create ${names.length} unresolved ideas`;

    const input = await vscode.window.showInputBox({
        title,
        prompt: 'New .rq file path (workspace-relative, or ./relative to this file)',
        value: relativeDefault,
        validateInput: value => value.trim() ? undefined : 'Path is required'
    });
    if (!input) {
        return;
    }

    const newFileUri = resolveNewFileUri(sourceUri, input.trim());
    const content = newFileIdeaText(names);
    const workspaceEdit = new vscode.WorkspaceEdit();
    workspaceEdit.createFile(newFileUri, {
        ignoreIfExists: true,
        overwrite: false,
        contents: Buffer.from(content, 'utf8')
    });

    const document = await vscode.workspace.openTextDocument(sourceUri);
    const importPath = relativeRqImportPath(args.documentUri, newFileUri.toString());
    const insertLine = findPlainImportInsertLine(document.getText());
    const suffix = insertLine === 0 ? '\n' : '';
    workspaceEdit.insert(
        sourceUri,
        new vscode.Position(insertLine, 0),
        `${fromImportStatement(importPath, names)}\n${suffix}`
    );

    const applied = await vscode.workspace.applyEdit(workspaceEdit);
    if (!applied) {
        void vscode.window.showErrorMessage('Could not create file and import.');
        return;
    }
    await vscode.window.showTextDocument(newFileUri);
}

/** rq:["../../../../reqlan rq/extension/language/support/features-imports.rq".file_ref_missing_quick_fix] */
async function createReferencedFile(uri: vscode.Uri): Promise<void> {
    const exists = await vscode.workspace.fs.stat(uri).then(() => true, () => false);
    if (!exists) {
        await vscode.workspace.fs.createDirectory(dirnameUri(uri));
        await vscode.workspace.fs.writeFile(uri, new Uint8Array());
    }
    await vscode.window.showTextDocument(uri);
}

function dirnameUri(uri: vscode.Uri): vscode.Uri {
    return vscode.Uri.joinPath(uri, '..');
}

function resolveNewFileUri(sourceUri: vscode.Uri, input: string): vscode.Uri {
    if (path.isAbsolute(input)) {
        return vscode.Uri.file(input.endsWith('.rq') ? input : `${input}.rq`);
    }
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(sourceUri);
    if (input.startsWith('./') || input.startsWith('../')) {
        const resolved = path.resolve(path.dirname(sourceUri.fsPath), input);
        return vscode.Uri.file(resolved.endsWith('.rq') ? resolved : `${resolved}.rq`);
    }
    if (workspaceFolder) {
        const resolved = path.join(workspaceFolder.uri.fsPath, input);
        return vscode.Uri.file(resolved.endsWith('.rq') ? resolved : `${resolved}.rq`);
    }
    const resolved = path.resolve(path.dirname(sourceUri.fsPath), input);
    return vscode.Uri.file(resolved.endsWith('.rq') ? resolved : `${resolved}.rq`);
}

function findPlainImportInsertLine(text: string): number {
    const lines = text.split(/\r?\n/);
    let lastImport = -1;
    for (let index = 0; index < lines.length; index++) {
        const trimmed = lines[index]!.trimStart();
        if (trimmed.startsWith('import ') || trimmed.startsWith('from ')) {
            lastImport = index;
            continue;
        }
        if (trimmed === '' || trimmed.startsWith('//') || trimmed.startsWith('/*')) {
            continue;
        }
        break;
    }
    return lastImport >= 0 ? lastImport + 1 : 0;
}
