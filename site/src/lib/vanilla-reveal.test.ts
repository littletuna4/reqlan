// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".vanilla_reveal_deck]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { join } from "node:path";

import { parseJsonc } from "./parse-jsonc.ts";
import {
  assembleRevealFolder,
  deckKind,
  parseRevealIndex,
  vanillaRevealHtml,
} from "./vanilla-reveal.ts";
import {
  assembleRevealFolder as playerAssemble,
  deckKind as playerDeckKind,
  vanillaRevealHtml as playerVanillaRevealHtml,
} from "../../../presentations/player/vanilla-reveal.js";

function introFolder(): { indexHtml: string; files: Map<string, string> } {
  const dir = join(process.cwd(), "..", "presentations", "decks", "intro-reqlan");
  const indexHtml = readFileSync(join(dir, "index.html"), "utf8");
  const files = new Map<string, string>();
  for (const href of parseRevealIndex(indexHtml).hrefs) {
    files.set(href, readFileSync(join(dir, href), "utf8"));
  }
  return { indexHtml, files };
}

describe("vanilla reveal deck", () => {
  it("plays the intro deck as vanilla Reveal sections", () => {
    const { indexHtml, files } = introFolder();
    const deck = assembleRevealFolder(indexHtml, files);
    assert.equal(deck.id, "intro-reqlan");
    assert.equal(deck.title, "reqlan: quality code at agentic velocity");
    assert.equal(deckKind(deck), "reveal");
    const html = vanillaRevealHtml(deck);
    const sections = html.match(/<section\b/g);
    assert.equal(sections?.length, 18);
    assert.match(html, /data-slide-id="title"/);
    assert.match(html, /data-slide-id="thank-you"/);
    assert.equal(playerVanillaRevealHtml(deck), html);
    assert.equal(playerDeckKind(deck), "reveal");
    assert.equal(vanillaRevealHtml(playerAssemble(indexHtml, files)), html);
  });

  it("leaves a structured deck on the structured handler", () => {
    const deck = parseJsonc(
      readFileSync(
        join(process.cwd(), "..", "presentations", "decks", "gs-01-why-reqlan.jsonc"),
        "utf8",
      ),
    );
    assert.equal(deckKind(deck), "structured");
    assert.throws(() => vanillaRevealHtml(deck), /Not a reveal deck/);
  });

  it("rejects an unknown format and a section id that does not match", () => {
    assert.throws(() => deckKind({ format: "markdown" }), /Unknown deck format/);
    assert.throws(
      () =>
        vanillaRevealHtml({
          format: "reveal",
          slides: [
            {
              id: "title",
              html: '<section data-slide-id="other"></section>',
            },
          ],
        }),
      /section id does not match/,
    );
    assert.throws(
      () =>
        parseRevealIndex(
          '<html data-deck-id="x" data-transition="fade"><title>T</title><link rel="slide" href="../secret.html" /></html>',
        ),
      /same-folder html file/,
    );
  });
});
