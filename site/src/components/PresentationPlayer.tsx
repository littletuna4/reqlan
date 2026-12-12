"use client";
// rq:["../../../reqlan rq/site/site.rq".sync_presentations]
// rq:["../../../reqlan rq/site/site.rq".player_slide_url]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_visual_system]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_opener]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_unsplash]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".vanilla_reveal_deck]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_rq_highlight]

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { parseAsInteger, parseAsString, useQueryState } from "nuqs";

import { highlightRqCodeBlocksInHtml, highlightRqHtml } from "@/lib/rq-highlight";
import { sitePath } from "@/lib/paths";
import {
  indexOfSlideId,
  normalizeSlideFragment,
  normalizeSlideId,
  type SlideFragment,
  type SlideId,
} from "@/lib/tutorial-transport";
import { unsplashImageUrl, unsplashPosition, type UnsplashPosition } from "@/lib/unsplash-slide";
import {
  assembleRevealFolder,
  deckKind,
  parseRevealIndex,
  vanillaRevealHtml,
} from "@/lib/vanilla-reveal";
import "@/styles/reveal-player.css";

const MSG_SOURCE = "reqlan-tutorial";

const slideParser = parseAsInteger.withDefault(1).withOptions({
  history: "replace",
  clearOnDefault: true,
  shallow: true,
});

const slideIdParser = parseAsString.withOptions({
  history: "replace",
  shallow: true,
});

const fragmentParser = parseAsInteger.withOptions({
  history: "replace",
  shallow: true,
});

type SlideContent = {
  kicker?: string;
  heading?: string;
  body?: string;
  code?: string;
  code_lang?: string;
  code_label?: string;
  code_b?: string;
  code_b_lang?: string;
  code_b_label?: string;
  asset?: string;
  unsplash?: string;
  unsplash_position?: string;
  fragments?: string[];
};

type Slide = {
  id?: string;
  role?: string;
  transition?: string;
  background?: string;
  content?: SlideContent;
  notes?: string;
};

type Deck = {
  id?: string;
  title?: string;
  format?: string;
  transition?: string;
  slides?: Slide[];
};

type RevealApi = {
  initialize: (options?: Record<string, unknown>) => Promise<RevealApi> | RevealApi;
  destroy?: () => void;
  next?: () => void;
  prev?: () => void;
  navigateNext?: () => void;
  navigatePrev?: () => void;
  right?: () => void;
  left?: () => void;
  slide?: (h: number, v?: number, f?: number) => void;
  getIndices?: () => { h: number; v: number; f?: number };
  getCurrentSlide?: () => HTMLElement | undefined;
  getTotalSlides?: () => number;
  isLastSlide?: () => boolean;
  isFirstSlide?: () => boolean;
  availableRoutes?: () => {
    left?: boolean;
    right?: boolean;
    up?: boolean;
    down?: boolean;
  };
  availableFragments?: () => { prev?: boolean; next?: boolean };
  layout?: () => void;
  on?: (event: string, callback: () => void) => void;
  off?: (event: string, callback: () => void) => void;
  configure?: (options: Record<string, unknown>) => void;
  isReady?: () => boolean;
};

function revealFragmentIndex(api: RevealApi): SlideFragment {
  return normalizeSlideFragment(api.getIndices?.().f);
}

function revealSlideId(api: RevealApi): SlideId {
  const el = api.getCurrentSlide?.();
  if (!(el instanceof HTMLElement)) {
    return null;
  }
  return normalizeSlideId(el.getAttribute("data-slide-id"));
}

function startIndexFromUrl(
  slidesRoot: HTMLElement,
  slideParam: string | null,
  idParam: string | null,
): number {
  const byId = normalizeSlideId(idParam);
  if (byId) {
    const found = indexOfSlideId(slidesRoot, byId);
    if (found !== null) {
      return found;
    }
  }
  const startFromUrl = Number(slideParam || "1");
  return Math.max(
    0,
    (Number.isFinite(startFromUrl) && startFromUrl >= 1
      ? Math.floor(startFromUrl)
      : 1) - 1,
  );
}

const LANG_CLASS: Record<string, string> = {
  ts: "typescript",
  typescript: "typescript",
  js: "javascript",
  javascript: "javascript",
  bash: "bash",
  sh: "bash",
  shell: "bash",
  md: "markdown",
  markdown: "markdown",
  txt: "plaintext",
  text: "plaintext",
  plain: "plaintext",
};

