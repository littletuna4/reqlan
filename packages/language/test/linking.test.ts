import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { AstUtils, EmptyFileSystem, GrammarUtils, URI, type LangiumDocument } from 'langium';
import { NodeFileSystem } from 'langium/node';
import { expandToString as s } from 'langium/generate';
import { clearDocuments, parseHelper } from 'langium/test';
import type { LocalReference, Model, QualifiedReference } from '@reqlan/language';
import { createReqlanServices, isAttribute, isBracketReference, isFromImport, isIdea, isIdeaSet, isLocalReference, isModel, isNamespaceImport, isOneLinerIdea, isQualifiedReference, isWikiLink } from '@reqlan/language';
import { ReqlanDocumentLinkProvider, navigableDocumentLink } from '../src/reqlan-document-link-provider.js';
import {
    classifyReferenceUri,
    collectFileLinks,
    FILE_REFERENCE_MISSING,
    fileLinkMissingMessage
} from '../src/reqlan-file-link-resolver.js';
import { isNamespaceImportOnlyReference, resolveNamespaceImportReferenceLink } from '../src/reqlan-namespace-import-links.js';
import {
    createSourceTextDocument,
    findCommentReferencesInText,
    resolveFileUri
} from '../src/reqlan-comment-resolver.js';
import { findCommentDefinitionAtPosition } from '../src/reqlan-reference-at-position.js';
import { findAnchorInText } from '../src/reqlan-file-references.js';
import { peekResolvedRef } from '../src/reqlan-reference-peek.js';

const repoDir = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const exampleDir = join(repoDir, 'example_rq_project');

let services: ReturnType<typeof createReqlanServices>;
let parse: ReturnType<typeof parseHelper<Model>>;
let document: LangiumDocument<Model> | undefined;

beforeAll(async () => {
    services = createReqlanServices(EmptyFileSystem);
    parse = parseHelper<Model>(services.Reqlan);
});

afterEach(async () => {
    const documents = services.shared.workspace.LangiumDocuments.all.toArray();
    if (documents.length > 0) {
        clearDocuments(services.shared, documents);
    }
    document = undefined;
});

async function parseDocumentsTogether(filenames: string[]): Promise<LangiumDocument<Model>[]> {
    const documents: LangiumDocument<Model>[] = [];
    for (const filename of filenames) {
        const path = join(exampleDir, filename);
        const uri = URI.parse(pathToFileURL(path).href);
        const doc = services.shared.workspace.LangiumDocumentFactory.fromString(
            readFileSync(path, 'utf8'),
            uri
        ) as LangiumDocument<Model>;
        services.shared.workspace.LangiumDocuments.addDocument(doc);
        documents.push(doc);
    }
    await services.shared.workspace.DocumentBuilder.build(documents, { validation: false });
    return documents;
}

function resolvedReferenceIdeaName(target: QualifiedReference | LocalReference): string | undefined {
    if (target.idea?.ref && (isIdea(target.idea.ref) || isOneLinerIdea(target.idea.ref))) {
        return target.idea.ref.name;
    }
    const qualifierRef = isQualifiedReference(target) ? (target.qualifier?.ref as unknown) : undefined;
    if (qualifierRef && (isIdea(qualifierRef) || isOneLinerIdea(qualifierRef))) {
        return qualifierRef.name;
    }
    return target.idea?.error?.message;
}

