// rq:["../../reqlan rq/site/site.rq".sync_presentations]
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

import { parseJsonc } from "../src/lib/parse-jsonc.ts";
import {
  copyRevealDeckHtml,
  presentationSourceDir,
  revisionTokenFromSource,
  writePresentationsRevision,
} from "../src/lib/presentations-watch.ts";

const siteDir = fileURLToPath(new URL("..", import.meta.url));
const sourceDir = presentationSourceDir(siteDir);
const targetDir = resolve(siteDir, "public", "presentations");

// Player HTML is an App Router page at /presentations/player/ — do not copy
// presentations/player into public (it would collide with the exported page).
const required = [
  "manifest.jsonc",
  "decks/gs-01-why-reqlan.jsonc",
  "vendor/reveal.js/reveal.js",
  "vendor/reveal.js/reveal.css",
  "vendor/reveal.js/reset.css",
  "vendor/reveal.js/plugin/highlight/highlight.js",
  "assets/logo.svg",
];

type Manifest = {
  decks: Array<Record<string, unknown> & { deck?: string }>;
};

function assertSources(): void {
  for (const relativePath of required) {
    const absolute = resolve(sourceDir, relativePath);
    if (!existsSync(absolute)) {
      throw new Error(`Presentations sync missing source file: ${relativePath}`);
    }
  }
}

function copyAuthoredTree(): void {
  if (existsSync(targetDir)) {
    rmSync(targetDir, { recursive: true, force: true });
  }
  mkdirSync(resolve(siteDir, "public"), { recursive: true });

  cpSync(sourceDir, targetDir, {
    recursive: true,
    filter: (src) => {
      const rel = relative(sourceDir, src).replaceAll("\\", "/");
      if (rel === "node_modules" || rel.startsWith("node_modules/")) {
        return false;
      }
      if (rel === "player" || rel.startsWith("player/")) {
        return false;
      }
      if (
        rel === "package.json" ||
        rel === "README.md" ||
        rel === "pnpm-lock.yaml"
      ) {
        return false;
      }
      // Authored JSONC stays in presentations/; runtime JSON is emitted below.
      if (rel.endsWith(".jsonc") || rel.endsWith(".schema.json")) {
        return false;
      }
      return true;
    },
  });
}

function emitAuthoredJson(): void {
  const decksSourceDir = resolve(sourceDir, "decks");
  const decksTargetDir = resolve(targetDir, "decks");
  mkdirSync(decksTargetDir, { recursive: true });

  const authored = new Set<string>();
  for (const name of readdirSync(decksSourceDir)) {
    if (!name.endsWith(".jsonc")) continue;
    const deck = parseJsonc(
      readFileSync(join(decksSourceDir, name), "utf8"),
    ) as Record<string, unknown>;
    delete deck.$schema;
    const outName = name.replace(/\.jsonc$/, ".json");
    authored.add(outName);
    writeFileSync(
      join(decksTargetDir, outName),
      `${JSON.stringify(deck, null, 2)}\n`,
    );
  }

  if (existsSync(decksTargetDir)) {
    for (const name of readdirSync(decksTargetDir)) {
      if (!name.endsWith(".json") || authored.has(name)) continue;
      rmSync(join(decksTargetDir, name));
    }
  }

  const manifest = parseJsonc(
    readFileSync(resolve(sourceDir, "manifest.jsonc"), "utf8"),
  ) as Manifest;

  for (const entry of manifest.decks) {
    if (typeof entry.deck === "string") {
      entry.deck = entry.deck.replace(/\.jsonc$/, ".json");
    }
  }

  writeFileSync(
    resolve(targetDir, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
}

function relativeFiles(root: string): Set<string> {
  const out = new Set<string>();
  const walk = (dir: string, prefix: string): void => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(join(dir, entry.name), rel);
      } else {
        out.add(rel);
      }
    }
  };
  walk(root, "");
  return out;
}

function syncAssetsInPlace(): void {
  const assetsSource = resolve(sourceDir, "assets");
  const assetsTarget = resolve(targetDir, "assets");
  if (!existsSync(assetsSource)) return;
  mkdirSync(assetsTarget, { recursive: true });
  cpSync(assetsSource, assetsTarget, { recursive: true });
  const authored = relativeFiles(assetsSource);
  for (const rel of relativeFiles(assetsTarget)) {
    if (!authored.has(rel)) {
      rmSync(join(assetsTarget, rel));
    }
  }
}

function publishRevision(): boolean {
  return writePresentationsRevision(siteDir, revisionTokenFromSource(sourceDir));
}

export function syncPresentations(): void {
  assertSources();
  copyAuthoredTree();
  emitAuthoredJson();

  if (existsSync(resolve(targetDir, "player"))) {
    throw new Error("Sync incorrectly copied presentations/player into public");
  }

  publishRevision();
  console.log(
    `Synced presentations (JSONC→JSON decks/assets/vendor) → ${targetDir}`,
  );
}

/** Refresh JSON and assets without replacing vendored Reveal. */
export function syncPresentationsForDev(): void {
  const reveal = resolve(targetDir, "vendor/reveal.js/reveal.js");
  if (!existsSync(reveal)) {
    syncPresentations();
    return;
  }
  emitAuthoredJson();
  copyRevealDeckHtml(resolve(sourceDir, "decks"), resolve(targetDir, "decks"));
  syncAssetsInPlace();
  if (publishRevision()) {
    console.log("Updated presentations for dev");
  }
}

const entry = process.argv[1];
const isDirectRun =
  entry !== undefined && import.meta.url === pathToFileURL(resolve(entry)).href;

if (isDirectRun) {
  syncPresentations();
}
