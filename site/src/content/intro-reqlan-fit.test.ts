// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".intro_slide_fit]
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { after, before, describe, it } from "node:test";
import { chromium, type Browser, type Page } from "playwright";

const root = resolve(process.cwd(), "..");
const presentations = join(root, "presentations");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".map": "application/json",
};

/** Site player frame — see PresentationPlayer Reveal.initialize. */
const SITE_WIDTH = 720;
const SITE_HEIGHT = 480;
const SITE_MARGIN = 0.04;

const HARNESS = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <base href="/" />
  <link rel="stylesheet" href="/vendor/reveal.js/reset.css" />
  <link rel="stylesheet" href="/vendor/reveal.js/reveal.css" />
  <link rel="stylesheet" href="/fonts/inter/400.css" />
  <link rel="stylesheet" href="/fonts/inter/600.css" />
  <link rel="stylesheet" href="/reveal-player.css" />
  <style>
    html, body { margin: 0; height: 100%; background: #120e0c; overflow: hidden; }
    .presentation-player { width: 100%; height: 100%; }
  </style>
</head>
<body>
  <div class="presentation-player">
    <div class="reveal"><div class="slides" id="slides"></div></div>
  </div>
  <script type="module">
    import Reveal from "/vendor/reveal.js/reveal.esm.js";
    import RevealHighlight from "/vendor/reveal.js/plugin/highlight/highlight.esm.js";
    import { highlightRqCodeBlocksInHtml } from "/player/rq-highlight.js";
    import {
      assembleRevealFolder,
      parseRevealIndex,
      vanillaRevealHtml,
    } from "/player/vanilla-reveal.js";

    const indexResponse = await fetch("/decks/intro-reqlan/index.html");
    const indexHtml = await indexResponse.text();
    const index = parseRevealIndex(indexHtml);
    const files = new Map();
    for (const href of index.hrefs) {
      const res = await fetch("/decks/intro-reqlan/" + href);
      files.set(href, await res.text());
    }
    const deck = assembleRevealFolder(indexHtml, files);
    document.getElementById("slides").innerHTML =
      highlightRqCodeBlocksInHtml(vanillaRevealHtml(deck));

    await Reveal.initialize({
      embedded: true,
      hash: false,
      fragmentInURL: false,
      slideNumber: false,
      controls: false,
      progress: false,
      transition: deck.transition || "fade",
      backgroundTransition: "fade",
      width: ${SITE_WIDTH},
      height: ${SITE_HEIGHT},
      margin: ${SITE_MARGIN},
      minScale: 0.4,
      maxScale: 2.5,
      center: false,
      plugins: [RevealHighlight],
    });
    window.__deckReady = true;
    window.Reveal = Reveal;
  </script>
</body>
</html>`;

type FitServer = { url: string; close: () => Promise<void> };

function mapPath(urlPath: string): string | "harness" {
  if (urlPath === "/" || urlPath === "/harness.html") return "harness";
  if (urlPath === "/reveal-player.css") {
    return join(root, "site/src/styles/reveal-player.css");
  }
  if (urlPath.startsWith("/fonts/inter/")) {
    return join(
      root,
      "site/node_modules/@fontsource/inter",
      urlPath.slice("/fonts/inter/".length),
    );
  }
  return join(presentations, urlPath.replace(/^\//, ""));
}

async function startFitServer(): Promise<FitServer> {
  const server: Server = createServer(async (req, res) => {
    try {
      const raw = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/");
      const mapped = mapPath(raw);
      if (mapped === "harness") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(HARNESS);
        return;
      }
      const filePath = normalize(mapped);
      const body = await readFile(filePath);
      const type = MIME[extname(filePath)] ?? "application/octet-stream";
      res.writeHead(200, { "Content-Type": type }).end(body);
    } catch {
      res.writeHead(404).end("Not found");
    }
  });

  await new Promise<void>((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolveListen());
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to bind fit-check server");
  }
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise((resolveClose, reject) => {
        server.close((error) => (error ? reject(error) : resolveClose()));
      }),
  };
}

type Overflow = {
  index: number;
  id: string;
  overflowPx: number;
  scrollHeight: number;
  clientHeight: number;
};

type RevealFitApi = {
  getTotalSlides: () => number;
  slide: (index: number) => void;
  nextFragment: () => boolean;
};

async function measureOverflows(page: Page): Promise<Overflow[]> {
  return page.evaluate(async () => {
    const api = (window as unknown as { Reveal: RevealFitApi }).Reveal;
    const total = api.getTotalSlides();
    const bad: Overflow[] = [];
    for (let i = 0; i < total; i += 1) {
      api.slide(i);
      let guard = 0;
      while (api.nextFragment() && guard++ < 80) {
        /* reveal every fragment — densest layout */
      }
      await new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      );
      const section = document.querySelector("section.present");
      const layout = section?.querySelector(".slide-layout");
      const id = section?.getAttribute("data-slide-id") ?? `slide-${i}`;
      if (!(layout instanceof HTMLElement)) {
        bad.push({
          index: i,
          id,
          overflowPx: Number.POSITIVE_INFINITY,
          scrollHeight: 0,
          clientHeight: 0,
        });
        continue;
      }
      const overflowPx = layout.scrollHeight - layout.clientHeight;
      if (overflowPx > 1) {
        bad.push({
          index: i,
          id,
          overflowPx: Number(overflowPx.toFixed(1)),
          scrollHeight: layout.scrollHeight,
          clientHeight: layout.clientHeight,
        });
      }
    }
    return bad;
  });
}

describe("intro-reqlan slide fit", () => {
  let server: FitServer;
  let browser: Browser;

  before(async () => {
    server = await startFitServer();
    try {
      browser = await chromium.launch({ headless: true });
    } catch (error) {
      await server.close();
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Playwright Chromium failed to launch. Run \`pnpm exec playwright install chromium\` in site/.\n${detail}`,
      );
    }
  });

  after(async () => {
    await browser?.close();
    await server?.close();
  });

  it("keeps every intro slide layout inside the frame with no scroll", async () => {
    const page = await browser.newPage({
      viewport: { width: 1400, height: 900 },
    });
    try {
      await page.goto(`${server.url}/harness.html`, { waitUntil: "networkidle" });
      await page.waitForFunction(
        () => (window as unknown as { __deckReady?: boolean }).__deckReady === true,
        null,
        { timeout: 20_000 },
      );
      const bad = await measureOverflows(page);
      assert.deepEqual(
        bad,
        [],
        bad
          .map(
            (row) =>
              `${row.id} (slide ${row.index + 1}): +${row.overflowPx}px ` +
              `(${row.scrollHeight}>${row.clientHeight})`,
          )
          .join("; "),
      );
    } finally {
      await page.close();
    }
  });
});
