// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_pack_format]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_opener]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".intro_presenter_card]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".intro_assertion_weave]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".vanilla_reveal_deck]
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import { parseJsonc } from "../lib/parse-jsonc.ts";
import { assembleRevealFolder, parseRevealIndex, vanillaRevealHtml } from "../lib/vanilla-reveal.ts";

const decksDir = join(process.cwd(), "..", "presentations", "decks");

function introHtml(): string {
  const dir = join(decksDir, "intro-reqlan");
  const indexHtml = readFileSync(join(dir, "index.html"), "utf8");
  const files = new Map<string, string>();
  for (const href of parseRevealIndex(indexHtml).hrefs) {
    files.set(href, readFileSync(join(dir, href), "utf8"));
  }
  return vanillaRevealHtml(assembleRevealFolder(indexHtml, files));
}

describe("presentation deck schema", () => {
  it("points every structured deck at deck.schema.json", () => {
    const names = readdirSync(decksDir).filter((name) => name.endsWith(".jsonc"));
    assert.ok(names.length > 0);
    for (const name of names) {
      const deck = parseJsonc(readFileSync(join(decksDir, name), "utf8")) as {
        $schema?: unknown;
        format?: unknown;
      };
      assert.equal(deck.format, undefined, name);
      assert.equal(deck.$schema, "../deck.schema.json", name);
    }
  });

  it("plays nineteen intro slides in S1 to S19 order", () => {
    const dir = join(decksDir, "intro-reqlan");
    const indexHtml = readFileSync(join(dir, "index.html"), "utf8");
    const { hrefs } = parseRevealIndex(indexHtml);
    assert.deepEqual(hrefs, [
      "01-title.html",
      "02-problem.html",
      "03-agents-why.html",
      "04-what-developers-do.html",
      "05-stack.html",
      "06-what-it-is.html",
      "07-why-not-markdown.html",
      "08-start.html",
      "09-write.html",
      "10-pin-from-code.html",
      "11-editor.html",
      "12-demo.html",
      "13-exports.html",
      "14-for-agents.html",
      "15-adoption.html",
      "16-limits.html",
      "17-under-the-hood.html",
      "18-ledger.html",
      "19-thank-you.html",
    ]);
    const html = introHtml();
    assert.match(html, /data-slide-id="problem"[\s\S]*assertion-card/);
    assert.match(html, /data-slide-id="ledger"[\s\S]*ledger-pip--open/);
    assert.match(html, /data-slide-id="thank-you"[\s\S]*Thank you\./);
  });

  it("lays out the intro title slide", () => {
    const html = introHtml();
    assert.match(html, /class="bg-brand-dark slide-role-opener"[^>]*data-slide-id="title"/);
    assert.match(
      html,
      /data-slide-id="title"[\s\S]*class="slide-layout slide-layout--title"[\s\S]*<h2>reqlan<\/h2>[\s\S]*class="subtitle">quality code at agentic velocity<\/p>[\s\S]*class="title-card title-card--brand"[\s\S]*reqlan-qr\.svg[\s\S]*href="https:\/\/reqlan\.com\/"[\s\S]*href="https:\/\/github\.com\/littletuna4\/reqlan"[\s\S]*class="title-footer"[\s\S]*datetime="2026-12-07"[\s\S]*7 December 2026[\s\S]*class="title-footer__context">Brisbane</,
    );
    const rest = html.replace(
      /<section\b[^>]*data-slide-id="title"[\s\S]*?<\/section>/,
      "",
    );
    assert.equal(rest.includes("slide-role-opener"), false);
  });

  it("shows a presenter card on the intro title slide", () => {
    const html = introHtml();
    assert.match(
      html,
      /data-slide-id="title"[\s\S]*class="title-card title-card--brand"[\s\S]*class="presenter-card" href="https:\/\/tony\.is-a\.dev\/"[\s\S]*class="presenter-card__placeholder"[^>]*>TC<\/span>[\s\S]*src="https:\/\/tony\.is-a\.dev\/assets\/headshots\/anthony-cerqui\.png"[\s\S]*referrerpolicy="no-referrer"[\s\S]*Tony Cerqui[\s\S]*Process engineer &amp; software developer/,
    );
  });
});
