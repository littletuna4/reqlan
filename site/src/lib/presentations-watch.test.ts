// rq:["../../../reqlan rq/site/site.rq".sync_presentations]
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  ensurePresentationsRevision,
  presentationEventPath,
  presentationsRevisionRelativePath,
  revisionTokenFromSource,
  watchedPresentationPath,
  writePresentationsRevision,
} from "./presentations-watch.ts";

describe("presentations dev watch", () => {
  it("watches deck, asset, and manifest paths", () => {
    assert.equal(watchedPresentationPath("decks/gs-01-why-reqlan.jsonc"), true);
    assert.equal(watchedPresentationPath("decks/intro-reqlan/index.html"), true);
    assert.equal(watchedPresentationPath("decks/intro-reqlan/01-title.html"), true);
    assert.equal(watchedPresentationPath("assets/logo.svg"), true);
    assert.equal(watchedPresentationPath("assets/shots/activity-bar.png"), true);
    assert.equal(watchedPresentationPath("manifest.jsonc"), true);
    assert.equal(watchedPresentationPath("vendor/reveal.js/reveal.js"), false);
    assert.equal(watchedPresentationPath("player/player.js"), false);
    assert.equal(watchedPresentationPath("node_modules/reveal.js/package.json"), false);
    assert.equal(watchedPresentationPath("package.json"), false);
    assert.equal(watchedPresentationPath("decks/notes.txt"), false);
    assert.equal(watchedPresentationPath("decks/nested/extra.jsonc"), false);
    assert.equal(
      presentationEventPath("decks/intro-reqlan", "01-title.html"),
      "decks/intro-reqlan/01-title.html",
    );
    assert.equal(presentationEventPath("", "manifest.jsonc"), "manifest.jsonc");
  });

  it("changes the revision token when a watched file changes", () => {
    const dir = mkdtempSync(join(tmpdir(), "reqlan-presentations-"));
    try {
      mkdirSync(join(dir, "decks"), { recursive: true });
      mkdirSync(join(dir, "assets"), { recursive: true });
      mkdirSync(join(dir, "vendor/reveal.js"), { recursive: true });
      writeFileSync(join(dir, "manifest.jsonc"), "{}\n");
      writeFileSync(join(dir, "decks/a.jsonc"), "{}\n");
      writeFileSync(join(dir, "assets/logo.svg"), "<svg/>\n");
      writeFileSync(join(dir, "vendor/reveal.js/reveal.js"), "x");
      const first = revisionTokenFromSource(dir);
      writeFileSync(join(dir, "decks/a.jsonc"), "{ }\n");
      const second = revisionTokenFromSource(dir);
      assert.notEqual(first, second);
      writeFileSync(join(dir, "vendor/reveal.js/reveal.js"), "y");
      writeFileSync(join(dir, "player.js"), "z");
      assert.equal(revisionTokenFromSource(dir), second);
      writeFileSync(join(dir, "assets/logo.svg"), "<svg></svg>\n");
      assert.notEqual(revisionTokenFromSource(dir), second);
      mkdirSync(join(dir, "decks", "intro-reqlan"));
      writeFileSync(join(dir, "decks", "intro-reqlan", "01-title.html"), "<section></section>\n");
      const withSlide = revisionTokenFromSource(dir);
      writeFileSync(join(dir, "decks", "intro-reqlan", "01-title.html"), "<section> </section>\n");
      assert.notEqual(revisionTokenFromSource(dir), withSlide);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("writes the revision module once per token", () => {
    const siteDir = mkdtempSync(join(tmpdir(), "reqlan-site-"));
    try {
      assert.equal(writePresentationsRevision(siteDir, "abc"), true);
      assert.equal(writePresentationsRevision(siteDir, "abc"), false);
      const file = join(siteDir, presentationsRevisionRelativePath);
      const source = readFileSync(file, "utf8");
      assert.match(source, /export const presentationsRevision = "abc";/);
      assert.equal(writePresentationsRevision(siteDir, "def"), true);
      ensurePresentationsRevision(siteDir);
      assert.match(readFileSync(file, "utf8"), /"def"/);
    } finally {
      rmSync(siteDir, { recursive: true, force: true });
    }
  });
});
