// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_pack_format]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_unsplash]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_opener]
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

  it("hotloads a few Unsplash images on the intro deck", () => {
    const html = introHtml();
    assert.match(
      html,
      /data-slide-id="problem"[\s\S]*slide-layout--unsplash-right[\s\S]*photo-1498050108023-c5249f4df085/,
    );
    assert.match(
      html,
      /data-slide-id="idea"[\s\S]*slide-asset--unsplash"[\s\S]*photo-1455390582262-044cdead277a/,
    );
    assert.match(
      html,
      /class="bg-brand-dark has-unsplash-bg"[^>]*data-slide-id="qa"[\s\S]*slide-media--background[\s\S]*photo-1475721027785-f74eccf877e2/,
    );
  });

  it("centers the intro opener", () => {
    const html = introHtml();
    assert.match(html, /class="bg-brand-dark slide-role-opener"[^>]*data-slide-id="title"/);
    const rest = html.replace(
      /<section\b[^>]*data-slide-id="title"[\s\S]*?<\/section>/,
      "",
    );
    assert.equal(rest.includes("slide-role-opener"), false);
  });
});
