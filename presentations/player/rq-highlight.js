// rq:["../../reqlan rq/marketing_and_media/tutorials.rq".slide_rq_highlight]
// Keep in step with site/src/lib/rq-highlight.ts.
const KEYWORD_TOOLTIPS = {
    from: "From-import — pull a single idea from another file",
    import: "Namespace import — bring a file's ideas into scope",
    as: "Alias — local name for an imported file or idea",
};
const ATTRIBUTE_TOOLTIPS = {
    status: "Workflow state — pending, in-progress, done, etc.",
    tags: "Classification labels for filtering and search",
    references: "Explicit links to related ideas in the graph",
};
const BRACE_TOOLTIPS = {
    "{": "Block body — description and attributes",
    "}": "End of block",
    "(": "List or ideaset — comma-separated members",
    ")": "End of list",
};
/** Parser / Rust `ID` terminal: `[_a-zA-Z][\w-]*` (hyphen is legal). */
const ID = /[_a-zA-Z][\w-]*/;
const IDEA_NAME = new RegExp(`^(?:"(?:[^"\\\\]|\\\\.)*"|${ID.source})`);
const ATTRIBUTE = new RegExp(`^@${ID.source}`);
const BODY_ID = new RegExp(`^${ID.source}`);
const FILE_REF = new RegExp(`^\\["[^"]+"(?:\\.${ID.source}(?:\\.${ID.source})*)?\\]`);
export function tokenizeRq(code) {
    return tokenizeRqSpans(code).map(({ type, text, tooltip }) => {
        const token = { type, text };
        if (tooltip !== undefined) {
            token.tooltip = tooltip;
        }
        return token;
    });
}
/** Same tokens as tokenizeRq, with string offsets into `code` (handles `\r\n`). */
export function tokenizeRqSpans(code) {
    const spans = [];
    let offset = 0;
    let state = { inBlockComment: false, inCodeFence: false };
    while (offset < code.length) {
        let lineEnd = offset;
        while (lineEnd < code.length &&
            code[lineEnd] !== "\n" &&
            code[lineEnd] !== "\r") {
            lineEnd += 1;
        }
        const line = code.slice(offset, lineEnd);
        const { tokens, state: nextState } = tokenizeLine(line, state);
        state = nextState;
        for (const token of tokens) {
            spans.push({
                ...token,
                start: offset,
                end: offset + token.text.length,
            });
            offset += token.text.length;
        }
        if (offset !== lineEnd) {
            throw new Error("rq-highlight line offset drift");
        }
        // Newlines inside open /* */ or ``` fences stay typed so span coverage matches Rust.
        const breakType = state.inBlockComment
            ? "comment"
            : state.inCodeFence
                ? "code-fence"
                : "plain";
        if (code[offset] === "\r") {
            spans.push({
                type: breakType,
                text: "\r",
                start: offset,
                end: offset + 1,
            });
            offset += 1;
        }
        if (code[offset] === "\n") {
            spans.push({
                type: breakType,
                text: "\n",
                start: offset,
                end: offset + 1,
            });
            offset += 1;
        }
    }
    return spans;
}
const CODE_FENCE_TOOLTIP = "Code fence — opaque multi-line example; not parsed as reqlan";
function tokenizeLine(line, state) {
    if (state.inCodeFence) {
        const indent = line.match(/^[ \t]*/)?.[0] ?? "";
        const content = line.slice(indent.length);
        if (content.startsWith("```")) {
            // Closing fence: indent + ``` are inside the Rust CodeFence token; rest is not.
            const fenceEnd = indent.length + 3;
            const tokens = [
                {
                    type: "code-fence",
                    text: line.slice(0, fenceEnd),
                    tooltip: CODE_FENCE_TOOLTIP,
                },
            ];
            const rest = line.slice(fenceEnd);
            if (rest) {
                const restIndent = rest.match(/^\s*/)?.[0] ?? "";
                const restContent = rest.slice(restIndent.length);
                if (restIndent) {
                    tokens.push({ type: "plain", text: restIndent });
                }
                if (restContent) {
                    tokens.push(...scanInline(restContent, {
                        atLineStart: restIndent.length === 0,
                        inBlock: true,
                        inList: false,
                        importLine: false,
                    }));
                }
            }
            return {
                tokens,
                state: { inBlockComment: false, inCodeFence: false },
            };
        }
        return {
            tokens: line
                ? [
                    {
                        type: "code-fence",
                        text: line,
                        tooltip: CODE_FENCE_TOOLTIP,
                    },
                ]
                : [],
            state: { inBlockComment: false, inCodeFence: true },
        };
    }
    if (state.inBlockComment) {
        // Whole line is comment body (including leading indent) until */.
        const close = line.indexOf("*/");
        if (close < 0) {
            return {
                tokens: line
                    ? [
                        {
                            type: "comment",
                            text: line,
                            tooltip: "Comment — not part of the requirement",
                        },
                    ]
                    : [],
                state: { inBlockComment: true, inCodeFence: false },
            };
        }
        const commentText = line.slice(0, close + 2);
        const rest = line.slice(close + 2);
        const closed = [
            {
                type: "comment",
                text: commentText,
                tooltip: "Comment — not part of the requirement",
            },
        ];
        if (rest) {
            const restIndent = rest.match(/^\s*/)?.[0] ?? "";
            const restContent = rest.slice(restIndent.length);
            if (restIndent) {
                closed.push({ type: "plain", text: restIndent });
            }
            if (restContent) {
                closed.push(...scanInline(restContent, {
                    atLineStart: restContent.length > 0 && restIndent.length === 0,
                    inBlock: true,
                    inList: false,
                    importLine: false,
                }));
            }
        }
        return {
            tokens: closed,
            state: { inBlockComment: false, inCodeFence: false },
        };
    }
    const indent = line.match(/^\s*/)?.[0] ?? "";
    const content = line.slice(indent.length);
    const tokens = [];
    if (indent) {
        tokens.push({ type: "plain", text: indent });
    }
    if (!content) {
        return { tokens, state };
    }
    // Align with Rust/Langium: // and /* */, not markdown # headings.
    if (content.startsWith("//")) {
        tokens.push({
            type: "comment",
            text: content,
            tooltip: "Comment — not part of the requirement",
        });
        return { tokens, state: { inBlockComment: false, inCodeFence: false } };
    }
    if (content.startsWith("/*")) {
        const close = content.indexOf("*/");
        if (close < 0) {
            tokens.push({
                type: "comment",
                text: content,
                tooltip: "Comment — not part of the requirement",
            });
            return { tokens, state: { inBlockComment: true, inCodeFence: false } };
        }
        tokens.push({
            type: "comment",
            text: content.slice(0, close + 2),
            tooltip: "Comment — not part of the requirement",
        });
        const rest = content.slice(close + 2);
        if (rest) {
            tokens.push(...scanInline(rest, {
                atLineStart: false,
                inBlock: indent.length > 0,
                inList: false,
                importLine: false,
            }));
        }
        return { tokens, state: { inBlockComment: false, inCodeFence: false } };
    }
    // Line-start triple backticks open a CODE_FENCE (mid-line ``` is prose).
    if (content.startsWith("```")) {
        const afterOpen = content.slice(3);
        const sameLineClose = afterOpen.indexOf("```");
        if (sameLineClose >= 0) {
            const fenceLen = 3 + sameLineClose + 3;
            tokens.push({
                type: "code-fence",
                text: content.slice(0, fenceLen),
                tooltip: CODE_FENCE_TOOLTIP,
            });
            const rest = content.slice(fenceLen);
            if (rest) {
                tokens.push(...scanInline(rest, {
                    atLineStart: false,
                    inBlock: indent.length > 0,
                    inList: false,
                    importLine: false,
                }));
            }
            return { tokens, state: { inBlockComment: false, inCodeFence: false } };
        }
        tokens.push({
            type: "code-fence",
            text: content,
            tooltip: CODE_FENCE_TOOLTIP,
        });
        return { tokens, state: { inBlockComment: false, inCodeFence: true } };
    }
    tokens.push(...scanInline(content, {
        atLineStart: true,
        inBlock: indent.length > 0,
        inList: false,
        importLine: false,
    }));
    return { tokens, state: { inBlockComment: false, inCodeFence: false } };
}
/** True when `offset` sits inside a complete same-line `"..."`, `'...'`, or `` `...` ``. */
function isInsideLineFence(line, offset) {
    let index = 0;
    while (index < offset && index < line.length) {
        if (index + 2 < line.length &&
            line[index] === "`" &&
            line[index + 1] === "`" &&
            line[index + 2] === "`") {
            index += 3;
            continue;
        }
        const open = line[index];
        if (open !== `"` && open !== "'" && open !== "`") {
            index += 1;
            continue;
        }
        let cursor = index + 1;
        while (cursor < line.length) {
            if (open !== "`" && line[cursor] === "\\") {
                cursor += 2;
                continue;
            }
            if (line[cursor] === open) {
                const end = cursor + 1;
                if (offset < end) {
                    return true;
                }
                index = end;
                break;
            }
            cursor += 1;
        }
        if (cursor >= line.length) {
            return false;
        }
    }
    return false;
}
function scanInline(text, context) {
    const tokens = [];
    let index = 0;
    let ctx = context;
    while (index < text.length) {
        const remaining = text.slice(index);
        const whitespace = remaining.match(/^\s+/);
        if (whitespace) {
            tokens.push({ type: "plain", text: whitespace[0] });
            index += whitespace[0].length;
            ctx = { ...ctx, atLineStart: false };
            continue;
        }
        // Mid-line // — same guards as Rust match_sl_comment (not after : or /).
        if (remaining.startsWith("//") && !isInsideLineFence(text, index)) {
            const before = text.slice(0, index).replace(/[ \t]+$/u, "");
            const previous = before.at(-1);
            if (previous !== ":" && previous !== "/") {
                tokens.push({
                    type: "comment",
                    text: remaining,
                    tooltip: "Comment — not part of the requirement",
                });
                break;
            }
        }
        const next = scanToken(remaining, ctx);
        if (!next) {
            tokens.push({
                type: ctx.inBlock ? "body" : "plain",
                text: remaining[0],
            });
            index += 1;
            ctx = { ...ctx, atLineStart: false };
            continue;
        }
        tokens.push(next.token);
        index += next.length;
        if (next.token.type === "keyword" &&
            (next.token.text === "from" || next.token.text === "import")) {
            ctx = { ...ctx, importLine: true, atLineStart: false };
            continue;
        }
        if (next.token.text === "(") {
            ctx = { ...ctx, inList: true, atLineStart: false };
            continue;
        }
        if (next.token.text === ")") {
            ctx = { ...ctx, inList: false, atLineStart: false };
            continue;
        }
        ctx = { ...ctx, atLineStart: false };
    }
    return tokens;
}
function scanToken(text, context) {
    const patterns = [
        {
            match: /^(?:→|──►|└──►)/,
            build: (value) => ({
                type: "diagram",
                text: value,
                tooltip: "Navigation or dependency in the graph",
            }),
        },
        {
            match: FILE_REF,
            build: (value) => ({
                type: "file-ref",
                text: value,
                tooltip: value.includes(".")
                    ? "Symbol reference — link to a file and code symbol"
                    : "File reference — link to a source file",
            }),
        },
        {
            match: /^\[(?!"[^"]+")[^\]]+\]/,
            build: (value) => ({
                type: "ref",
                text: value,
                tooltip: "Reference — link to another idea in the graph",
            }),
        },
        {
            // Attributes only at line start; mid-line `@foo` is prose.
            // Name charset matches parser `ID` (hyphens allowed).
            match: ATTRIBUTE,
            when: (ctx) => ctx.atLineStart,
            build: (value) => {
                const name = value.slice(1);
                return {
                    type: "attribute",
                    text: value,
                    tooltip: ATTRIBUTE_TOOLTIPS[name] ??
                        "Attribute — metadata attached to an idea",
                };
            },
        },
        {
            // `from` / leading `import` only at top-level line start.
            match: /^(from|import)\b/,
            when: (ctx) => ctx.atLineStart && !ctx.inBlock,
            build: (value) => ({
                type: "keyword",
                text: value,
                tooltip: KEYWORD_TOOLTIPS[value],
            }),
        },
        {
            // Mid-line `import` / `as` only on an import statement line.
            match: /^(import|as)\b/,
            when: (ctx) => ctx.importLine && !ctx.inBlock,
            build: (value) => ({
                type: "keyword",
                text: value,
                tooltip: KEYWORD_TOOLTIPS[value],
            }),
        },
        {
            // Opaque INLINE_CODE — same shape as Rust match_inline_code (non-empty, no newline).
            match: /^`[^`\n]+`/,
            build: (value) => ({
                type: "inline-code",
                text: value,
                tooltip: "Inline code — opaque example text",
            }),
        },
        {
            match: /^(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/,
            build: (value) => ({
                type: "string",
                text: value,
                tooltip: context.inList
                    ? "Ideaset member — quoted idea name"
                    : context.atLineStart
                        ? "Import path or quoted idea name"
                        : "Quoted idea name",
            }),
        },
        {
            match: /^[{}()]/,
            build: (value) => ({
                type: "brace",
                text: value,
                tooltip: BRACE_TOOLTIPS[value],
            }),
        },
        {
            match: /^[:,.]/,
            build: (value) => ({
                type: "punctuation",
                text: value,
            }),
        },
        {
            match: IDEA_NAME,
            build: (value) => ideaToken(value, text, context),
        },
        {
            match: BODY_ID,
            build: (value) => {
                if (context.inList) {
                    return {
                        type: "idea",
                        text: value,
                        tooltip: "Ideaset or list member",
                    };
                }
                return {
                    type: context.inBlock ? "body" : "plain",
                    text: value,
                };
            },
        },
        {
            match: /^[^\s\w"`'@\[{}\],:.\-→─└]+/,
            build: (value) => ({
                type: context.inBlock ? "body" : "plain",
                text: value,
            }),
        },
    ];
    for (const pattern of patterns) {
        if (pattern.when && !pattern.when(context)) {
            continue;
        }
        const match = text.match(pattern.match);
        if (match) {
            return {
                token: pattern.build(match[0]),
                length: match[0].length,
            };
        }
    }
    return null;
}
function ideaToken(value, text, context) {
    if (context.inList) {
        return {
            type: "idea",
            text: value,
            tooltip: "Ideaset or list member",
        };
    }
    if (!context.atLineStart) {
        return {
            type: context.inBlock ? "body" : "plain",
            text: value,
        };
    }
    const after = text.slice(value.length);
    if (/^\s*\{/.test(after)) {
        return {
            type: "idea",
            text: value,
            tooltip: "Block idea — name followed by a body in curly braces",
        };
    }
    if (/^\s+\(/.test(after)) {
        return {
            type: "idea",
            text: value,
            tooltip: "Ideaset — groups ideas in a namespace",
        };
    }
    // Indented lines inside a block body are prose, not one-liner ideas.
    if (context.inBlock) {
        return {
            type: "body",
            text: value,
        };
    }
    if (/^\s+\S/.test(after) && !/^\s+@/.test(after)) {
        return {
            type: "idea",
            text: value,
            tooltip: "One-liner idea — name and body on the same line",
        };
    }
    return {
        type: "idea",
        text: value,
        tooltip: "Idea name",
    };
}
function escapeHtml(value) {
    return value
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
}
/** HTML for Reveal / static slides — same tokenization as RqCode. */
export function highlightRqHtml(code) {
    return tokenizeRq(code)
        .map((token) => {
        const text = escapeHtml(token.text);
        if (token.type === "plain") {
            return text;
        }
        return `<span class="rq-tok rq-tok-${token.type}">${text}</span>`;
    })
        .join("");
}
function decodeBasicEntities(value) {
    return value
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&quot;", '"')
        .replaceAll("&#39;", "'")
        .replaceAll("&amp;", "&");
}
/**
 * Replace plain text inside `code.language-rq` with tokenizer spans.
 * Authored vanilla Reveal slides keep source readable; the player runs this before insert.
 */
export function highlightRqCodeBlocksInHtml(html) {
    return html.replace(/(<code\b[^>]*\blanguage-rq\b[^>]*>)([\s\S]*?)(<\/code>)/gi, (_match, open, body, close) => {
        if (/\brq-tok\b/.test(body)) {
            return `${open}${body}${close}`;
        }
        const text = decodeBasicEntities(body.replace(/<[^>]+>/g, ""));
        return `${open}${highlightRqHtml(text)}${close}`;
    });
}
