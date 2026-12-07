// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_unsplash]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { join } from "node:path";

import { unsplashImageUrl, unsplashPosition } from "./unsplash-slide.ts";

describe("unsplash slide image", () => {
  it("builds a hotloaded Unsplash image URL", () => {
    const raw = unsplashImageUrl("photo-1498050108023-c5249f4df085");
    assert.ok(raw);
    const url = new URL(raw);
    assert.equal(
      `${url.origin}${url.pathname}`,
      "https://images.unsplash.com/photo-1498050108023-c5249f4df085",
    );
    assert.equal(url.searchParams.get("auto"), "format");
    assert.equal(url.searchParams.get("fit"), "crop");
    assert.equal(url.searchParams.get("w"), "1400");
    assert.equal(url.searchParams.get("h"), "788");
    assert.equal(url.searchParams.get("q"), "70");
    assert.equal(url.searchParams.get("utm_source"), "reqlan");
    assert.equal(url.searchParams.get("utm_medium"), "referral");
  });

  it("crops the photo for each position", () => {
    const id = "photo-1455390582262-044cdead277a";
    const size = (position: "below" | "right" | "background") => {
      const raw = unsplashImageUrl(id, position);
      assert.ok(raw);
      const url = new URL(raw);
      return [url.searchParams.get("w"), url.searchParams.get("h")];
    };
    assert.deepEqual(size("below"), ["1400", "788"]);
    assert.deepEqual(size("right"), ["1000", "1250"]);
    assert.deepEqual(size("background"), ["1600", "900"]);
    assert.equal(unsplashPosition(undefined), "below");
    assert.equal(unsplashPosition("right"), "right");
    assert.equal(unsplashPosition("left"), undefined);
    assert.equal(unsplashImageUrl(id, "left" as "below"), undefined);
  });

  it("uses the same Unsplash URL params in the standalone player", () => {
    const params = [
      'auto: "format"',
      'fit: "crop"',
      'below: { w: "1400", h: "788" }',
      'right: { w: "1000", h: "1250" }',
      'background: { w: "1600", h: "900" }',
      'q: "70"',
      'utm_source: "reqlan"',
      'utm_medium: "referral"',
      "https://images.unsplash.com/",
    ];
    const player = readFileSync(
      join(process.cwd(), "..", "presentations", "player", "player.js"),
      "utf8",
    );
    const lib = readFileSync(new URL("./unsplash-slide.ts", import.meta.url), "utf8");
    for (const param of params) {
      assert.ok(player.includes(param), param);
      assert.ok(lib.includes(param), param);
    }
  });

  it("rejects an id that is not an Unsplash photo", () => {
    assert.equal(unsplashImageUrl("logo"), undefined);
    assert.equal(unsplashImageUrl("https://images.unsplash.com/photo-1-a"), undefined);
    assert.equal(unsplashImageUrl("photo-1-"), undefined);
  });
});