describe('Linking tests', () => {

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax-highlighting.rq".reference_document_links]
    test('navigable document links include target and tooltip', () => {
        const range = { start: { line: 0, character: 0 }, end: { line: 0, character: 4 } };
        const fileLink = navigableDocumentLink(range, 'file:///tmp/a.rq#L1');
        expect(fileLink.target).toBe('file:///tmp/a.rq#L1');
        expect(fileLink.tooltip).toBe('file:///tmp/a.rq#L1');
        const commandLink = navigableDocumentLink(range, 'command:reqlan.openMatches?%7B%7D');
        expect(commandLink.target).toBe('command:reqlan.openMatches?%7B%7D');
        expect(commandLink.tooltip).toBe('reqlan.openMatches');
    });

    // rq:["../../../reqlan rq/language/syntax.rq".same_file_reference]
    test('resolve same-file bracket reference to local idea', async () => {
        document = await parse(s`
            reference_brackets {
                bracket syntax
            }
            same_file_reference {
                [reference_brackets] should work in the same file.
            }
        `);
        await services.shared.workspace.DocumentBuilder.build([document], { validation: true });

        const bracketRef = [...AstUtils.streamAst(document.parseResult.value)]
            .filter(isBracketReference)[0];
        expect(bracketRef).toBeDefined();
        if (!bracketRef) {
            return;
        }
        const target = bracketRef.target;
        expect(
            isLocalReference(target)
                ? target.idea?.ref?.name
                : isQualifiedReference(target)
                    ? resolvedReferenceIdeaName(target)
                    : undefined
        ).toBe('reference_brackets');
        if (isLocalReference(target)) {
            expect(target.idea?.error).toBeUndefined();
        } else if (isQualifiedReference(target)) {
            expect(target.idea?.error).toBeUndefined();
            expect(target.qualifier?.error).toBeUndefined();
        }

        const unresolved = (document.diagnostics ?? []).filter(
            diagnostic => typeof diagnostic.message === 'string'
                && diagnostic.message.includes('Could not resolve reference')
        );
        expect(unresolved).toHaveLength(0);

        const declaration = [...AstUtils.streamAst(document.parseResult.value)].find(
            node => isIdea(node) && node.name === 'reference_brackets'
        );
        expect(declaration && isIdea(declaration)).toBe(true);
        if (!declaration || !isIdea(declaration)) {
            return;
        }
        const references = services.Reqlan.references.References
            .findReferences(declaration, { includeDeclaration: true })
            .toArray();
        const texts = references.map(reference => document!.textDocument.getText(reference.segment.range));
        expect(texts.filter(text => text === 'reference_brackets').length).toBeGreaterThanOrEqual(2);

        const documentLinks = await services.Reqlan.lsp.DocumentLinkProvider?.getDocumentLinks(document, {
            textDocument: { uri: document.textDocument.uri }
        });
        const ideaLink = documentLinks?.find(entry =>
            document!.textDocument.getText(entry.range) === 'reference_brackets'
        );
        expect(ideaLink?.target).toBeDefined();
        expect(ideaLink?.target).toContain(document.textDocument.uri);
        expect(ideaLink?.target).toMatch(/#L\d+/);
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax.rq".file_references]
    test('same-file idea references produce document links', async () => {
        document = await parse(s`
            alpha {
                body
            }
            beta {
                see [alpha] and [[alpha]]
            }
        `);
        await services.shared.workspace.DocumentBuilder.build([document], { validation: false });

        const links = await services.Reqlan.lsp.DocumentLinkProvider?.getDocumentLinks(document, {
            textDocument: { uri: document.textDocument.uri }
        });
        const alphaLinks = (links ?? []).filter(entry =>
            document!.textDocument.getText(entry.range) === 'alpha'
        );
        expect(alphaLinks.length).toBeGreaterThanOrEqual(2);
        for (const link of alphaLinks) {
            expect(link.target).toContain(document.textDocument.uri);
            expect(link.target).toMatch(/#L\d+/);
            expect(link.tooltip).toBeTruthy();
        }
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax-highlighting.rq".reference_document_links]
    test('cross-file imported idea references produce document links', async () => {
        const docs = await parseDocumentsTogether(['exampleimport.rq', 'exampleimport2.rq', 'sub idea.rq']);
        const subDoc = docs.find(d => d.uri.path.includes('sub'))!;
        const links = await services.Reqlan.lsp.DocumentLinkProvider?.getDocumentLinks(subDoc, {
            textDocument: { uri: subDoc.textDocument.uri }
        }) ?? [];
        // "myimportableIdea" appears in [["./exampleimport.rq".myimportableIdea]] and [[exampleimport2.myimportableIdea]]
        const ideaLinks = links.filter(l => subDoc.textDocument.getText(l.range) === 'myimportableIdea');
        expect(ideaLinks.length).toBeGreaterThanOrEqual(1);
        for (const link of ideaLinks) {
            expect(link.target).toContain('exampleimport');
            // Line fragment when the target document is already loaded; otherwise file URI alone.
            if (link.target?.includes('#')) {
                expect(link.target).toMatch(/#L\d+/);
            }
        }
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax-highlighting.rq".reference_document_links]
    test('qualified reference idea token produces document link', async () => {
        const docs = await parseDocumentsTogether(['exampleimport.rq', 'exampleimport2.rq', 'sub idea.rq']);
        const subDoc = docs.find(d => d.uri.path.includes('sub'))!;

        // Find a qualified ref with a resolved idea ref (path-style or alias-style, whichever linked)
        const qualRef = [...AstUtils.streamAst(subDoc.parseResult.value)]
            .filter(isQualifiedReference)
            .find(n => n.idea?.$refText === 'myimportableIdea' && n.idea?.ref !== undefined);
        expect(qualRef).toBeDefined();
        if (!qualRef?.idea?.$refNode) return;

        const defs = await services.Reqlan.lsp.DefinitionProvider?.getDefinition(subDoc, {
            textDocument: { uri: subDoc.textDocument.uri },
            position: qualRef.idea.$refNode.range.start
        });
        expect(defs).toHaveLength(1);
        expect(defs![0].targetUri).toContain('exampleimport');
    });

    // rq:["../../../reqlan rq/language/syntax.rq".reference_wikilink]
    test('resolve wikilink to idea declaration in main.rq', async () => {
        document = await parse(readFileSync(join(exampleDir, 'main.rq'), 'utf8'));
        await services.shared.workspace.DocumentBuilder.build([document], { validation: false });

        const links = [...AstUtils.streamAst(document.parseResult.value)]
            .filter(isWikiLink)
            .map(link => {
                const target = link.target;
                if (isQualifiedReference(target) || isLocalReference(target)) {
                    return resolvedReferenceIdeaName(target);
                }
                return undefined;
            });

        expect(checkDocumentValid(document) || links.join('\n')).toBe(s`
            myidea
            myidea
        `);
    });

    // rq:["../../../reqlan rq/language/syntax.rq".reference_qualified]
    test('resolve import alias in qualified wikilink', async () => {
        const documents = await parseDocumentsTogether(['exampleimport2.rq', 'sub idea.rq']);
        document = documents.find(entry => entry.uri.path.endsWith('sub idea.rq'));

        expect(document).toBeDefined();
        if (!document) {
            return;
        }

        const aliasLink = [...AstUtils.streamAst(document.parseResult.value)]
            .filter(isWikiLink)
            .find(link => isQualifiedReference(link.target) && link.target.qualifier?.ref && isNamespaceImport(link.target.qualifier.ref));

        expect(aliasLink && isQualifiedReference(aliasLink.target) && aliasLink.target.qualifier?.ref && isNamespaceImport(aliasLink.target.qualifier.ref) && aliasLink.target.qualifier.ref.alias).toBe('exampleimport2');
        if (!aliasLink || !isQualifiedReference(aliasLink.target) || !aliasLink.target.idea) {
            return;
        }
        expect(aliasLink.target.idea.ref?.name).toBe('myimportableIdea');
        expect(aliasLink.target.idea.error).toBeUndefined();
        expect(aliasLink.target.qualifier?.error).toBeUndefined();
    });

    // rq:["../../../reqlan rq/language/syntax.rq".reference_qualified]
    test('resolve import path in qualified wikilink', async () => {
        const documents = await parseDocumentsTogether(['main.rq', 'exampleimport.rq', 'sub idea.rq']);
        document = documents.find(entry => entry.uri.path.endsWith('sub idea.rq'));

        expect(document).toBeDefined();
        if (!document) {
            return;
        }

        const pathLink = [...AstUtils.streamAst(document.parseResult.value)]
            .filter(isWikiLink)
            .find(link => isQualifiedReference(link.target) && link.target.path?.ref && isNamespaceImport(link.target.path.ref));

        expect(pathLink && isQualifiedReference(pathLink.target) && pathLink.target.path?.ref && isNamespaceImport(pathLink.target.path.ref) && pathLink.target.path.ref.path).toBe('./exampleimport.rq');
        if (!pathLink || !isQualifiedReference(pathLink.target) || !pathLink.target.idea) {
            return;
        }
        expect(pathLink.target.idea.ref?.name).toBe('myimportableIdea');
        expect(pathLink.target.idea.error).toBeUndefined();
        expect(pathLink.target.path?.error).toBeUndefined();
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax.rq".syntax_features]
    test('go to definition on import path opens source file', async () => {
        const documents = await parseDocumentsTogether(['exampleimport.rq', 'sub idea.rq']);
        const subDocument = documents.find(entry => entry.uri.path.endsWith('sub idea.rq'));
        const importedDocument = documents.find(entry => entry.uri.path.endsWith('exampleimport.rq'));

        expect(subDocument).toBeDefined();
        expect(importedDocument).toBeDefined();
        if (!subDocument || !importedDocument) {
            return;
        }

        const importDecl = subDocument.parseResult.value.imports.find(
            entry => isNamespaceImport(entry) && entry.path === './exampleimport.rq' && !entry.alias
        );
        expect(importDecl).toBeDefined();
        if (!importDecl) {
            return;
        }

        const pathNode = GrammarUtils.findNodeForProperty(importDecl.$cstNode, 'path');
        expect(pathNode).toBeDefined();
        if (!pathNode) {
            return;
        }

        const links = await services.Reqlan.lsp.DefinitionProvider?.getDefinition(subDocument, {
            textDocument: { uri: subDocument.textDocument.uri },
            position: subDocument.textDocument.positionAt(pathNode.offset)
        });

        expect(links).toHaveLength(1);
        expect(links?.[0].targetUri).toBe(importedDocument.textDocument.uri);
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax.rq".syntax_features]
    test('go to definition on wikilink import path opens source file', async () => {
        const documents = await parseDocumentsTogether(['main.rq', 'exampleimport.rq', 'sub idea.rq']);
        const subDocument = documents.find(entry => entry.uri.path.endsWith('sub idea.rq'));
        const importedDocument = documents.find(entry => entry.uri.path.endsWith('exampleimport.rq'));

        expect(subDocument).toBeDefined();
        expect(importedDocument).toBeDefined();
        if (!subDocument || !importedDocument) {
            return;
        }

        const pathLink = [...AstUtils.streamAst(subDocument.parseResult.value)]
            .filter(isWikiLink)
            .map(link => link.target)
            .find((target): target is QualifiedReference => isQualifiedReference(target) && !!target.path?.ref);

        expect(pathLink?.path?.ref).toBeDefined();
        if (!pathLink?.path?.$refNode) {
            return;
        }

        const links = await services.Reqlan.lsp.DefinitionProvider?.getDefinition(subDocument, {
            textDocument: { uri: subDocument.textDocument.uri },
            position: subDocument.textDocument.positionAt(pathLink.path.$refNode.offset)
        });

        expect(links).toHaveLength(1);
        expect(links?.[0].targetUri).toBe(importedDocument.textDocument.uri);
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax.rq".syntax_features]
    test('go to definition on wikilink idea still opens idea declaration', async () => {
        const documents = await parseDocumentsTogether(['main.rq', 'exampleimport.rq', 'sub idea.rq']);
        const subDocument = documents.find(entry => entry.uri.path.endsWith('sub idea.rq'));
        const importedDocument = documents.find(entry => entry.uri.path.endsWith('exampleimport.rq'));

        expect(subDocument).toBeDefined();
        expect(importedDocument).toBeDefined();
        if (!subDocument || !importedDocument) {
            return;
        }

        const ideaLink = [...AstUtils.streamAst(subDocument.parseResult.value)]
            .filter(isWikiLink)
            .map(link => link.target)
            .find((target): target is QualifiedReference => isQualifiedReference(target) && !!target.path?.ref);

        expect(ideaLink?.idea?.$refNode).toBeDefined();
        if (!ideaLink?.idea?.$refNode) {
            return;
        }

        const links = await services.Reqlan.lsp.DefinitionProvider?.getDefinition(subDocument, {
            textDocument: { uri: subDocument.textDocument.uri },
            position: subDocument.textDocument.positionAt(ideaLink.idea.$refNode.offset)
        });

        expect(links).toHaveLength(1);
        expect(links?.[0].targetUri).toBe(importedDocument.textDocument.uri);
        expect(importedDocument.textDocument.getText(links![0].targetSelectionRange!)).toBe('myimportableIdea');
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax.rq".refactor_support]
    // rq:["../../../reqlan rq/extension/mutation/refactor_support.rq".refactor_symbol_rename]
    test('rename finds import path declaration and qualified wikilink references', async () => {
        const documents = await parseDocumentsTogether(['main.rq', 'exampleimport.rq', 'sub idea.rq']);
        document = documents.find(entry => entry.uri.path.endsWith('sub idea.rq'));

        expect(document).toBeDefined();
        if (!document) {
            return;
        }

        const importDecl = document.parseResult.value.imports.find(
            entry => isNamespaceImport(entry) && entry.path === './exampleimport.rq' && !entry.alias
        );
        expect(importDecl).toBeDefined();
        if (!importDecl) {
            return;
        }

        const references = services.Reqlan.references.References
            .findReferences(importDecl, { includeDeclaration: true })
            .toArray();
        const pathTexts = references
            .map(reference => document!.textDocument.getText(reference.segment.range))
            .filter(text => text.includes('exampleimport.rq'));
        expect(pathTexts.length).toBeGreaterThanOrEqual(2);
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax.rq".refactor_support]
    // rq:["../../../reqlan rq/extension/mutation/refactor_support.rq".refactor_symbol_rename]
    test('rename finds import alias declaration and qualified wikilink references', async () => {
        const documents = await parseDocumentsTogether(['exampleimport2.rq', 'sub idea.rq']);
        document = documents.find(entry => entry.uri.path.endsWith('sub idea.rq'));

        expect(document).toBeDefined();
        if (!document) {
            return;
        }

        const importDecl = document.parseResult.value.imports.find(
            entry => isNamespaceImport(entry) && entry.alias === 'exampleimport2'
        );
        expect(importDecl).toBeDefined();
        if (!importDecl) {
            return;
        }

        const references = services.Reqlan.references.References
            .findReferences(importDecl, { includeDeclaration: true })
            .toArray();
        const texts = references.map(reference => document!.textDocument.getText(reference.segment.range));
        expect(texts.filter(text => text === 'exampleimport2').length).toBeGreaterThanOrEqual(2);
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax.rq".sensible_alias_support]
    test('import idea reference resolves to imported file when local idea shares name', async () => {
        const subreqs = services.shared.workspace.LangiumDocumentFactory.fromString(
            'myidea imported body',
            URI.parse('file:///tmp/subreqs.rq')
        ) as LangiumDocument<Model>;
        const consumer = services.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                from "subreqs.rq" import myidea as myideaalias
                myidea local body
            `,
            URI.parse('file:///tmp/consumer.rq')
        ) as LangiumDocument<Model>;
        services.shared.workspace.LangiumDocuments.addDocument(subreqs);
        services.shared.workspace.LangiumDocuments.addDocument(consumer);
        await services.shared.workspace.DocumentBuilder.build([subreqs, consumer], { validation: false });

        const fromImport = consumer.parseResult.value.imports.find(isFromImport);
        const localIdea = consumer.parseResult.value.elements.find(
            element => isOneLinerIdea(element) && element.name === 'myidea'
        );

        expect(fromImport?.specifiers[0]?.idea.ref && AstUtils.getDocument(fromImport.specifiers[0].idea.ref).uri.path).toBe('/tmp/subreqs.rq');
        expect(fromImport?.specifiers[0]?.idea.ref?.name).toBe('myidea');
        expect(localIdea).toBeDefined();
        expect(fromImport?.specifiers[0]?.idea.ref).not.toBe(localIdea);
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax.rq".refactor_support]
    // rq:["../../../reqlan rq/extension/mutation/refactor_support.rq".refactor_symbol_rename]
    test('rename finds all idea references including wikilinks', async () => {
        document = await parse(`alpha {
    see [[beta]]
}
beta {
    see [[alpha]]
}`);
        await services.shared.workspace.DocumentBuilder.build([document], { validation: false });

        const beta = [...AstUtils.streamAst(document.parseResult.value)].find(
            node => isIdea(node) && node.name === 'beta'
        );
        expect(beta && isIdea(beta)).toBe(true);
        if (!beta || !isIdea(beta)) {
            return;
        }

        const references = services.Reqlan.references.References
            .findReferences(beta, { includeDeclaration: true })
            .toArray();
        const texts = references.map(reference => document!.textDocument.getText(reference.segment.range));
        expect(texts.filter(text => text === 'beta').length).toBeGreaterThanOrEqual(2);
    });

    // rq:["../../../reqlan rq/language/syntax.rq".same_file_reference]
    test('resolve forward reference to later idea in the same file', async () => {
        document = await parse(`earlier {
    see [later_idea] before it is declared.
}
later_idea {
    body
}`);
        await services.shared.workspace.DocumentBuilder.build([document], { validation: true });

        const bracketRef = [...AstUtils.streamAst(document.parseResult.value)]
            .filter(isBracketReference)[0];
        expect(bracketRef).toBeDefined();
        const target = bracketRef?.target;
        expect(isLocalReference(target) && target.idea?.ref?.name).toBe('later_idea');
        expect(isLocalReference(target) ? target.idea?.error : undefined).toBeUndefined();

        const unresolved = (document.diagnostics ?? []).filter(
            diagnostic => typeof diagnostic.message === 'string'
                && diagnostic.message.includes('Could not resolve reference')
        );
        expect(unresolved).toHaveLength(0);
    });

    // rq:["../../../reqlan rq/language/syntax.rq".same_file_reference]
    test('resolve circular same-file references', async () => {
        document = await parse(`alpha {
    see [[beta]]
}
beta {
    see [[alpha]]
}`);
        await services.shared.workspace.DocumentBuilder.build([document], { validation: true });

        const wikilinks = [...AstUtils.streamAst(document.parseResult.value)].filter(isWikiLink);
        expect(wikilinks).toHaveLength(2);
        for (const link of wikilinks) {
            const target = link.target;
            if (isLocalReference(target)) {
                expect(target.idea?.error).toBeUndefined();
                expect(target.idea?.ref?.name).toBeDefined();
            }
        }

        const unresolved = (document.diagnostics ?? []).filter(
            diagnostic => typeof diagnostic.message === 'string'
                && diagnostic.message.includes('Could not resolve reference')
        );
        expect(unresolved).toHaveLength(0);
    });

    // rq:["../../../reqlan rq/language/syntax.rq".same_file_reference]
    // rq:["../../../reqlan rq/language/syntax.rq".reference_resolution_order]
    test('resolve forward reference to later ideaset in the same file', async () => {
        document = await parse(`hierarchy_of_truth {
    see [workspace_packages], [language_runtime], and [product_map].
}
workspace_packages (
    monorepo
)
language_runtime (
    grammar_and_parser
)
product_map (
    extension_surfaces
)
monorepo { body }
grammar_and_parser { body }
extension_surfaces { body }`);
        await services.shared.workspace.DocumentBuilder.build([document], { validation: true });

        const names = [...AstUtils.streamAst(document.parseResult.value)]
            .filter(isBracketReference)
            .map(ref => ref.target)
            .filter(isLocalReference)
            .map(target => target.idea?.ref?.name);
        expect(names).toEqual(['workspace_packages', 'language_runtime', 'product_map']);

        const unresolved = (document.diagnostics ?? []).filter(
            diagnostic => typeof diagnostic.message === 'string'
                && diagnostic.message.includes('Could not resolve reference')
        );
        expect(unresolved).toHaveLength(0);
    });

    // rq:["../../../reqlan rq/language/syntax.rq".reference_resolution_order]
    test('resolve local ideaset before imports', async () => {
        const imported = services.shared.workspace.LangiumDocumentFactory.fromString(
            'other_set (\n    leaf\n)\nleaf { body }',
            URI.parse('file:///tmp/imported.rq')
        ) as LangiumDocument<Model>;
        const consumer = services.shared.workspace.LangiumDocumentFactory.fromString(
            `from "imported.rq" import other_set
host {
    see [local_set]
}
local_set (
    host
)`,
            URI.parse('file:///tmp/consumer.rq')
        ) as LangiumDocument<Model>;
        services.shared.workspace.LangiumDocuments.addDocument(imported);
        services.shared.workspace.LangiumDocuments.addDocument(consumer);
        await services.shared.workspace.DocumentBuilder.build([imported, consumer], { validation: true });
        document = consumer;

        const localSet = consumer.parseResult.value.elements.find(
            element => isIdeaSet(element) && element.name === 'local_set'
        );
        const bracketRef = [...AstUtils.streamAst(consumer.parseResult.value)]
            .filter(isBracketReference)[0];
        const target = bracketRef?.target;
        expect(isLocalReference(target) && target.idea?.ref).toBe(localSet);

        const unresolved = (consumer.diagnostics ?? []).filter(
            diagnostic => typeof diagnostic.message === 'string'
                && diagnostic.message.includes('Could not resolve reference')
                && diagnostic.message.includes('local_set')
        );
        expect(unresolved).toHaveLength(0);
    });

    // rq:["../../../reqlan rq/language/syntax.rq".reference_brackets]
    test('resolve ideaset member forward reference', async () => {
        document = await parse(`demo {
    see [my_ideaset.later_member]
}
my_ideaset (
    later_member
)
later_member {
    body
}`);
        await services.shared.workspace.DocumentBuilder.build([document], { validation: true });

        const bracketRef = [...AstUtils.streamAst(document.parseResult.value)]
            .filter(isBracketReference)[0];
        const target = bracketRef?.target;
        const qualifierRef = isQualifiedReference(target) ? (target.qualifier?.ref as unknown) : undefined;
        expect(qualifierRef && isIdeaSet(qualifierRef) && qualifierRef.name).toBe('my_ideaset');
        expect(isQualifiedReference(target) && target.idea?.ref?.name).toBe('later_member');

        const unresolved = (document.diagnostics ?? []).filter(
            diagnostic => typeof diagnostic.message === 'string'
                && diagnostic.message.includes('Could not resolve reference')
        );
        expect(unresolved).toHaveLength(0);
    });

    // rq:["../../../reqlan rq/language/syntax.rq".references_to_subidea]
    test('resolve ideaset-qualified bracket reference to member leaf not ideaset', async () => {
        document = await parse(`references_to_subidea {
    It should be acceptable to reference [example_ideaset.subidea1]
}
subidea1 hello
example_ideaset (
    subidea1
)`);
        await services.shared.workspace.DocumentBuilder.build([document], { validation: true });

        const bracketRef = [...AstUtils.streamAst(document.parseResult.value)]
            .filter(isBracketReference)[0];
        const target = bracketRef?.target;
        expect(isQualifiedReference(target)).toBe(true);
        if (!isQualifiedReference(target)) {
            return;
        }
        const qualifierRef = target.qualifier?.ref as unknown;
        expect(qualifierRef && isIdeaSet(qualifierRef) && qualifierRef.name).toBe('example_ideaset');
        expect(target.idea?.ref?.name).toBe('subidea1');
        expect(isIdeaSet(target.idea?.ref as unknown)).toBe(false);

        const unresolved = (document.diagnostics ?? []).filter(
            diagnostic => typeof diagnostic.message === 'string'
                && diagnostic.message.includes('Could not resolve reference')
        );
        expect(unresolved).toHaveLength(0);
    });

    // rq:["../../../reqlan rq/language/imports.rq".anonymous_imports_allowed]
    test('resolve anonymous import in bracket reference without import statement', async () => {
        const ontologyDir = join(repoDir, 'reqlan rq');
        const consumer = services.shared.workspace.LangiumDocumentFactory.fromString(
            `syntax_whitespace {
                see ["./ontology.rq".attribute]
            }`,
            URI.parse(pathToFileURL(join(ontologyDir, 'consumer.rq')).href)
        ) as LangiumDocument<Model>;
        const ontology = services.shared.workspace.LangiumDocumentFactory.fromString(
            readFileSync(join(ontologyDir, 'ontology.rq'), 'utf8'),
            URI.parse(pathToFileURL(join(ontologyDir, 'ontology.rq')).href)
        ) as LangiumDocument<Model>;
        services.shared.workspace.LangiumDocuments.addDocument(ontology);
        services.shared.workspace.LangiumDocuments.addDocument(consumer);
        await services.shared.workspace.DocumentBuilder.build([ontology, consumer], { validation: false });

        const bracketRef = [...AstUtils.streamAst(consumer.parseResult.value)]
            .filter(isBracketReference)
            .find(ref => isQualifiedReference(ref.target));

        expect(bracketRef && isQualifiedReference(bracketRef.target)).toBe(true);
        if (!bracketRef || !isQualifiedReference(bracketRef.target) || !bracketRef.target.idea) {
            return;
        }
        expect(bracketRef.target.path?.ref).toBeUndefined();
        expect(bracketRef.target.idea.ref?.name).toBe('attribute');
        expect(bracketRef.target.idea.error).toBeUndefined();
        expect(AstUtils.getDocument(bracketRef.target.idea.ref!).uri.path).toContain('ontology.rq');
    });

    // rq:["../../../reqlan rq/language/imports.rq".anonymous_imports_allowed]
    // rq:["../../../reqlan rq/language/syntax.rq".reference_qualified]
    test('quoted-path qualified idea is not limited to from-import specifiers', async () => {
        const lib = services.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                imported_name {
                    bound by from-import
                }
                other_name {
                    must stay reachable through the quoted path
                }
            `,
            URI.parse('file:///tmp/lib.rq')
        ) as LangiumDocument<Model>;
        const consumer = services.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                from "./lib.rq" import imported_name

                consumer {
                    see ["./lib.rq".other_name]
                }
            `,
            URI.parse('file:///tmp/consumer.rq')
        ) as LangiumDocument<Model>;
        services.shared.workspace.LangiumDocuments.addDocument(lib);
        services.shared.workspace.LangiumDocuments.addDocument(consumer);
        await services.shared.workspace.DocumentBuilder.build([lib, consumer], { validation: true });
        document = consumer;

        const bracketRef = [...AstUtils.streamAst(consumer.parseResult.value)]
            .filter(isBracketReference)
            .find(ref => isQualifiedReference(ref.target) && ref.target.idea?.$refText === 'other_name');
        expect(isQualifiedReference(bracketRef?.target) && bracketRef.target.idea?.ref?.name).toBe('other_name');
        expect(isQualifiedReference(bracketRef?.target) ? bracketRef.target.idea?.error : 'missing').toBeUndefined();

        const unresolved = (consumer.diagnostics ?? []).filter(
            diagnostic => typeof diagnostic.message === 'string'
                && diagnostic.message.includes("Could not resolve reference to IdeaDeclaration named 'other_name'")
        );
        expect(unresolved).toHaveLength(0);
    });

    // rq:["../../../reqlan rq/language/imports.rq".anonymous_imports_allowed]
    // rq:["../../../reqlan rq/language/syntax.rq".reference_qualified]
    test('quoted-path qualified idea is not limited to a qualified import of the same file', async () => {
        const lib = services.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                imported_name {
                    bound by qualified import
                }
                other_name {
                    must stay reachable through the quoted path
                }
                bundle (
                    imported_name
                )
            `,
            URI.parse('file:///tmp/lib.rq')
        ) as LangiumDocument<Model>;
        const consumer = services.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                import "./lib.rq".bundle.imported_name

                consumer {
                    see ["./lib.rq".other_name]
                }
            `,
            URI.parse('file:///tmp/consumer.rq')
        ) as LangiumDocument<Model>;
        services.shared.workspace.LangiumDocuments.addDocument(lib);
        services.shared.workspace.LangiumDocuments.addDocument(consumer);
        await services.shared.workspace.DocumentBuilder.build([lib, consumer], { validation: true });
        document = consumer;

        const bracketRef = [...AstUtils.streamAst(consumer.parseResult.value)]
            .filter(isBracketReference)
            .find(ref => isQualifiedReference(ref.target) && ref.target.idea?.$refText === 'other_name');
        expect(isQualifiedReference(bracketRef?.target) && bracketRef.target.idea?.ref?.name).toBe('other_name');
        expect(isQualifiedReference(bracketRef?.target) ? bracketRef.target.idea?.error : 'missing').toBeUndefined();
    });

    // rq:["../../../reqlan rq/language/imports.rq".anonymous_imports_allowed]
    // rq:["../../../reqlan rq/indexer/sqlite-schema.rq".edges_table]
    test('sqlite-schema quoted path reaches indexer ideas that are not from-imported', async () => {
        const indexerDir = join(repoDir, 'reqlan rq/indexer');
        const indexerPath = join(indexerDir, 'indexer.rq');
        const schemaPath = join(indexerDir, 'sqlite-schema.rq');
        const indexer = services.shared.workspace.LangiumDocumentFactory.fromString(
            readFileSync(indexerPath, 'utf8'),
            URI.parse(pathToFileURL(indexerPath).href)
        ) as LangiumDocument<Model>;
        const schema = services.shared.workspace.LangiumDocumentFactory.fromString(
            readFileSync(schemaPath, 'utf8'),
            URI.parse(pathToFileURL(schemaPath).href)
        ) as LangiumDocument<Model>;
        services.shared.workspace.LangiumDocuments.addDocument(indexer);
        services.shared.workspace.LangiumDocuments.addDocument(schema);
        await services.shared.workspace.DocumentBuilder.build([indexer, schema], { validation: true });
        document = schema;

        const ideaRefs = [...AstUtils.streamAst(schema.parseResult.value)]
            .filter(isQualifiedReference)
            .filter(target =>
                target.idea?.$refText === 'wildcard_reference_edges'
                || target.idea?.$refText === 'index_code_files'
            );
        expect(ideaRefs.map(target => target.idea?.ref?.name).sort()).toEqual([
            'index_code_files',
            'index_code_files',
            'wildcard_reference_edges'
        ]);
        for (const target of ideaRefs) {
            expect(target.idea?.error).toBeUndefined();
        }
    });

    // rq:["../../../reqlan rq/language/imports.rq".anonymous_imports_allowed]
    test('go to definition on anonymous import path opens source file', async () => {
        const ontologyDir = join(repoDir, 'reqlan rq');
        const consumer = services.shared.workspace.LangiumDocumentFactory.fromString(
            `demo {
                see ["./ontology.rq".attribute]
            }`,
            URI.parse(pathToFileURL(join(ontologyDir, 'consumer.rq')).href)
        ) as LangiumDocument<Model>;
        const ontology = services.shared.workspace.LangiumDocumentFactory.fromString(
            readFileSync(join(ontologyDir, 'ontology.rq'), 'utf8'),
            URI.parse(pathToFileURL(join(ontologyDir, 'ontology.rq')).href)
        ) as LangiumDocument<Model>;
        services.shared.workspace.LangiumDocuments.addDocument(ontology);
        services.shared.workspace.LangiumDocuments.addDocument(consumer);
        await services.shared.workspace.DocumentBuilder.build([ontology, consumer], { validation: false });

        const bracketRef = [...AstUtils.streamAst(consumer.parseResult.value)]
            .filter(isBracketReference)
            .find(ref => isQualifiedReference(ref.target) && ref.target.path?.$refNode);

        expect(bracketRef).toBeDefined();
        if (!bracketRef || !isQualifiedReference(bracketRef.target)) {
            return;
        }

        const pathNode = GrammarUtils.findNodeForProperty(bracketRef.target.$cstNode, 'path');
        expect(pathNode).toBeDefined();
        if (!pathNode) {
            return;
        }

        const offset = pathNode.offset + 2;
        expect(offset).toBeGreaterThanOrEqual(pathNode.offset);
        expect(offset).toBeLessThan(pathNode.end);
        expect(bracketRef.target.path?.ref).toBeUndefined();

        const links = await services.Reqlan.lsp.DefinitionProvider?.getDefinition(consumer, {
            textDocument: { uri: consumer.textDocument.uri },
            position: consumer.textDocument.positionAt(offset)
        });

        expect(links).toHaveLength(1);
        expect(links?.[0].targetUri).toBe(ontology.textDocument.uri);
    });

    // rq:["../../../reqlan rq/language/imports.rq".anonymous_imports_allowed]
    test('go to definition on anonymous import idea opens idea declaration', async () => {
        const ontologyDir = join(repoDir, 'reqlan rq');
        const consumer = services.shared.workspace.LangiumDocumentFactory.fromString(
            `demo {
                see ["./ontology.rq".attribute]
            }`,
            URI.parse(pathToFileURL(join(ontologyDir, 'consumer.rq')).href)
        ) as LangiumDocument<Model>;
        const ontology = services.shared.workspace.LangiumDocumentFactory.fromString(
            readFileSync(join(ontologyDir, 'ontology.rq'), 'utf8'),
            URI.parse(pathToFileURL(join(ontologyDir, 'ontology.rq')).href)
        ) as LangiumDocument<Model>;
        services.shared.workspace.LangiumDocuments.addDocument(ontology);
        services.shared.workspace.LangiumDocuments.addDocument(consumer);
        await services.shared.workspace.DocumentBuilder.build([ontology, consumer], { validation: false });

        const bracketRef = [...AstUtils.streamAst(consumer.parseResult.value)]
            .filter(isBracketReference)
            .find(ref => isQualifiedReference(ref.target) && ref.target.idea?.$refNode);

        expect(bracketRef).toBeDefined();
        if (!bracketRef || !isQualifiedReference(bracketRef.target) || !bracketRef.target.idea?.$refNode) {
            return;
        }

        const links = await services.Reqlan.lsp.DefinitionProvider?.getDefinition(consumer, {
            textDocument: { uri: consumer.textDocument.uri },
            position: consumer.textDocument.positionAt(bracketRef.target.idea.$refNode.offset)
        });

        expect(links).toHaveLength(1);
        expect(links?.[0].targetUri).toBe(ontology.textDocument.uri);
        expect(ontology.textDocument.getText(links![0].targetSelectionRange!)).toBe('attribute');
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax.rq".file_references]
    test('file reference anchors link and go to the anchor text', { timeout: 15_000 }, async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const featuresPath = join(repoDir, 'reqlan rq/extension/language/syntax/features-syntax.rq');
        const validatingPath = join(repoDir, 'packages/language/test/validating.test.ts');
        const anchor = 'reports duplicate when local idea shares unaliased import binding';
        const validatingText = readFileSync(validatingPath, 'utf8');
        const found = findAnchorInText(validatingText, anchor);
        expect(found.count).toBe(1);
        const testLine = validatingText.slice(0, found.offset).split('\n').length - 1;

        const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            readFileSync(featuresPath, 'utf8'),
            URI.parse(pathToFileURL(featuresPath).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(document);
        await fileServices.shared.workspace.DocumentBuilder.build([document], { validation: false });

        const links = await fileServices.Reqlan.lsp.DocumentLinkProvider?.getDocumentLinks(document, {
            textDocument: { uri: document.textDocument.uri }
        });
        const expectedLineFragment = `#L${testLine + 1}`;
        const anchorLink = links?.find(link =>
            link.target?.includes('validating.test.ts') && link.target.includes(expectedLineFragment)
        );
        expect(anchorLink).toBeDefined();
        expect(document.textDocument.getText(anchorLink!.range)).toBe(anchor);

        const definitions = await fileServices.Reqlan.lsp.DefinitionProvider?.getDefinition(document, {
            textDocument: { uri: document.textDocument.uri },
            position: { line: anchorLink!.range.start.line, character: anchorLink!.range.start.character + 5 }
        });
        expect(definitions).toHaveLength(1);
        expect(definitions?.[0].targetUri).toContain('validating.test.ts');
        const target = definitions![0].targetSelectionRange!;
        expect(target.start.line).toBe(testLine);
        expect(validatingText.split('\n')[testLine].slice(target.start.character, target.end.character)).toBe(anchor);
    });

    async function buildAnchorDocuments(files: Record<string, string>): Promise<LangiumDocument<Model>[]> {
        const documents = Object.entries(files).map(([path, text]) => {
            const doc = services.shared.workspace.LangiumDocumentFactory.fromString(text, URI.parse(`file:///anchors/${path}`)) as LangiumDocument<Model>;
            services.shared.workspace.LangiumDocuments.addDocument(doc);
            return doc;
        });
        await services.shared.workspace.DocumentBuilder.build(documents, { validation: false });
        return documents;
    }

    function anchoredLinks(doc: LangiumDocument<Model>) {
        return collectFileLinks(doc, services.shared.workspace.LangiumDocuments, services.shared.workspace.FileSystemProvider)
            .filter(link => link.anchor);
    }

    // rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
    test('file reference anchor ranges skip escaped quotes', async () => {
        const [source, target] = await buildAnchorDocuments({
            'source.rq': 'source {\n    see [".\\/target.rq:say \\"hi\\""]\n}\n',
            'target.rq': 'target {\n    say "hi" once\n}\n'
        });

        const [link] = anchoredLinks(source);
        expect(source.textDocument.getText(link.sourceRange)).toBe('.\\/target.rq');
        expect(source.textDocument.getText(link.anchor!.sourceRange)).toBe('say \\"hi\\"');
        expect(link.anchor?.count).toBe(1);
        expect(target.textDocument.getText(link.anchor!.targetRange!)).toBe('say "hi"');
    });

    // rq:["../../../reqlan rq/language/syntax.rq".reference_file_anchor]
    test("self-reference anchors ignore the reference's own occurrence", async () => {
        const [source] = await buildAnchorDocuments({
            'self.rq': s`
                self_ref {
                    see ["./self.rq:unique marker"] and ["./self.rq:lonely anchor"]
                }
                other {
                    unique marker
                }
            `
        });

        const anchors = anchoredLinks(source).map(link => link.anchor!);
        expect(anchors.map(anchor => [anchor.text, anchor.count])).toEqual([['unique marker', 1], ['lonely anchor', 0]]);
        expect(anchors[0].targetRange?.start.line).toBe(4);
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax.rq".file_references]
    test('classifyReferenceUri treats existing directories as folders', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const fixturesDir = join(repoDir, 'packages/language/test/fixtures/folder-reference');
        const targetDir = join(fixturesDir, 'module');
        mkdirSync(targetDir, { recursive: true });
        const sourcePath = join(fixturesDir, 'source.rq');
        const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                folder_reference {
                    see ["./module"]
                }
            `,
            URI.parse(pathToFileURL(sourcePath).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(document);
        await fileServices.shared.workspace.DocumentBuilder.build([document], { validation: false });

        const targetUri = resolveFileUri('./module', document);
        const resolution = classifyReferenceUri(
            targetUri,
            fileServices.shared.workspace.LangiumDocuments,
            fileServices.shared.workspace.FileSystemProvider
        );
        expect(resolution).toBe('folder');
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax.rq".file_references]
    test('folder file references resolve without reading the directory as a file', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const fixturesDir = join(repoDir, 'packages/language/test/fixtures/folder-reference');
        const targetDir = join(fixturesDir, 'module');
        mkdirSync(targetDir, { recursive: true });
        const sourcePath = join(fixturesDir, 'source.rq');
        const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                folder_reference {
                    see ["./module"]
                }
            `,
            URI.parse(pathToFileURL(sourcePath).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(document);
        await fileServices.shared.workspace.DocumentBuilder.build([document], { validation: false });

        const position = { line: 1, character: 12 };

        const definitions = await fileServices.Reqlan.lsp.DefinitionProvider?.getDefinition(document, {
            textDocument: { uri: document.textDocument.uri },
            position
        });
        expect(definitions).toBeUndefined();

        const links = await fileServices.Reqlan.lsp.DocumentLinkProvider?.getDocumentLinks(document, {
            textDocument: { uri: document.textDocument.uri }
        });
        expect(links?.some(link => link.target?.includes('reqlan.openFolderReference'))).toBe(true);
    });

    // rq:["../../../reqlan rq/extension/language/support/features-imports.rq".import_folder_targets]
    test('folder import paths produce folder document links', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const fixturesDir = join(repoDir, 'packages/language/test/fixtures/folder-import');
        const targetDir = join(fixturesDir, 'target');
        mkdirSync(targetDir, { recursive: true });
        const sourcePath = join(fixturesDir, 'importer.rq');
        const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                import "./target" as folder_target

                ideas_summary {
                    assets from [folder_target]
                }
            `,
            URI.parse(pathToFileURL(sourcePath).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(document);
        await fileServices.shared.workspace.DocumentBuilder.build([document], { validation: true });

        const missingImportErrors = (document.diagnostics ?? []).filter(
            diagnostic => typeof diagnostic.message === 'string'
                && diagnostic.message.includes('Could not resolve import')
        );
        expect(missingImportErrors).toHaveLength(0);

        const links = await fileServices.Reqlan.lsp.DocumentLinkProvider?.getDocumentLinks(document, {
            textDocument: { uri: document.textDocument.uri }
        });
        expect(links?.some(link => link.target?.includes('reqlan.openFolderReference'))).toBe(true);
    });

    // rq:["../../../reqlan rq/extension/language/support/language-server-errors.rq".file_reference_errors]
    test('empty file references produce document links and warning diagnostics', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const fixturesDir = join(repoDir, 'packages/language/test/fixtures/file-ref-targets');
        mkdirSync(fixturesDir, { recursive: true });
        const sourcePath = join(fixturesDir, 'source.rq');
        const emptyPath = join(fixturesDir, 'empty.ts');
        writeFileSync(emptyPath, '');
        try {
            const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
                s`
                    empty_reference {
                        see ["./empty.ts"]
                    }
                `,
                URI.parse(pathToFileURL(sourcePath).href)
            ) as LangiumDocument<Model>;
            fileServices.shared.workspace.LangiumDocuments.addDocument(document);
            await fileServices.shared.workspace.DocumentBuilder.build([document], { validation: true });

            const linkProvider = new ReqlanDocumentLinkProvider(fileServices.Reqlan);
            const links = linkProvider.getDocumentLinks(document, {
                textDocument: { uri: document.textDocument.uri }
            });
            expect(links.some(link => link.target?.includes('empty.ts'))).toBe(true);

            const warnings = (document.diagnostics ?? []).filter(
                diagnostic => diagnostic.message === 'Referenced file is empty.'
            );
            expect(warnings).toHaveLength(1);
            expect(warnings[0]?.severity).toBe(2);

            const definitions = await fileServices.Reqlan.lsp.DefinitionProvider?.getDefinition(document, {
                textDocument: { uri: document.textDocument.uri },
                position: { line: 1, character: 12 }
            });
            expect(definitions).toHaveLength(1);
            expect(definitions?.[0].targetUri).toContain('empty.ts');
        } finally {
            unlinkSync(emptyPath);
        }
    });

    // rq:["../../../reqlan rq/extension/language/support/language-server-errors.rq".file_reference_errors]
    test('parse-error file references produce document links and warning diagnostics', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const fixturesDir = join(repoDir, 'packages/language/test/fixtures/file-ref-targets');
        mkdirSync(fixturesDir, { recursive: true });
        const sourcePath = join(fixturesDir, 'source.rq');
        const brokenPath = join(fixturesDir, 'broken.rq');
        writeFileSync(brokenPath, 'from "x" import');
        const targetDoc = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            'from "x" import',
            URI.parse(pathToFileURL(brokenPath).href)
        );
        try {
            const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
                s`
                    broken_reference {
                        see ["./broken.rq"]
                    }
                `,
                URI.parse(pathToFileURL(sourcePath).href)
            ) as LangiumDocument<Model>;
            fileServices.shared.workspace.LangiumDocuments.addDocument(targetDoc);
            fileServices.shared.workspace.LangiumDocuments.addDocument(document);
            await fileServices.shared.workspace.DocumentBuilder.build([targetDoc, document], { validation: true });

            expect(targetDoc.parseResult.parserErrors.length).toBeGreaterThan(0);

            const linkProvider = new ReqlanDocumentLinkProvider(fileServices.Reqlan);
            const links = linkProvider.getDocumentLinks(document, {
                textDocument: { uri: document.textDocument.uri }
            });
            expect(links.some(link => link.target?.includes('broken.rq'))).toBe(true);

            const warnings = (document.diagnostics ?? []).filter(
                diagnostic => diagnostic.message === 'Referenced file has parse errors.'
            );
            expect(warnings).toHaveLength(1);
            expect(warnings[0]?.severity).toBe(2);
        } finally {
            unlinkSync(brokenPath);
        }
    });

    // rq:["../../../reqlan rq/extension/language/support/language-server-errors.rq".file_reference_errors]
    test('missing file references do not produce document links', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const sourcePath = join(repoDir, 'reqlan rq/extension/language/syntax/features-syntax-highlighting.rq');
        const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                missing_reference {
                    see ["./does-not-exist.rq"]
                }
            `,
            URI.parse(pathToFileURL(sourcePath).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(document);
        await fileServices.shared.workspace.DocumentBuilder.build([document], { validation: true });

        const links = await fileServices.Reqlan.lsp.DocumentLinkProvider?.getDocumentLinks(document, {
            textDocument: { uri: document.textDocument.uri }
        });
        expect(links).toHaveLength(0);

        const missing = (document.diagnostics ?? []).filter(
            diagnostic => diagnostic.code === FILE_REFERENCE_MISSING
        );
        expect(missing).toHaveLength(1);
        expect(missing[0]?.severity).toBe(1);
        expect(missing[0]?.message).toBe(fileLinkMissingMessage('./does-not-exist.rq'));
    });

    // rq:["../../../reqlan rq/reference_types.rq".reference_edgecase]
    test('unbracketed quoted paths do not produce document links or missing-file diagnostics', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const sourcePath = join(repoDir, 'reqlan rq/extension/language/syntax/features-syntax-highlighting.rq');
        const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                missing_prose {
                    see "this is not a reference.rq"
                    and './also-not-a-reference.ts'
                    but this is: ["./does-not-exist.rq"]
                }
            `,
            URI.parse(pathToFileURL(sourcePath).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(document);
        await fileServices.shared.workspace.DocumentBuilder.build([document], { validation: true });

        const links = await fileServices.Reqlan.lsp.DocumentLinkProvider?.getDocumentLinks(document, {
            textDocument: { uri: document.textDocument.uri }
        });
        expect(links).toHaveLength(0);

        const missing = (document.diagnostics ?? []).filter(
            diagnostic => diagnostic.code === FILE_REFERENCE_MISSING
        );
        expect(missing).toHaveLength(1);
        expect(missing[0]?.message).toBe(fileLinkMissingMessage('./does-not-exist.rq'));
        expect(missing.every(diagnostic => !String(diagnostic.message).includes('this is not a reference.rq'))).toBe(true);
        expect(missing.every(diagnostic => !String(diagnostic.message).includes('also-not-a-reference.ts'))).toBe(true);
    });

    // rq:["../../../reqlan rq/extension/language/support/language-server-errors.rq".file_reference_errors]
    // rq:["../../../reqlan rq/language/syntax.rq".comment_reference_ignore]
    test('missing file reference errors are suppressed after //rq-ignore-error', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const sourcePath = join(repoDir, 'reqlan rq/extension/language/syntax/features-syntax-highlighting.rq');
        const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                missing_reference {
                    //rq-ignore-error
                    see ["./does-not-exist.rq"]
                }
            `,
            URI.parse(pathToFileURL(sourcePath).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(document);
        await fileServices.shared.workspace.DocumentBuilder.build([document], { validation: true });

        const missing = (document.diagnostics ?? []).filter(
            diagnostic => diagnostic.code === FILE_REFERENCE_MISSING
        );
        expect(missing).toHaveLength(0);
    });

    // rq:["../../../reqlan rq/extension/language/support/language-server-errors.rq".file_reference_errors]
    test('remote file references are not reported as missing', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const sourcePath = join(repoDir, 'reqlan rq/extension/language/syntax/features-syntax-highlighting.rq');
        const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                remote_reference {
                    see ["https://example.com/does-not-exist.ts"]
                }
            `,
            URI.parse(pathToFileURL(sourcePath).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(document);
        await fileServices.shared.workspace.DocumentBuilder.build([document], { validation: true });

        const missing = (document.diagnostics ?? []).filter(
            diagnostic => diagnostic.code === FILE_REFERENCE_MISSING
        );
        expect(missing).toHaveLength(0);
    });

    // rq:["../../../reqlan rq/reference_types.rq".url_reference]
    test('url references produce document links and no missing diagnostics', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const sourcePath = join(repoDir, 'reqlan rq/reference_types.rq');
        const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                url_reference {
                    this is a valid url reference [https://reqlan.com/].
                }
            `,
            URI.parse(pathToFileURL(sourcePath).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(document);
        await fileServices.shared.workspace.DocumentBuilder.build([document], { validation: true });

        const missing = (document.diagnostics ?? []).filter(
            diagnostic => diagnostic.code === FILE_REFERENCE_MISSING
                || (typeof diagnostic.message === 'string'
                    && diagnostic.message.includes('Could not resolve reference'))
        );
        expect(missing).toHaveLength(0);

        const links = await fileServices.Reqlan.lsp.DocumentLinkProvider?.getDocumentLinks(document, {
            textDocument: { uri: document.textDocument.uri }
        });
        expect(links?.some(link => link.target === 'https://reqlan.com/')).toBe(true);
    });

    // rq:["../../../reqlan rq/extension/language/comment-references/functional-code-comment-references.rq".references_in_functional_code_comments]
    test('comment references in source files resolve to rq ideas', async () => {
        const demoDir = join(repoDir, 'reqlan rq/extension/language/comment-references');
        const rqPath = join(demoDir, 'functional-code-comment-references.rq');
        const jsPath = join(demoDir, 'features-code-comment.text.js');
        const fileServices = createReqlanServices(NodeFileSystem);
        const rqDoc = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            readFileSync(rqPath, 'utf8'),
            URI.parse(pathToFileURL(rqPath).href)
        );
        const jsDoc = createSourceTextDocument(
            pathToFileURL(jsPath).href,
            readFileSync(jsPath, 'utf8')
        );
        fileServices.shared.workspace.LangiumDocuments.addDocument(rqDoc);
        await fileServices.shared.workspace.DocumentBuilder.build([rqDoc], { validation: false });

        const refs = findCommentReferencesInText(readFileSync(jsPath, 'utf8'));
        expect(refs.length).toBeGreaterThan(0);

        const links = findCommentDefinitionAtPosition(
            jsDoc,
            refs[0]!.range.start,
            fileServices.shared.workspace.LangiumDocuments
        );
        expect(links).toHaveLength(1);
        expect(links?.[0]?.targetUri).toBe(rqDoc.textDocument.uri);
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax.rq".file_references]
    test('resolve namespace import references to files', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const targetPath = join(repoDir, 'packages/extension/webviews/ideas-summary/components/IndexPanel.svelte');
        const sourcePath = join(repoDir, 'reqlan rq/extension/presentation/webview.rq');
        const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                import "${targetPath.replace(/\\/g, '/')}" as IndexPanel
                demo {
                    see [IndexPanel]
                }
            `,
            URI.parse(pathToFileURL(sourcePath).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(document);
        await fileServices.shared.workspace.DocumentBuilder.build([document], { validation: false });

        const namespaceRef = [...AstUtils.streamAst(document.parseResult.value)]
            .filter(isBracketReference)
            .map(ref => ref.target)
            .find((target): target is LocalReference | QualifiedReference =>
                (isLocalReference(target) || isQualifiedReference(target))
                && isNamespaceImportOnlyReference(target)
            );
        expect(namespaceRef).toBeDefined();
        if (!namespaceRef) {
            return;
        }
        expect(isNamespaceImportOnlyReference(namespaceRef)).toBe(true);

        const link = resolveNamespaceImportReferenceLink(
            namespaceRef,
            fileServices.shared.workspace.LangiumDocuments,
            fileServices.shared.workspace.FileSystemProvider
        );
        expect(link?.targetUri).toContain('IndexPanel.svelte');
    });

    // rq:["../../../reqlan rq/language/imports.rq".import_namespace]
    test('namespace import bracket reference links only the alias name', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const targetPath = join(repoDir, 'packages/extension/src/activity_bar_module/context-model.ts');
        const sourcePath = join(repoDir, 'reqlan rq/extension/local-context/context-scope.rq');
        const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                import "${targetPath.replace(/\\/g, '/')}" as context_model
                any_file_scope {
                    1. [any_file_scope] types and [context_model] builder.
                }
            `,
            URI.parse(pathToFileURL(sourcePath).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(document);
        await fileServices.shared.workspace.DocumentBuilder.build([document], { validation: false });

        const namespaceRef = [...AstUtils.streamAst(document.parseResult.value)]
            .filter(isBracketReference)
            .map(ref => ref.target)
            .find((target): target is LocalReference =>
                isLocalReference(target) && target.idea?.$refText === 'context_model'
            );
        expect(namespaceRef).toBeDefined();
        if (!namespaceRef) {
            return;
        }
        expect(isNamespaceImportOnlyReference(namespaceRef)).toBe(true);

        const link = resolveNamespaceImportReferenceLink(
            namespaceRef,
            fileServices.shared.workspace.LangiumDocuments,
            fileServices.shared.workspace.FileSystemProvider
        );
        expect(link?.targetUri).toContain('context-model.ts');
        expect(document.textDocument.getText(link!.sourceRange)).toBe('context_model');

        const documentLinks = await fileServices.Reqlan.lsp.DocumentLinkProvider?.getDocumentLinks(document, {
            textDocument: { uri: document.textDocument.uri }
        });
        const contextModelLink = documentLinks?.find(entry =>
            document.textDocument.getText(entry.range) === 'context_model'
        );
        expect(contextModelLink?.target).toContain('context-model.ts');

        const definitions = await fileServices.Reqlan.lsp.DefinitionProvider?.getDefinition(document, {
            textDocument: { uri: document.textDocument.uri },
            position: namespaceRef.idea!.$refNode!.range.start
        });
        expect(definitions).toHaveLength(1);
        expect(definitions?.[0].targetUri).toContain('context-model.ts');
        expect(definitions?.[0].targetSelectionRange?.start).toEqual({ line: 0, character: 0 });
    });

    // rq:["../../../reqlan rq/language/imports.rq".anonymous_imports_allowed]
    test('collectFileLinks skips anonymous path links when CST range is missing', async () => {
        const ontologyDir = join(repoDir, 'reqlan rq');
        const fileServices = createReqlanServices(NodeFileSystem);
        const consumer = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            `demo {
                see ["./ontology.rq".attribute]
            }`,
            URI.parse(pathToFileURL(join(ontologyDir, 'consumer.rq')).href)
        ) as LangiumDocument<Model>;
        const ontology = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            readFileSync(join(ontologyDir, 'ontology.rq'), 'utf8'),
            URI.parse(pathToFileURL(join(ontologyDir, 'ontology.rq')).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(ontology);
        fileServices.shared.workspace.LangiumDocuments.addDocument(consumer);
        await fileServices.shared.workspace.DocumentBuilder.build([ontology, consumer], { validation: true });

        const bracketRef = [...AstUtils.streamAst(consumer.parseResult.value)]
            .filter(isBracketReference)
            .find(ref => isQualifiedReference(ref.target) && ref.target.path?.$refNode);
        expect(bracketRef).toBeDefined();
        if (!bracketRef || !isQualifiedReference(bracketRef.target) || !bracketRef.target.path?.$refNode) {
            return;
        }

        Object.defineProperty(bracketRef.target.path.$refNode, 'range', {
            configurable: true,
            get: () => undefined
        });

        expect(() => collectFileLinks(
            consumer,
            fileServices.shared.workspace.LangiumDocuments,
            fileServices.shared.workspace.FileSystemProvider
        )).not.toThrow();
    });

    // rq:["../../../reqlan rq/language/imports.rq".anonymous_imports_allowed]
    test('does not report linking error for anonymous import path only', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const brandPath = join(repoDir, 'reqlan rq/brand.rq');
        const consumerPath = join(repoDir, 'reqlan rq/site/_anon_import_fixture.rq');
        const consumer = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            `site_brand {
                must be aligned with ["../brand.rq"]
            }`,
            URI.parse(pathToFileURL(consumerPath).href)
        ) as LangiumDocument<Model>;
        const brand = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            readFileSync(brandPath, 'utf8'),
            URI.parse(pathToFileURL(brandPath).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(brand);
        fileServices.shared.workspace.LangiumDocuments.addDocument(consumer);
        await fileServices.shared.workspace.DocumentBuilder.build([brand, consumer], { validation: true });

        const importPathErrors = (consumer.diagnostics ?? []).filter(
            diagnostic => typeof diagnostic.message === 'string'
                && diagnostic.message.includes("Could not resolve reference to Import")
        );
        expect(importPathErrors).toHaveLength(0);
    });

    // rq:["../../../reqlan rq/language/imports.rq".anonymous_imports_allowed]
    test('does not report linking error for anonymous import path with idea', async () => {
        const ontologyDir = join(repoDir, 'reqlan rq');
        const fileServices = createReqlanServices(NodeFileSystem);
        const consumer = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            `syntax_whitespace {
                see ["./ontology.rq".attribute]
            }`,
            URI.parse(pathToFileURL(join(ontologyDir, 'consumer.rq')).href)
        ) as LangiumDocument<Model>;
        const ontology = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            readFileSync(join(ontologyDir, 'ontology.rq'), 'utf8'),
            URI.parse(pathToFileURL(join(ontologyDir, 'ontology.rq')).href)
        ) as LangiumDocument<Model>;

        fileServices.shared.workspace.LangiumDocuments.addDocument(ontology);
        fileServices.shared.workspace.LangiumDocuments.addDocument(consumer);
        await fileServices.shared.workspace.DocumentBuilder.build([ontology, consumer], { validation: true });

        const importPathErrors = (consumer.diagnostics ?? []).filter(
            diagnostic => typeof diagnostic.message === 'string'
                && diagnostic.message.includes("Could not resolve reference to Import")
        );
        expect(importPathErrors).toHaveLength(0);
    });

    // rq:["../../../reqlan rq/language/imports.rq".import_namespace]
    test('does not report linking error for bare namespace alias references', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const svelteTarget = join(repoDir, 'packages/extension/webviews/activity-bar/components/NestedSection.svelte')
            .replace(/\\/g, '/');
        const rqTarget = join(repoDir, 'reqlan rq/brand.rq');
        const brand = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            readFileSync(rqTarget, 'utf8'),
            URI.parse(pathToFileURL(rqTarget).href)
        ) as LangiumDocument<Model>;
        const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            s`
                import "${svelteTarget}" as NestedSection
                import "${rqTarget.replace(/\\/g, '/')}" as brand
                styling {
                    Nested lists use [NestedSection] per [brand].
                }
            `,
            URI.parse(pathToFileURL(join(repoDir, 'reqlan rq/extension/namespace-alias.rq')).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(brand);
        fileServices.shared.workspace.LangiumDocuments.addDocument(document);
        await fileServices.shared.workspace.DocumentBuilder.build([brand, document], { validation: true });

        const unresolvedErrors = (document.diagnostics ?? []).filter(
            diagnostic => typeof diagnostic.message === 'string'
                && diagnostic.message.includes('Could not resolve reference to IdeaDeclaration')
        );
        expect(unresolvedErrors).toHaveLength(0);
    });

    // rq:["../../../reqlan rq/extension/language/syntax/features-syntax.rq".sensible_alias_support]
    test('does not report linking error for @tests file references with test name suffix', async () => {
        const fileServices = createReqlanServices(NodeFileSystem);
        const featuresPath = join(repoDir, 'reqlan rq/extension/language/syntax/features-syntax.rq');
        const document = fileServices.shared.workspace.LangiumDocumentFactory.fromString(
            readFileSync(featuresPath, 'utf8'),
            URI.parse(pathToFileURL(featuresPath).href)
        ) as LangiumDocument<Model>;
        fileServices.shared.workspace.LangiumDocuments.addDocument(document);
        await fileServices.shared.workspace.DocumentBuilder.build([document], { validation: true });

        const importPathErrors = (document.diagnostics ?? []).filter(
            diagnostic => typeof diagnostic.message === 'string'
                && diagnostic.message.includes("Could not resolve reference to Import")
        );
        expect(importPathErrors).toHaveLength(0);
    });

    // rq:["../../../reqlan rq/language/syntax.rq".attribute_namespacing]
    test('resolves an idea attribute link to that attribute', async () => {
        document = await parse(s`
            host {
                see [attribute_namespacing.example] and [example_ideaset.subidea1]
            }
            attribute_namespacing {
                @example {
                    my subidea
                }
            }
            example {
                decoy
            }
            example_ideaset (
                subidea1
            )
            subidea1 hello
        `);
        await services.shared.workspace.DocumentBuilder.build([document], { validation: true });

        const qualified = [...AstUtils.streamAst(document.parseResult.value)]
            .filter(isQualifiedReference);
        expect(qualified).toHaveLength(2);

        const parsedDocument = document;
        if (parsedDocument === undefined) {
            throw new Error('The parsed document is missing.');
        }

        const attributeRef = qualified[0];
        const attributeTarget = attributeRef?.idea?.ref;
        expect(attributeTarget).toBeDefined();
        if (!isAttribute(attributeTarget)) {
            throw new Error('The link target is not an attribute.');
        }
        expect(attributeTarget.name).toBe('example');
        const owner = attributeTarget.$container;
        expect(isIdea(owner) && owner.name).toBe('attribute_namespacing');

        const memberRef = qualified[1];
        expect(isOneLinerIdea(memberRef.idea?.ref) || isIdea(memberRef.idea?.ref)).toBe(true);
        expect(memberRef.idea?.ref?.name).toBe('subidea1');

        const unresolved = (document.diagnostics ?? []).filter(
            diagnostic => typeof diagnostic.message === 'string'
                && diagnostic.message.includes('Could not resolve')
        );
        expect(unresolved).toHaveLength(0);

        const attributeNode = attributeRef.idea?.$refNode;
        expect(attributeNode).toBeDefined();
        if (!attributeNode) {
            return;
        }
        const links = await services.Reqlan.lsp.DefinitionProvider?.getDefinition(document, {
            textDocument: { uri: document.textDocument.uri },
            position: document.textDocument.positionAt(attributeNode.offset)
        });
        expect(links).toHaveLength(1);
        const targetText = document.textDocument.getText(links![0].targetSelectionRange!);
        expect(targetText).toBe('example');
        const targetLine = document.textDocument.getText({
            start: { line: links![0].targetSelectionRange!.start.line, character: 0 },
            end: { line: links![0].targetSelectionRange!.start.line, character: 200 }
        });
        expect(targetLine).toContain('@example');

        const documentLinks = await services.Reqlan.lsp.DocumentLinkProvider?.getDocumentLinks(parsedDocument, {
            textDocument: { uri: parsedDocument.textDocument.uri }
        });
        const attributeLink = documentLinks?.find(entry =>
            parsedDocument.textDocument.getText(entry.range) === 'example'
            && entry.target?.includes(`#L${links![0].targetSelectionRange!.start.line + 1}`)
        );
        expect(attributeLink?.target).toBeDefined();
    });

    // rq:["../../../reqlan rq/language/syntax.rq".attribute_namespacing]
    test('reports a missing idea attribute and does not open another idea', async () => {
        document = await parse(s`
            host {
                see [attribute_namespacing.missing]
            }
            attribute_namespacing {
                @example flag
            }
            missing {
                decoy
            }
        `);
        await services.shared.workspace.DocumentBuilder.build([document], { validation: true });
        const parsedDocument = document;
        if (parsedDocument === undefined) {
            throw new Error('The parsed document is missing.');
        }

        const messages = (parsedDocument.diagnostics ?? [])
            .map(diagnostic => diagnostic.message)
            .filter((message): message is string => typeof message === 'string');
        expect(messages).toContain("Could not resolve attribute 'missing' on idea 'attribute_namespacing'.");
        expect(messages.some(message => message.includes("IdeaDeclaration named 'missing'"))).toBe(false);

        const qualified = [...AstUtils.streamAst(parsedDocument.parseResult.value)].filter(isQualifiedReference);
        expect(qualified).toHaveLength(1);
        expect(isIdea(peekResolvedRef(qualified[0].idea))).toBe(false);

        const documentLinks = await services.Reqlan.lsp.DocumentLinkProvider?.getDocumentLinks(parsedDocument, {
            textDocument: { uri: parsedDocument.textDocument.uri }
        });
        const decoyLink = documentLinks?.find(entry =>
            parsedDocument.textDocument.getText(entry.range) === 'missing'
        );
        expect(decoyLink).toBeUndefined();
    });
});

function checkDocumentValid(document: LangiumDocument): string | undefined {
    return document.parseResult.parserErrors.length && s`
        Parser errors:
          ${document.parseResult.parserErrors.map(e => e.message).join('\n  ')}
    `
        || document.parseResult.value === undefined && `ParseResult is 'undefined'.`
        || !isModel(document.parseResult.value) && `Root AST object is a ${document.parseResult.value.$type}, expected a 'Model'.`
        || undefined;
}
