// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_rq_highlight]
// rq:["../../../reqlan rq/extension/language/syntax/features-syntax-highlighting.rq".completion_site_identifier_charset]
// rq:["../../../reqlan rq/language/syntax.rq".inline_code]
// rq:["../../../reqlan rq/language/syntax.rq".code_snippets]
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  highlightRqCodeBlocksInHtml,
  highlightRqHtml,
  tokenizeRq,
} from "./rq-highlight.ts";

describe("rq highlight", () => {
  it("tokenizes idea names and attributes", () => {
    const tokens = tokenizeRq(
      "session_refresh {\n    refresh tokens rotate on use\n    @status in-progress\n}",
    );
    assert.ok(tokens.some((token) => token.type === "idea" && token.text === "session_refresh"));
    assert.ok(tokens.some((token) => token.type === "attribute" && token.text === "@status"));
    assert.ok(tokens.some((token) => token.type === "body" && token.text === "in-progress"));
    assert.match(highlightRqHtml("@status done"), /rq-tok-attribute/);
  });

  it("keeps hyphenated idea names as one ID token", () => {
    const name =
      "agent-intent-drifts-out-of-the-repo-and-agents-are-starved-of-the-why";
    const tokens = tokenizeRq(`${name} {\n    @status to-prove\n}`);
    assert.ok(tokens.some((token) => token.type === "idea" && token.text === name));
    assert.equal(
      tokens.filter((token) => token.type === "idea" && token.text === "agent").length,
      0,
    );
    assert.ok(tokens.some((token) => token.type === "body" && token.text === "to-prove"));
  });

  it("tokenizes single-backtick inline code as one opaque span", () => {
    const tokens = tokenizeRq(
      "start {\n    Make a declarative `architecture.rq` file.\n}",
    );
    assert.ok(
      tokens.some(
        (token) =>
          token.type === "inline-code" && token.text === "`architecture.rq`",
      ),
    );
    assert.match(highlightRqHtml("`architecture.rq`"), /rq-tok-inline-code/);
  });

  it("tokenizes line-start triple backticks as a code fence", () => {
    const tokens = tokenizeRq(
      "idea {\n    ```rq\n    import \"x\"\n    ```\n}",
    );
    const fenceText = tokens
      .filter((token) => token.type === "code-fence")
      .map((token) => token.text)
      .join("");
    assert.equal(fenceText, "```rq\n    import \"x\"\n    ```");
    assert.equal(
      tokens.some((token) => token.type === "keyword" && token.text === "import"),
      false,
    );
  });

  it("does not treat mid-line triple backticks as a code fence", () => {
    const tokens = tokenizeRq(
      "idea {\n    fenced ``` bodies must not open comments\n    later ok\n}",
    );
    assert.equal(
      tokens.some((token) => token.type === "code-fence"),
      false,
    );
    assert.ok(tokens.some((token) => token.type === "body" && token.text === "later"));
  });

  it("highlights language-rq blocks in authored slide html", () => {
    const source = `<pre class="code" data-lang="rq"><span class="code-label">claim</span><code class="language-rq nohighlight" data-noescape>agent-intent-drifts-out-of-the-repo-and-agents-are-starved-of-the-why {
    The rule ends up in a chat.
    aligns with [session.login]
    implemented in ["./src/auth.ts".rotate]
    @status to-prove
}</code></pre>`;
    const html = highlightRqCodeBlocksInHtml(source);
    assert.match(
      html,
      /rq-tok-idea">agent-intent-drifts-out-of-the-repo-and-agents-are-starved-of-the-why</,
    );
    assert.match(html, /rq-tok-attribute/);
    assert.match(html, /rq-tok-ref/);
    assert.match(html, /rq-tok-file-ref/);
    assert.equal(highlightRqCodeBlocksInHtml(html), html);
  });
});
