// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_pack_format]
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
});
