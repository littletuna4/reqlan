// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_pack_format]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_unsplash]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_opener]
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import { parseJsonc } from "../lib/parse-jsonc.ts";

const decksDir = join(process.cwd(), "..", "presentations", "decks");

describe("presentation deck schema", () => {
  it("points every authored deck at deck.schema.json", () => {
    const names = readdirSync(decksDir).filter((name) => name.endsWith(".jsonc"));
    assert.ok(names.length > 0);
    for (const name of names) {
      const deck = parseJsonc(readFileSync(join(decksDir, name), "utf8")) as {
        $schema?: unknown;
      };
      assert.equal(deck.$schema, "../deck.schema.json", name);
    }
  });

  it("hotloads a few Unsplash images on the intro deck", () => {
    const deck = parseJsonc(
      readFileSync(join(decksDir, "intro-reqlan.jsonc"), "utf8"),
    ) as {
      slides: Array<{
        id: string;
        content: {
          unsplash?: string;
          unsplash_position?: string;
          asset?: string;
          code?: string;
          code_b?: string;
        };
      }>;
    };
    const images = deck.slides
      .filter((slide) => slide.content.unsplash)
      .map((slide) => [slide.id, slide.content.unsplash, slide.content.unsplash_position]);
    assert.deepEqual(images, [
      ["problem", "photo-1498050108023-c5249f4df085", "right"],
      ["idea", "photo-1455390582262-044cdead277a", "below"],
      ["qa", "photo-1475721027785-f74eccf877e2", "background"],
    ]);
    for (const slide of deck.slides) {
      if (!slide.content.unsplash) continue;
      assert.equal(slide.content.asset, undefined, slide.id);
      assert.equal(slide.content.code, undefined, slide.id);
      assert.equal(slide.content.code_b, undefined, slide.id);
    }
  });

  it("centers the intro opener", () => {
    const deck = parseJsonc(
      readFileSync(join(decksDir, "intro-reqlan.jsonc"), "utf8"),
    ) as {
      slides: Array<{ id: string; role?: string }>;
    };
    assert.equal(deck.slides[0]?.id, "title");
    assert.equal(deck.slides[0]?.role, "opener");
    const rest = deck.slides.slice(1).filter((slide) => slide.role);
    assert.deepEqual(rest, []);
  });
});
