<script lang="ts">
    import { onDestroy, onMount } from 'svelte';
    import type {
        ExportFormBaseOption,
        ExtensionToExportFormMessage,
    } from '../../src/export_module/export-form-messages.js';
    import {
        defaultExportFormSettings,
        type ExportFormSettings,
    } from '../../src/export_module/export-form-settings-types.js';
    import { buildExportCliCommand } from '../../src/export_module/export-cli-command.js';
    import { postToExtension } from './lib/vscode.js';

    let settings = $state<ExportFormSettings | undefined>(undefined);
    let resolvedOutputDir = $state('');
    let baseRoot = $state('');
    let selectedBaseId = $state('');
    let bases = $state<ExportFormBaseOption[]>([]);
    let canExportCurrentFile = $state(false);
    let activeRqFileName = $state<string | undefined>(undefined);
    let activeRqFilePath = $state<string | undefined>(undefined);
    let copied = $state(false);
    let settingsPath = $state('');
    let statusMessage = $state<string | undefined>(undefined);
    let statusOk = $state(true);
    let busy = $state(false);
    let loaded = $state(false);
    let progressMessage = $state('Exporting…');
    let progressCompleted = $state<number | undefined>(undefined);
    let progressTotal = $state<number | undefined>(undefined);

    let isHtml = $derived(settings?.format === 'html');
    let isPdf = $derived(settings?.format === 'pdf');
    let isMarkdown = $derived(settings?.format === 'markdown');
    let isJson = $derived(settings?.format === 'json');
    let isCsv = $derived(settings?.format === 'csv');
    let showBasePicker = $derived(bases.length > 1);

    let cliCommand = $derived.by(() => {
        if (!settings) {
            return '';
        }
        return buildExportCliCommand(settings, {
            baseRoot,
            resolvedOutputDir,
            sourceFilePath: activeRqFilePath,
        });
    });

    let progressPercent = $derived.by(() => {
        if (
            progressCompleted === undefined ||
            progressTotal === undefined ||
            progressTotal <= 0
        ) {
            return undefined;
        }
        return Math.min(100, Math.round((progressCompleted / progressTotal) * 100));
    });

    let heroLede = $derived.by(() => {
        if (isPdf) {
            return 'Prepare a printable report from the selected base, then use your browser’s Print → Save as PDF.';
        }
        if (isMarkdown) {
            return 'Export the selected base as markdown — a README index plus optional per-idea pages for docs and AI tools.';
        }
        if (isJson) {
            return 'Export the selected base as structured JSON for tooling and AI consumption.';
        }
        if (isCsv) {
            return 'Export ideas and references as CSV with tags and attributes flattened into columns.';
        }
        return 'Export the requirement graph from the selected base. Choose a format, then adjust shared and format-specific options.';
    });

    function handleMessage(event: MessageEvent<ExtensionToExportFormMessage>): void {
        const message = event.data;
        if (!message || typeof message !== 'object') {
            return;
        }
        switch (message.type) {
            case 'init':
                settings = { ...message.payload.settings };
                resolvedOutputDir = message.payload.resolvedOutputDir;
                baseRoot = message.payload.baseRoot;
                selectedBaseId = message.payload.selectedBaseId;
                bases = message.payload.bases;
                canExportCurrentFile = message.payload.canExportCurrentFile;
                activeRqFileName = message.payload.activeRqFileName;
                activeRqFilePath = message.payload.activeRqFilePath;
                settingsPath = message.payload.settingsPath;
                loaded = true;
                copied = false;
                statusMessage = undefined;
                return;
            case 'outputDirPicked':
                if (!settings) {
                    return;
                }
                settings.outputDir = message.outputDir;
                resolvedOutputDir = message.resolvedOutputDir;
                return;
            case 'exportStarted':
                busy = true;
                statusOk = true;
                statusMessage = undefined;
                progressMessage = 'Exporting…';
                progressCompleted = undefined;
                progressTotal = undefined;
                return;
            case 'exportProgress':
                busy = true;
                progressMessage = message.message;
                progressCompleted = message.completed;
                progressTotal = message.total;
                return;
            case 'exportFinished':
                busy = false;
                statusOk = message.ok;
                statusMessage = message.message;
                progressCompleted = undefined;
                progressTotal = undefined;
                return;
            case 'settingsSaved':
                statusOk = message.ok;
                statusMessage = message.message;
                return;
        }
    }

    function onBaseChange(event: Event): void {
        const value = (event.currentTarget as HTMLSelectElement).value;
        if (!value || value === selectedBaseId) {
            return;
        }
        loaded = false;
        postToExtension({ type: 'selectBase', baseId: value });
    }

    function pickOutputDir(): void {
        if (!settings) {
            return;
        }
        postToExtension({ type: 'pickOutputDir', currentOutputDir: settings.outputDir });
    }

    function saveSettings(): void {
        if (!settings || busy) {
            return;
        }
        postToExtension({ type: 'saveSettings', settings: { ...settings } });
    }

    async function copyCliCommand(): Promise<void> {
        if (!cliCommand) {
            return;
        }
        try {
            await navigator.clipboard.writeText(cliCommand);
            copied = true;
            setTimeout(() => {
                copied = false;
            }, 1600);
        } catch {
            statusOk = false;
            statusMessage = 'Copy failed — select the command text and copy it manually.';
        }
    }

    function runExport(): void {
        if (!settings || busy) {
            return;
        }
        postToExtension({ type: 'runExport', settings: { ...settings } });
    }

    function resetDefaults(): void {
        if (!baseRoot || !settings) {
            return;
        }
        const next = defaultExportFormSettings(baseRoot);
        next.format = settings.format;
        settings = next;
        resolvedOutputDir = `${baseRoot.replace(/\/$/, '')}/reqlan-export`;
        statusMessage = 'Reset to defaults (not saved yet).';
        statusOk = true;
    }

    onMount(() => {
        window.addEventListener('message', handleMessage);
        postToExtension({ type: 'ready' });
    });

    onDestroy(() => {
        window.removeEventListener('message', handleMessage);
    });
