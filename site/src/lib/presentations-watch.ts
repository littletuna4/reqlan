// rq:["../../../reqlan rq/site/site.rq".sync_presentations]
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";

export const presentationsRevisionRelativePath =
  "src/content/presentations-revision.live.ts";

export function presentationSourceDir(siteDir: string): string {
  return resolve(siteDir, "..", "presentations");
}

/** Authored files that site dev must watch. Vendor, player, and packages are out of scope. */
export function watchedPresentationPath(relativePath: string): boolean {
  const rel = relativePath.replaceAll("\\", "/").replace(/^\.\//, "");
  if (rel === "manifest.jsonc") {
    return true;
  }
  if (/^decks\/[^/]+\.jsonc$/.test(rel)) {
    return true;
  }
  if (/^decks\/[^/]+\/[^/]+\.html$/.test(rel)) {
    return true;
  }
  if (!rel.startsWith("assets/")) {
    return false;
  }
  const base = rel.slice(rel.lastIndexOf("/") + 1);
  return base.length > 0 && !base.startsWith(".");
}

export function presentationEventPath(prefix: string, filename: string): string {
  const name = filename.replaceAll("\\", "/");
  return prefix.length > 0 ? `${prefix}/${name}` : name;
}

export type PresentationWatchRoot = {
  dir: string;
  recursive: boolean;
  prefix: string;
};

export function presentationWatchRoots(sourceDir: string): PresentationWatchRoot[] {
  return [
    { dir: sourceDir, recursive: false, prefix: "" },
    { dir: join(sourceDir, "decks"), recursive: true, prefix: "decks" },
    { dir: join(sourceDir, "assets"), recursive: true, prefix: "assets" },
  ];
}

function collectWatchedFiles(dir: string, prefix: string, out: string[]): void {
  if (!existsSync(dir)) {
    return;
  }
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      collectWatchedFiles(join(dir, entry.name), rel, out);
      continue;
    }
    if (watchedPresentationPath(rel)) {
      out.push(rel);
    }
  }
}

export function revisionTokenFromSource(sourceDir: string): string {
  const files: string[] = [];
  if (existsSync(join(sourceDir, "manifest.jsonc"))) {
    files.push("manifest.jsonc");
  }
  collectWatchedFiles(join(sourceDir, "decks"), "decks", files);
  collectWatchedFiles(join(sourceDir, "assets"), "assets", files);
  files.sort();

  const hash = createHash("sha256");
  for (const rel of files) {
    hash.update(rel);
    hash.update("\0");
    hash.update(readFileSync(join(sourceDir, rel)));
    hash.update("\0");
  }
  return hash.digest("hex").slice(0, 16);
}

function revisionModuleSource(token: string): string {
  return `// rq:["../../../reqlan rq/site/site.rq".sync_presentations]\nexport const presentationsRevision = ${JSON.stringify(token)};\n`;
}

/** Returns true when the module contents change. */
export function writePresentationsRevision(siteDir: string, token: string): boolean {
  const file = join(siteDir, presentationsRevisionRelativePath);
  const next = revisionModuleSource(token);
  if (existsSync(file) && readFileSync(file, "utf8") === next) {
    return false;
  }
  mkdirSync(join(siteDir, "src/content"), { recursive: true });
  writeFileSync(file, next);
  return true;
}

/** Copy reveal deck folders (index.html plus slide html) into the public decks dir. */
export function copyRevealDeckHtml(sourceDecksDir: string, targetDecksDir: string): void {
  if (!existsSync(sourceDecksDir)) return;
  mkdirSync(targetDecksDir, { recursive: true });
  const sourceNames = new Set<string>();
  for (const entry of readdirSync(sourceDecksDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const sourceDeck = join(sourceDecksDir, entry.name);
    const names = readdirSync(sourceDeck).filter((name) => name.endsWith(".html"));
    if (!names.includes("index.html")) continue;
    sourceNames.add(entry.name);
    const targetDeck = join(targetDecksDir, entry.name);
    mkdirSync(targetDeck, { recursive: true });
    const authored = new Set(names);
    for (const name of names) {
      cpSync(join(sourceDeck, name), join(targetDeck, name));
    }
    for (const name of readdirSync(targetDeck)) {
      if (name.endsWith(".html") && !authored.has(name)) {
        rmSync(join(targetDeck, name));
      }
    }
  }
  for (const entry of readdirSync(targetDecksDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || sourceNames.has(entry.name)) continue;
    const targetDeck = join(targetDecksDir, entry.name);
    if (existsSync(join(targetDeck, "index.html"))) {
      rmSync(targetDeck, { recursive: true, force: true });
    }
  }
}

export function ensurePresentationsRevision(siteDir: string): void {
  const file = join(siteDir, presentationsRevisionRelativePath);
  if (!existsSync(file)) {
    writePresentationsRevision(siteDir, "0");
  }
}