const ASSET_EXT: Record<string, string> = {
  logo: "svg",
  "montage-ide": "png",
  "activity-bar": "png",
  "chat-search": "png",
  "file-link": "png",
};

/** Layout hint for capture PNGs so slides fit without overflow. */
type AssetShape = "logo" | "portrait" | "landscape";

const ASSET_SHAPE: Record<string, AssetShape> = {
  logo: "logo",
  "activity-bar": "portrait",
  "chat-search": "portrait",
  "montage-ide": "landscape",
  "file-link": "landscape",
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function assetUrl(key: string): string {
  const ext = ASSET_EXT[key] || "svg";
  return sitePath(`/presentations/assets/${encodeURIComponent(key)}.${ext}`);
}

function assetShape(key: string): AssetShape {
  return ASSET_SHAPE[key] || "landscape";
}

function isReqlanLang(lang?: string): boolean {
  const normalized = (lang || "").toLowerCase();
  return normalized === "rq" || normalized === "reqlan";
}

function languageClass(lang?: string): string {
  if (!lang) return "plaintext";
  return LANG_CLASS[lang.toLowerCase()] || lang.toLowerCase();
}

function renderCodeBlock(
  code: string,
  lang?: string,
  label?: string,
): string {
  const labelHtml = label
    ? `<span class="code-label">${escapeHtml(label)}</span>`
    : "";
  const langAttr = lang ? ` data-lang="${escapeHtml(lang)}"` : "";

  if (isReqlanLang(lang)) {
    // Same tokenizer as site RqCode — skip highlight.js for .rq.
    return `<pre class="code"${langAttr}>${labelHtml}<code class="language-rq nohighlight" data-noescape>${highlightRqHtml(code)}</code></pre>`;
  }

  const hljsLang = languageClass(lang);
  return `<pre class="code"${langAttr}>${labelHtml}<code class="language-${escapeHtml(hljsLang)}" data-trim>${escapeHtml(code)}</code></pre>`;
}

function unsplashFigure(src: string, position: UnsplashPosition): string {
  const mediaClass =
    position === "background" ? "slide-media slide-media--background" : "slide-media";
  const assetClass =
    position === "right"
      ? "slide-asset slide-asset--unsplash-right"
      : position === "background"
        ? "slide-asset slide-asset--unsplash-background"
        : "slide-asset slide-asset--unsplash";
  return `<figure class="${mediaClass}"><img class="${assetClass}" src="${escapeHtml(src)}" alt="" loading="lazy" decoding="async" /></figure>`;
}

function renderSlide(slide: Slide): string {
  const content = slide.content || {};
  const bgClass = slide.background ? `bg-${slide.background}` : "bg-brand-dark";
  const transition = slide.transition || "fade";
  const position: UnsplashPosition | undefined =
    content.unsplash && !content.asset && !content.code && !content.code_b
      ? unsplashPosition(content.unsplash_position)
      : undefined;
  const unsplashSrc =
    position && content.unsplash ? unsplashImageUrl(content.unsplash, position) : undefined;
  const mediaKey =
    !unsplashSrc && content.asset && content.asset !== "logo"
      ? content.asset
      : undefined;
  const shape = mediaKey ? assetShape(mediaKey) : undefined;
  const hasCode = Boolean(content.code || content.code_b);

  const copy: string[] = [];
  if (content.asset === "logo") {
    copy.push(
      `<img class="slide-asset logo" src="${assetUrl("logo")}" alt="reqlan" width="72" height="72" />`,
    );
  }
  if (content.kicker) {
    copy.push(`<p class="kicker">${escapeHtml(content.kicker)}</p>`);
  }
  if (content.heading) {
    copy.push(`<h2>${escapeHtml(content.heading)}</h2>`);
  }
  if (content.body) {
    copy.push(`<p class="body">${escapeHtml(content.body)}</p>`);
  }
  if (content.code) {
    copy.push(
      renderCodeBlock(content.code, content.code_lang, content.code_label),
    );
  }
  if (content.code_b) {
    copy.push(
      renderCodeBlock(content.code_b, content.code_b_lang, content.code_b_label),
    );
  }
  if (Array.isArray(content.fragments)) {
    for (const fragment of content.fragments) {
      copy.push(
        `<p class="fragment fade-in highlight-cta">${escapeHtml(fragment)}</p>`,
      );
    }
  }

  const notes = slide.notes
    ? `<aside class="notes">${escapeHtml(slide.notes)}</aside>`
    : "";

  const sectionClass = [
    bgClass,
    unsplashSrc && position === "background" ? "has-unsplash-bg" : "",
    slide.role === "opener" ? "slide-role-opener" : "",
  ]
    .filter(Boolean)
    .join(" ");

  let bodyHtml: string;
  if (unsplashSrc && position === "background") {
    bodyHtml = `${unsplashFigure(unsplashSrc, position)}<div class="slide-layout slide-layout--copy">${copy.join("\n")}</div>`;
  } else if (unsplashSrc && position === "right") {
    bodyHtml = `<div class="slide-layout slide-layout--unsplash-right"><div class="slide-copy">${copy.join("\n")}</div>${unsplashFigure(unsplashSrc, position)}</div>`;
  } else if (unsplashSrc && position) {
    bodyHtml = `<div class="slide-layout slide-layout--stack-landscape"><div class="slide-copy">${copy.join("\n")}</div>${unsplashFigure(unsplashSrc, position)}</div>`;
  } else if (mediaKey && shape) {
    const media = `<figure class="slide-media"><img class="slide-asset slide-asset--${shape}" src="${escapeHtml(assetUrl(mediaKey))}" alt="" loading="lazy" decoding="async" /></figure>`;
    const layout =
      shape === "portrait"
        ? "slide-layout slide-layout--split-portrait"
        : hasCode
          ? "slide-layout slide-layout--split-landscape"
          : "slide-layout slide-layout--stack-landscape";
    bodyHtml = `<div class="${layout}"><div class="slide-copy">${copy.join("\n")}</div>${media}</div>`;
  } else {
    bodyHtml = `<div class="slide-layout slide-layout--copy">${copy.join("\n")}</div>`;
  }

  return `<section data-transition="${escapeHtml(transition)}" class="${sectionClass}" data-slide-id="${escapeHtml(slide.id || "")}">${bodyHtml}${notes}</section>`;
}

function ensureStylesheet(href: string, datasetKey: string): void {
  if (document.querySelector(`link[data-rq-reveal="${datasetKey}"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.rqReveal = datasetKey;
  document.head.appendChild(link);
}

function loadScript(src: string): Promise<void> {
  const existing = document.querySelector(`script[data-rq-reveal-src="${src}"]`);
  if (existing instanceof HTMLScriptElement) {
    if (existing.dataset.rqRevealLoaded === "1") return Promise.resolve();
    return new Promise((resolve, reject) => {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error(`Failed to load ${src}`)),
        { once: true },
      );
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = false;
    script.dataset.rqRevealSrc = src;
    script.onload = () => {
      script.dataset.rqRevealLoaded = "1";
      resolve();
    };
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

/** Reveal's first initialize() binds that .reveal node for the life of the script. A later mount has a new node, so the script must load again. */
function dropLiveReveal(): void {
  if (!window.Reveal?.isReady?.()) return;
  document.querySelectorAll("script[data-rq-reveal-src]").forEach((node) => {
    node.remove();
  });
  delete window.Reveal;
  delete window.RevealHighlight;
}

function isFullscreenElement(node: Element | null): boolean {
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
  };
  return (
    document.fullscreenElement === node || doc.webkitFullscreenElement === node
  );
}

async function requestFullscreen(node: HTMLElement): Promise<void> {
  const el = node as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  if (node.requestFullscreen) {
    await node.requestFullscreen();
    return;
  }
  if (el.webkitRequestFullscreen) {
    await el.webkitRequestFullscreen();
  }
}

async function exitFullscreen(): Promise<void> {
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void> | void;
  };
  if (document.fullscreenElement && document.exitFullscreen) {
    await document.exitFullscreen();
    return;
  }
  if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
    await doc.webkitExitFullscreen();
  }
}

declare global {
  interface Window {
    Reveal?: RevealApi;
    RevealHighlight?: unknown;
  }
}

let revealBootId = 0;

function deckFetchInit(): RequestInit {
  if (process.env.NODE_ENV !== "development") {
    return { cache: "default" };
  }
  return {
    cache: "reload",
    headers: { "cache-control": "no-cache" },
  };
}

async function fetchDeckText(url: string): Promise<string | undefined> {
  const response = await fetch(url, deckFetchInit());
  if (response.status === 404) return undefined;
  if (!response.ok) {
    throw new Error(`Deck request failed: ${response.status}`);
  }
  return response.text();
}

async function loadDeck(deckId: string, revision: string): Promise<Deck | ReturnType<typeof assembleRevealFolder>> {
  const rev = encodeURIComponent(revision);
  const indexUrl = sitePath(
    `/presentations/decks/${encodeURIComponent(deckId)}/index.html?rev=${rev}`,
  );
  const indexHtml = await fetchDeckText(indexUrl);
  if (indexHtml !== undefined) {
    const index = parseRevealIndex(indexHtml);
    if (index.id !== deckId) {
      throw new Error(`Deck id ${index.id} does not match ${deckId}`);
    }
    const files = new Map<string, string>();
    for (const href of index.hrefs) {
      const body = await fetchDeckText(
        sitePath(
          `/presentations/decks/${encodeURIComponent(deckId)}/${href}?rev=${rev}`,
        ),
      );
      if (body === undefined) {
        throw new Error(`Missing slide ${href}`);
      }
      files.set(href, body);
    }
    return assembleRevealFolder(indexHtml, files);
  }

  const response = await fetch(
    sitePath(`/presentations/decks/${encodeURIComponent(deckId)}.json?rev=${rev}`),
    deckFetchInit(),
  );
  if (!response.ok) {
    throw new Error(`Deck not found: ${deckId}`);
  }
  return (await response.json()) as Deck;
}

export function PresentationPlayer({ revision }: { revision: string }) {
  const searchParams = useSearchParams();
  const deckId = searchParams.get("deck") || "gs-01-why-reqlan";
  const embedded = searchParams.get("embed") === "1";
  const [urlSlide, setUrlSlide] = useQueryState("slide", slideParser);
  const [urlSlideId, setUrlSlideId] = useQueryState("id", slideIdParser);
  const [urlFragment, setUrlFragment] = useQueryState("f", fragmentParser);
  const rootRef = useRef<HTMLDivElement>(null);
  const slidesRef = useRef<HTMLDivElement>(null);
  const revealRef = useRef<RevealApi | null>(null);
  const applyingFromUrl = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [deckTitle, setDeckTitle] = useState<string>("");
  const [index, setIndex] = useState(0);
  const [total, setTotal] = useState(0);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);

  const goToSlide = useCallback((index0: number, fragment: SlideFragment = null) => {
    const api = revealRef.current ?? window.Reveal;
    if (!api?.slide) return;
    const totalSlides = api.getTotalSlides?.() ?? 0;
    const clamped =
      totalSlides > 0
        ? Math.max(0, Math.min(index0, totalSlides - 1))
        : Math.max(0, index0);
    const indices = api.getIndices?.();
    const currentH = indices?.h;
    const currentF = normalizeSlideFragment(indices?.f);
    const targetF = normalizeSlideFragment(fragment);
    if (currentH === clamped && currentF === targetF) return;
    if (targetF !== null) {
      api.slide(clamped, 0, targetF);
    } else {
      api.slide(clamped);
    }
  }, []);

  const syncPosition = useCallback(() => {
    const api = revealRef.current ?? window.Reveal;
    if (!api?.getIndices) return;
    const { h } = api.getIndices();
    const fragment = revealFragmentIndex(api);
    const slideId = revealSlideId(api);
    setIndex(h);
    const slideTotal = api.getTotalSlides?.() ?? 0;
    setTotal(slideTotal);
    const routes = api.availableRoutes?.() ?? {};
    const fragments = api.availableFragments?.() ?? {};
    const prev =
      Boolean(routes.left || routes.up || fragments.prev) ||
      (typeof api.isFirstSlide === "function" ? !api.isFirstSlide() : h > 0);
    const next =
      Boolean(routes.right || routes.down || fragments.next) ||
      (typeof api.isLastSlide === "function" ? !api.isLastSlide() : true);
    setCanPrev(prev);
    setCanNext(next);

    if (embedded && window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          source: MSG_SOURCE,
          type: "state",
          index: h,
          id: slideId,
          fragment,
          total: slideTotal,
          canPrev: prev,
          canNext: next,
        },
        window.location.origin,
      );
    } else if (!embedded) {
      applyingFromUrl.current = true;
      void setUrlSlide(h + 1);
      void setUrlSlideId(slideId);
      void setUrlFragment(fragment);
    }
  }, [embedded, setUrlFragment, setUrlSlide, setUrlSlideId]);

  const deckApi = useCallback((): RevealApi | null => {
    return revealRef.current ?? window.Reveal ?? null;
  }, []);

  const goPrev = useCallback(() => {
    const api = deckApi();
    if (!api) return;
    if (typeof api.prev === "function") {
      api.prev();
    } else if (typeof api.navigatePrev === "function") {
      api.navigatePrev();
    } else if (typeof api.left === "function") {
      api.left();
    }
    // Some builds emit slidechanged asynchronously; sync eagerly too.
    syncPosition();
  }, [deckApi, syncPosition]);

  const goNext = useCallback(() => {
    const api = deckApi();
    if (!api) return;
    if (typeof api.next === "function") {
      api.next();
    } else if (typeof api.navigateNext === "function") {
      api.navigateNext();
    } else if (typeof api.right === "function") {
      api.right();
    }
    syncPosition();
  }, [deckApi, syncPosition]);

  useEffect(() => {
    if (!embedded) return;

    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || data.source !== MSG_SOURCE) return;
      if (data.type === "nav") {
        if (data.dir === "prev") goPrev();
        if (data.dir === "next") goNext();
        return;
      }
      if (data.type === "goto") {
        const byId = normalizeSlideId(data.id);
        const fromId =
          byId && slidesRef.current
            ? indexOfSlideId(slidesRef.current, byId)
            : null;
        const index0 =
          fromId !== null
            ? fromId
            : Number(data.index);
        if (Number.isFinite(index0)) {
          goToSlide(index0, normalizeSlideFragment(data.fragment));
        }
      }
    }

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [embedded, goPrev, goNext, goToSlide]);

  // Standalone player: honor URL slide / id / fragment changes (back/forward).
  useEffect(() => {
    if (embedded) return;
    if (applyingFromUrl.current) {
      applyingFromUrl.current = false;
      return;
    }
    const root = slidesRef.current;
    const byId = normalizeSlideId(urlSlideId);
    const fromId = root && byId ? indexOfSlideId(root, byId) : null;
    const index0 =
      fromId !== null ? fromId : Math.max(0, urlSlide - 1);
    goToSlide(index0, normalizeSlideFragment(urlFragment));
  }, [embedded, urlSlide, urlSlideId, urlFragment, goToSlide]);

  useEffect(() => {
    const onFsChange = () => {
      setFullscreen(isFullscreenElement(rootRef.current));
      window.setTimeout(() => deckApi()?.layout?.(), 50);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);
    };
  }, [deckApi]);

  useEffect(() => {
    let cancelled = false;
    let onSlideChanged: (() => void) | null = null;

    async function boot() {
      const bootId = ++revealBootId;
      const stale = () => cancelled || bootId !== revealBootId;
      setError(null);
      setIndex(0);
      setTotal(0);
      setCanPrev(false);
      setCanNext(true);
      try {
        ensureStylesheet(
          sitePath("/presentations/vendor/reveal.js/reset.css"),
          "reset",
        );
        ensureStylesheet(
          sitePath("/presentations/vendor/reveal.js/reveal.css"),
          "reveal",
        );

        dropLiveReveal();
        await loadScript(sitePath("/presentations/vendor/reveal.js/reveal.js"));
        await loadScript(
          sitePath(
            "/presentations/vendor/reveal.js/plugin/highlight/highlight.js",
          ),
        );
        if (stale()) return;
        const RevealCtor = window.Reveal;
        const RevealHighlight = window.RevealHighlight;
        if (!RevealCtor) {
          throw new Error("Reveal.js failed to initialize");
        }
        if (!RevealHighlight) {
          throw new Error("Reveal Highlight plugin failed to load");
        }

        const deck = await loadDeck(deckId, revision);
        if (stale() || !slidesRef.current || !rootRef.current) return;

        const revealRoot = rootRef.current.querySelector(".reveal");
        if (!(revealRoot instanceof HTMLElement)) {
          throw new Error("Missing .reveal root");
        }

        setDeckTitle(deck.title || deckId);
        document.title = `reqlan · ${deck.title || deckId}`;
        const kind = deckKind(deck);
        if (kind === "reveal") {
          slidesRef.current.innerHTML = highlightRqCodeBlocksInHtml(
            vanillaRevealHtml(deck),
          );
        } else {
          const structured = deck as Deck;
          slidesRef.current.innerHTML = (structured.slides || []).map(renderSlide).join("\n");
        }

        await RevealCtor.initialize({
          embedded: true,
          // Parent tutorial URL (or standalone ?slide=&f=) owns position — not Reveal hash.
          hash: false,
          fragmentInURL: false,
          slideNumber: false,
          controls: !embedded,
          controlsTutorial: false,
          controlsLayout: "edges",
          controlsBackArrows: "visible",
          progress: true,
          keyboard: true,
          keyboardCondition: "focused",
          touch: true,
          navigationMode: "linear",
          transition: deck.transition || "fade",
          backgroundTransition: "fade",
          width: 720,
          height: 480,
          margin: 0.04,
          minScale: 0.4,
          maxScale: 2.5,
          center: false,
          plugins: [RevealHighlight],
        });

        if (stale()) {
          window.Reveal?.destroy?.();
          return;
        }

        const api = window.Reveal;
        if (!api?.next && !api?.navigateNext) {
          throw new Error("Reveal.js navigation API unavailable");
        }
        revealRef.current = api;
        onSlideChanged = () => syncPosition();
        api.on?.("slidechanged", onSlideChanged);
        api.on?.("ready", onSlideChanged);
        api.on?.("fragmentshown", onSlideChanged);
        api.on?.("fragmenthidden", onSlideChanged);

        const bootParams = new URLSearchParams(window.location.search);
        const startIndex = startIndexFromUrl(
          slidesRef.current,
          bootParams.get("slide"),
          bootParams.get("id"),
        );
        const startFragment = normalizeSlideFragment(bootParams.get("f"));
        if (typeof api.slide === "function") {
          if (startFragment !== null) {
            api.slide(startIndex, 0, startFragment);
          } else if (startIndex > 0) {
            api.slide(startIndex);
          }
        }
        syncPosition();

        // Focus so keyboard + chrome buttons share one deck instance.
        revealRoot.tabIndex = 0;
        revealRoot.focus({ preventScroll: true });
      } catch (err) {
        if (!stale()) {
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    }

    void boot();

    return () => {
      cancelled = true;
      const api = revealRef.current ?? window.Reveal;
      if (api && onSlideChanged) {
        api.off?.("slidechanged", onSlideChanged);
        api.off?.("ready", onSlideChanged);
        api.off?.("fragmentshown", onSlideChanged);
        api.off?.("fragmenthidden", onSlideChanged);
      }
      api?.destroy?.();
      revealRef.current = null;
    };
  }, [deckId, syncPosition, embedded, revision]);

  const toggleFullscreen = async () => {
    const root = rootRef.current;
    if (!root) return;
    try {
      if (isFullscreenElement(root)) {
        await exitFullscreen();
      } else {
        await requestFullscreen(root);
      }
    } catch {
      // Browser denied fullscreen — ignore.
    }
  };

  if (error) {
    return (
      <div className="presentation-player-error" role="alert">
        {error}
      </div>
    );
  }

  const counter = total > 0 ? `${index + 1} / ${total}` : "—";

  return (
    <div className="presentation-player" ref={rootRef}>
      <div className="reveal">
        <div className="slides" ref={slidesRef} />
      </div>

      <nav className="presentation-chrome" aria-label="Deck chrome">
        <p className="presentation-chrome-title">{deckTitle}</p>
        <div className="presentation-chrome-actions">
          {!embedded && (
            <>
              <button
                type="button"
                className="presentation-chrome-btn"
                onClick={goPrev}
                disabled={!canPrev}
                aria-label="Previous slide"
              >
                {"<"}
              </button>
              <span className="presentation-chrome-counter" aria-live="polite">
                {counter}
              </span>
              <button
                type="button"
                className="presentation-chrome-btn"
                onClick={goNext}
                disabled={!canNext}
                aria-label="Next slide"
              >
                {">"}
              </button>
            </>
          )}
          {embedded && (
            <span className="presentation-chrome-counter" aria-live="polite">
              {counter}
            </span>
          )}
          <button
            type="button"
            className="presentation-chrome-btn presentation-chrome-btn-accent"
            onClick={() => void toggleFullscreen()}
            aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            aria-pressed={fullscreen}
          >
            {fullscreen ? "Exit full" : "Fullscreen"}
          </button>
        </div>
      </nav>
    </div>
  );
}
