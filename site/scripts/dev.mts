// rq:["../../reqlan rq/site/site.rq".sync_presentations]
import { spawn } from "node:child_process";
import { existsSync, watch, type FSWatcher } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  presentationEventPath,
  presentationSourceDir,
  presentationWatchRoots,
  watchedPresentationPath,
} from "../src/lib/presentations-watch.ts";
import { syncPresentationsForDev } from "./sync-presentations.mts";

const siteDir = fileURLToPath(new URL("..", import.meta.url));
const sourceDir = presentationSourceDir(siteDir);

function devArgs(): string[] {
  const index = process.argv.findIndex(
    (arg) => arg.endsWith(`${join("scripts", "dev.mts")}`) || arg.endsWith("dev.mts"),
  );
  if (index === -1) {
    return [];
  }
  return process.argv.slice(index + 1);
}

function watchPresentations(onChange: () => void): () => void {
  const watchers: FSWatcher[] = [];
  for (const root of presentationWatchRoots(sourceDir)) {
    if (!existsSync(root.dir)) {
      continue;
    }
    watchers.push(
      watch(root.dir, { recursive: root.recursive }, (_event, filename) => {
        if (filename === null) {
          return;
        }
        const rel = presentationEventPath(root.prefix, filename.toString());
        if (!watchedPresentationPath(rel)) {
          return;
        }
        onChange();
      }),
    );
  }

  return () => {
    for (const watcher of watchers) {
      watcher.close();
    }
  };
}

let timer: NodeJS.Timeout | undefined;
let running = false;
let again = false;

function runSync(): void {
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    syncPresentationsForDev();
  } catch (error) {
    console.error(error);
  } finally {
    running = false;
    if (again) {
      again = false;
      runSync();
    }
  }
}

function scheduleSync(): void {
  if (timer) {
    clearTimeout(timer);
  }
  timer = setTimeout(() => {
    timer = undefined;
    runSync();
  }, 150);
}

const stopWatch = watchPresentations(scheduleSync);
const nextBin = join(siteDir, "node_modules", ".bin", "next");
const child = spawn(nextBin, ["dev", ...devArgs()], {
  cwd: siteDir,
  stdio: "inherit",
  env: process.env,
});

function shutdown(signal: NodeJS.Signals): void {
  if (timer) {
    clearTimeout(timer);
  }
  stopWatch();
  child.kill(signal);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

child.on("exit", (code, signal) => {
  if (timer) {
    clearTimeout(timer);
  }
  stopWatch();
  if (signal === "SIGINT" || signal === "SIGTERM") {
    process.exit(0);
  }
  if (signal) {
    process.exit(1);
  }
  process.exit(code ?? 0);
});

child.on("error", (error) => {
  console.error(error);
  stopWatch();
  process.exit(1);
});