</script>

<main class="export-form">
    <header class="hero">
        <h1>Export</h1>
        <p class="lede">{heroLede}</p>
    </header>

    {#if !loaded || !settings}
        <p class="muted">Loading export settings…</p>
    {:else}
        <form
            class="form"
            onsubmit={(event) => {
                event.preventDefault();
                runExport();
            }}
        >
            <section class="simple" aria-labelledby="simple-heading">
                <h2 id="simple-heading">Export options</h2>

                {#if showBasePicker}
                    <label class="field">
                        <span class="label">Base</span>
                        <select value={selectedBaseId} onchange={onBaseChange} disabled={busy}>
                            {#each bases as base (base.id)}
                                <option value={base.id}>{base.label}</option>
                            {/each}
                        </select>
                        <span class="hint mono">{baseRoot}</span>
                    </label>
                {:else if bases.length === 1}
                    <p class="base-chip">
                        <span class="label">Base</span>
                        <span>{bases[0].label}</span>
                        <span class="hint mono">{baseRoot}</span>
                    </p>
                {/if}

                <label class="field">
                    <span class="label">Format</span>
                    <select bind:value={settings.format}>
                        <option value="html">HTML — multi-file static site</option>
                        <option value="markdown">Markdown — README + idea pages</option>
                        <option value="json">JSON — structured graph dump</option>
                        <option value="csv">CSV — ideas + references tables</option>
                        <option value="pdf">PDF — printable report (print to PDF)</option>
                    </select>
                </label>

                <label class="field">
                    <span class="label">Scope</span>
                    <select bind:value={settings.scope}>
                        <option value="workspace">Entire base</option>
                        <option value="currentFile" disabled={!canExportCurrentFile}>
                            Current file{activeRqFileName ? ` (${activeRqFileName})` : ''}
                        </option>
                    </select>
                    {#if !canExportCurrentFile}
                        <span class="hint">Open a .rq file to enable current-file scope.</span>
                    {/if}
                </label>

                <label class="field">
                    <span class="label">Output folder</span>
                    <div class="row">
                        <input
                            type="text"
                            bind:value={settings.outputDir}
                            placeholder="reqlan-export"
                            spellcheck="false"
                        />
                        <button type="button" class="secondary" onclick={pickOutputDir}>Browse…</button>
                    </div>
                    {#if resolvedOutputDir}
                        <span class="hint mono">{resolvedOutputDir}</span>
                    {/if}
                </label>

                <label class="field">
                    <span class="label">Export name</span>
                    <input
                        type="text"
                        bind:value={settings.exportName}
                        placeholder="reqlan-export"
                        spellcheck="false"
                    />
                    <span class="hint">Creates a subfolder under the output folder.</span>
                </label>

                {#if isHtml}
                    <label class="field">
                        <span class="label">Runtime mode</span>
                        <select bind:value={settings.runtimeMode}>
                            <option value="interactive">Interactive — search, graph, rich navigation</option>
                            <option value="document">Document — lean pages</option>
                            <option value="print">Print — printable-first output</option>
                        </select>
                    </label>
                {:else if isPdf}
                    <p class="hint">
                        PDF export builds a print-oriented HTML report and opens it so you can save as PDF from the
                        browser. Direct PDF rendering is not implemented yet.
                    </p>
                {:else if isMarkdown}
                    <p class="hint">
                        Writes <code>README.md</code> with an idea index. When idea pages are enabled, each idea gets
                        its own <code>.md</code> file under <code>ideas/</code>.
                    </p>
                {:else if isJson}
                    <p class="hint">
                        Writes <code>export.json</code> with ideas, files, clusters, attributes, and references.
                    </p>
                {:else if isCsv}
                    <p class="hint">
                        Writes <code>ideas.csv</code> (tags and attributes as columns) and <code>references.csv</code>.
                    </p>
                {/if}
            </section>

            {#if isHtml}
                <section class="advanced" aria-labelledby="advanced-heading">
                    <button
                        type="button"
                        class="advanced-toggle"
                        aria-expanded={settings.advancedExpanded}
                        onclick={() => {
                            if (settings) {
                                settings.advancedExpanded = !settings.advancedExpanded;
                            }
                        }}
                    >
                        <span id="advanced-heading">Advanced HTML settings</span>
                        <span class="chevron" aria-hidden="true">{settings.advancedExpanded ? '−' : '+'}</span>
                    </button>

                    {#if settings.advancedExpanded}
                        <div class="advanced-body">
                            <label class="field">
                                <span class="label">Template</span>
                                <select bind:value={settings.templateId}>
                                    <option value="default">Default multi-page site</option>
                                </select>
                            </label>

                            <label class="field">
                                <span class="label">Cluster strategy</span>
                                <select bind:value={settings.clusterStrategy}>
                                    <option value="hybrid">Hybrid — deterministic + communities</option>
                                    <option value="deterministic">Deterministic — file, folder, tag, status</option>
                                </select>
                            </label>

                            <fieldset class="fieldset">
                                <legend>Page families</legend>
                                <label class="check">
                                    <input type="checkbox" bind:checked={settings.includeIdeaPages} />
                                    Idea pages
                                </label>
                                <label class="check">
                                    <input type="checkbox" bind:checked={settings.includeFilePages} />
                                    Requirement file pages
                                </label>
                                <label class="check">
                                    <input type="checkbox" bind:checked={settings.includeCodeFilePages} />
                                    Code file pages
                                </label>
                                <label class="check">
                                    <input type="checkbox" bind:checked={settings.includeClusterPages} />
                                    Cluster pages
                                </label>
                                <label class="check">
                                    <input type="checkbox" bind:checked={settings.includeAttributePages} />
                                    Attribute pages
                                </label>
                                <label class="check">
                                    <input type="checkbox" bind:checked={settings.includePrintPages} />
                                    Print pages
                                </label>
                                <label class="check">
                                    <input type="checkbox" bind:checked={settings.includeRequirementsPage} />
                                    Requirements overview page
                                </label>
                                <label class="check">
                                    <input type="checkbox" bind:checked={settings.includeGraphPage} />
                                    Graph page
                                </label>
                            </fieldset>

                            <fieldset class="fieldset">
                                <legend>File filters</legend>
                                <label class="check">
                                    <input type="checkbox" bind:checked={settings.excludeSecretFiles} />
                                    Exclude <code>*.secret.rq</code> ideas
                                </label>
                                <label class="check">
                                    <input type="checkbox" bind:checked={settings.excludeIgnoredFiles} />
                                    Exclude <code>.rqignore</code>-matched files
                                </label>
                                <span class="hint">
                                    When unchecked, ideas from those files are included if present in the index.
                                </span>
                            </fieldset>

                            <label class="field">
                                <span class="label">URL base (mount prefix)</span>
                                <input
                                    type="text"
                                    bind:value={settings.urlBase}
                                    placeholder="/spec"
                                    spellcheck="false"
                                />
                                <span class="hint">Optional. Root-relative hrefs for static hosts.</span>
                            </label>

                            <div class="grid-two">
                                <label class="field">
                                    <span class="label">Header link href</span>
                                    <input
                                        type="text"
                                        bind:value={settings.headerHref}
                                        placeholder="/"
                                        spellcheck="false"
                                    />
                                </label>
                                <label class="field">
                                    <span class="label">Header link label</span>
                                    <input
                                        type="text"
                                        bind:value={settings.headerLabel}
                                        placeholder="Home"
                                        spellcheck="false"
                                    />
                                </label>
                            </div>

                            <div class="grid-two">
                                <label class="field">
                                    <span class="label">Print entry file</span>
                                    <input
                                        type="text"
                                        bind:value={settings.printEntryFileName}
                                        spellcheck="false"
                                    />
                                </label>
                                <label class="field">
                                    <span class="label">Max neighbourhood graph nodes</span>
                                    <input
                                        type="number"
                                        min="1"
                                        step="1"
                                        bind:value={settings.maxGraphNodes}
                                    />
                                </label>
                            </div>
                        </div>
                    {/if}
                </section>
            {:else if isPdf}
                <section class="advanced" aria-labelledby="pdf-settings-heading">
                    <h2 id="pdf-settings-heading">PDF settings</h2>
                    <fieldset class="fieldset">
                        <legend>File filters</legend>
                        <label class="check">
                            <input type="checkbox" bind:checked={settings.excludeSecretFiles} />
                            Exclude <code>*.secret.rq</code> ideas
                        </label>
                        <label class="check">
                            <input type="checkbox" bind:checked={settings.excludeIgnoredFiles} />
                            Exclude <code>.rqignore</code>-matched files
                        </label>
                    </fieldset>
                    <label class="field">
                        <span class="label">Print entry file</span>
                        <input
                            type="text"
                            bind:value={settings.printEntryFileName}
                            spellcheck="false"
                        />
                    </label>
                </section>
            {:else if isMarkdown}
                <section class="advanced" aria-labelledby="markdown-settings-heading">
                    <h2 id="markdown-settings-heading">Markdown settings</h2>
                    <label class="check">
                        <input type="checkbox" bind:checked={settings.includeIdeaPages} />
                        Per-idea markdown pages under <code>ideas/</code>
                    </label>
                    <span class="hint">
                        When off, idea bodies are inlined in <code>README.md</code> instead of separate files.
                    </span>
                    <fieldset class="fieldset">
                        <legend>File filters</legend>
                        <label class="check">
                            <input type="checkbox" bind:checked={settings.excludeSecretFiles} />
                            Exclude <code>*.secret.rq</code> ideas
                        </label>
                        <label class="check">
                            <input type="checkbox" bind:checked={settings.excludeIgnoredFiles} />
                            Exclude <code>.rqignore</code>-matched files
                        </label>
                    </fieldset>
                </section>
            {:else if isJson || isCsv}
                <section class="advanced" aria-labelledby="data-settings-heading">
                    <h2 id="data-settings-heading">{isJson ? 'JSON' : 'CSV'} settings</h2>
                    <fieldset class="fieldset">
                        <legend>File filters</legend>
                        <label class="check">
                            <input type="checkbox" bind:checked={settings.excludeSecretFiles} />
                            Exclude <code>*.secret.rq</code> ideas
                        </label>
                        <label class="check">
                            <input type="checkbox" bind:checked={settings.excludeIgnoredFiles} />
                            Exclude <code>.rqignore</code>-matched files
                        </label>
                    </fieldset>
                </section>
            {/if}

            <section class="cli-preview" aria-labelledby="cli-preview-heading">
                <div class="cli-preview-head">
                    <h2 id="cli-preview-heading">CLI command</h2>
                    <button
                        type="button"
                        class="secondary"
                        onclick={copyCliCommand}
                        aria-live="polite"
                    >
                        {copied ? 'Copied' : 'Copy'}
                    </button>
                </div>
                <pre class="cli-command mono">{cliCommand}</pre>
                <span class="hint">Equivalent <code>reqlan</code> CLI invocation for these settings.</span>
            </section>

            <div class="actions">
                <button type="submit" class="primary" disabled={busy}>
                    {busy ? 'Exporting…' : isPdf ? 'Prepare PDF…' : 'Export'}
                </button>
                <button type="button" class="secondary" disabled={busy} onclick={saveSettings}>
                    Save settings
                </button>
                <button type="button" class="ghost" disabled={busy} onclick={resetDefaults}>
                    Reset defaults
                </button>
            </div>

            {#if busy}
                <div
                    class="progress"
                    role="status"
                    aria-live="polite"
                    aria-busy="true"
                >
                    <div class="progress-label">
                        <span class="progress-spinner" aria-hidden="true"></span>
                        <span>{progressMessage}</span>
                        {#if progressPercent !== undefined}
                            <span class="progress-count mono">{progressPercent}%</span>
                        {/if}
                    </div>
                    <div
                        class="progress-track"
                        class:indeterminate={progressPercent === undefined}
                        aria-hidden="true"
                    >
                        {#if progressPercent !== undefined}
                            <div class="progress-fill" style={`width: ${progressPercent}%`}></div>
                        {:else}
                            <div class="progress-pulse"></div>
                        {/if}
                    </div>
                </div>
            {:else if statusMessage}
                <p class="status" class:error={!statusOk} role="status">{statusMessage}</p>
            {/if}

            {#if settingsPath}
                <p class="footer-hint mono">Settings: {settingsPath}</p>
            {/if}
        </form>
    {/if}
</main>

<style>
    .export-form {
        max-width: min(40rem, 100%);
        margin: 0 auto;
        padding: 24px 20px 48px;
        display: flex;
        flex-direction: column;
        gap: 1.5rem;
    }

    .hero {
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
    }

    h1 {
        margin: 0;
        font-size: 1.2rem;
        font-weight: 600;
    }

    h2 {
        margin: 0 0 0.75rem;
        font-size: 0.95rem;
        font-weight: 600;
    }

    .lede,
    .muted,
    .hint,
    .footer-hint {
        margin: 0;
        color: var(--vscode-descriptionForeground);
    }

    .lede {
        font-size: 0.95em;
    }

    .form {
        display: flex;
        flex-direction: column;
        gap: 1.25rem;
    }

    .simple,
    .advanced {
        display: flex;
        flex-direction: column;
        gap: 0.85rem;
    }

    .field {
        display: flex;
        flex-direction: column;
        gap: 0.3rem;
    }

    .base-chip {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        margin: 0;
    }

    .label {
        font-size: 0.9em;
        font-weight: 600;
    }

    .hint {
        font-size: 0.85em;
    }

    .mono {
        font-family: var(--vscode-editor-font-family, var(--vscode-font-family));
        word-break: break-all;
    }

    .row {
        display: flex;
        gap: 0.5rem;
        align-items: stretch;
    }

    .row input {
        flex: 1;
        min-width: 0;
    }

    .grid-two {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.75rem;
    }

    @media (max-width: 520px) {
        .grid-two {
            grid-template-columns: 1fr;
        }
    }

    input[type='text'],
    input[type='number'],
    select {
        width: 100%;
        padding: 6px 8px;
        border-radius: 2px;
        border: 1px solid var(--vscode-input-border, var(--vscode-panel-border, transparent));
        background: var(--vscode-input-background);
        color: var(--vscode-input-foreground);
    }

    input:focus,
    select:focus {
        outline: 1px solid var(--vscode-focusBorder);
        outline-offset: -1px;
    }

    .fieldset {
        margin: 0;
        padding: 0.65rem 0.75rem;
        border: 1px solid var(--vscode-panel-border, transparent);
        border-radius: 2px;
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
    }

    .fieldset legend {
        padding: 0 0.25rem;
        font-size: 0.9em;
        font-weight: 600;
    }

    .check {
        display: flex;
        align-items: center;
        gap: 0.45rem;
        font-size: 0.92em;
    }

    .advanced-toggle {
        appearance: none;
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        padding: 8px 10px;
        border-radius: 2px;
        border: 1px solid var(--vscode-panel-border, transparent);
        background: var(--vscode-list-hoverBackground, transparent);
        cursor: pointer;
        text-align: left;
        font-weight: 600;
    }

    .advanced-toggle:hover {
        background: var(--vscode-toolbar-hoverBackground, var(--vscode-list-hoverBackground));
    }

    .chevron {
        font-size: 1.1em;
        line-height: 1;
        color: var(--vscode-descriptionForeground);
    }

    .advanced-body {
        display: flex;
        flex-direction: column;
        gap: 0.85rem;
        padding: 0.75rem 0 0.15rem;
    }

    .cli-preview {
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
    }

    .cli-preview-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.5rem;
    }

    .cli-preview-head h2 {
        margin: 0;
    }

    .cli-command {
        margin: 0;
        padding: 0.65rem 0.75rem;
        border: 1px solid var(--vscode-panel-border, transparent);
        border-radius: 2px;
        background: var(--vscode-input-background, transparent);
        white-space: pre-wrap;
        word-break: break-all;
        user-select: all;
        font-size: 0.85em;
    }

    .actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
        align-items: center;
    }

    .primary,
    .secondary,
    .ghost {
        appearance: none;
        padding: 6px 14px;
        border-radius: 2px;
        cursor: pointer;
        border: 1px solid transparent;
    }

    .primary {
        background: var(--vscode-button-background);
        color: var(--vscode-button-foreground);
        border-color: var(--vscode-button-border, transparent);
    }

    .primary:hover:not(:disabled) {
        background: var(--vscode-button-hoverBackground);
    }

    .secondary {
        background: var(--vscode-button-secondaryBackground, transparent);
        color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
        border-color: var(--vscode-button-border, var(--vscode-panel-border));
    }

    .secondary:hover:not(:disabled) {
        background: var(--vscode-button-secondaryHoverBackground, var(--vscode-toolbar-hoverBackground));
    }

    .ghost {
        background: transparent;
        color: var(--vscode-foreground);
        border-color: transparent;
    }

    .ghost:hover:not(:disabled) {
        background: var(--vscode-toolbar-hoverBackground);
    }

    button:disabled {
        opacity: 0.55;
        cursor: default;
    }

    .status {
        margin: 0;
        font-size: 0.92em;
        color: var(--vscode-foreground);
    }

    .status.error {
        color: var(--vscode-errorForeground, #f14c4c);
    }

    .progress {
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
        padding: 0.75rem 0.85rem;
        border: 1px solid var(--vscode-panel-border, transparent);
        border-radius: 2px;
        background: var(--vscode-input-background, transparent);
    }

    .progress-label {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        font-size: 0.92em;
        min-width: 0;
    }

    .progress-label > span:nth-child(2) {
        flex: 1;
        min-width: 0;
    }

    .progress-count {
        color: var(--vscode-descriptionForeground);
        font-size: 0.9em;
        flex-shrink: 0;
    }

    .progress-spinner {
        width: 0.85rem;
        height: 0.85rem;
        border: 2px solid var(--vscode-descriptionForeground);
        border-right-color: transparent;
        border-radius: 50%;
        flex-shrink: 0;
        animation: export-spin 0.7s linear infinite;
    }

    .progress-track {
        position: relative;
        height: 4px;
        overflow: hidden;
        border-radius: 2px;
        background: color-mix(in srgb, var(--vscode-foreground) 16%, transparent);
    }

    .progress-fill {
        height: 100%;
        background: var(--vscode-progressBar-background, var(--vscode-button-background));
        transition: width 120ms ease-out;
    }

    .progress-track.indeterminate {
        background: color-mix(in srgb, var(--vscode-foreground) 12%, transparent);
    }

    .progress-pulse {
        position: absolute;
        inset: 0 auto 0 0;
        width: 40%;
        background: var(--vscode-progressBar-background, var(--vscode-button-background));
        animation: export-pulse 1.1s ease-in-out infinite;
    }

    @keyframes export-spin {
        to {
            transform: rotate(360deg);
        }
    }

    @keyframes export-pulse {
        from {
            left: -40%;
        }
        to {
            left: 100%;
        }
    }

    .footer-hint {
        font-size: 0.8em;
    }

    code {
        font-family: var(--vscode-editor-font-family, var(--vscode-font-family));
        font-size: 0.95em;
    }
</style>
