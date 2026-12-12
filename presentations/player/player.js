// rq:["../../reqlan rq/marketing_and_media/tutorials.rq".slide_visual_system]
// rq:["../../reqlan rq/marketing_and_media/tutorials.rq".slide_rq_highlight]
// rq:["../../reqlan rq/marketing_and_media/tutorials.rq".slide_opener]
// rq:["../../reqlan rq/marketing_and_media/tutorials.rq".slide_unsplash]
// rq:["../../reqlan rq/marketing_and_media/tutorials.rq".vanilla_reveal_deck]
// rq:["../../reqlan rq/site/site.rq".player_slide_url]
import Reveal from "../vendor/reveal.js/reveal.esm.js";
import RevealHighlight from "../vendor/reveal.js/plugin/highlight/highlight.esm.js";
import {
  highlightRqCodeBlocksInHtml,
  highlightRqHtml,
} from "./rq-highlight.js";
import {
  assembleRevealFolder,
  deckKind,
  parseRevealIndex,
  vanillaRevealHtml,
} from "./vanilla-reveal.js";

const ASSET_EXT = {
  logo: "svg",
  "montage-ide": "png",
  "activity-bar": "png",
  "chat-search": "png",
  "file-link": "png",
};

const ASSET_SHAPE = {
  logo: "logo",
  "activity-bar": "portrait",
  "chat-search": "portrait",
  "montage-ide": "landscape",
  "file-link": "landscape",
};

const LANG_CLASS = {
  ts: "typescript",
  typescript: "typescript",
  js: "javascript",
  javascript: "javascript",
  md: "markdown",
  markdown: "markdown",
  txt: "plaintext",
  text: "plaintext",
  plain: "plaintext",
  bash: "bash",
  sh: "bash",
};

function deckIdFromQuery() {
  const params = new URLSearchParams(window.location.search);
  return params.get("deck") || "gs-01-why-reqlan";
}

/** Strip line/block comments outside strings, plus trailing commas. */
function stripJsonc(text) {
  let result = "";
  let i = 0;
  let inString = false;
  let quote = "";
  let escaped = false;

  while (i < text.length) {
    const c = text[i];

    if (inString) {
      result += c;
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === quote) inString = false;
      i += 1;
      continue;
    }

    if (c === '"' || c === "'") {
      inString = true;
      quote = c;
      result += c;
      i += 1;
      continue;
    }

    if (c === "/" && text[i + 1] === "/") {
      i += 2;
      while (i < text.length && text[i] !== "\n") i += 1;
      continue;
    }

    if (c === "/" && text[i + 1] === "*") {
      i += 2;
      while (i + 1 < text.length && !(text[i] === "*" && text[i + 1] === "/")) {
        i += 1;
      }
      i += 2;
      continue;
    }

    result += c;
    i += 1;
  }

  return result.replace(/,(\s*[}\]])/g, "$1");
}

function parseJsonc(text) {
  return JSON.parse(stripJsonc(text));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function assetUrl(key) {
  const ext = ASSET_EXT[key] || "svg";
  return `../assets/${encodeURIComponent(key)}.${ext}`;
}

function assetShape(key) {
  return ASSET_SHAPE[key] || "landscape";
}

// Keep the frames and URL params in step with site/src/lib/unsplash-slide.ts.
const UNSPLASH_ID = /^photo-\d+-[A-Za-z0-9_-]+$/;

const UNSPLASH_FRAME = {
  below: { w: "1400", h: "788" },
  right: { w: "1000", h: "1250" },
  background: { w: "1600", h: "900" },
};

function unsplashPosition(value) {
  if (value === undefined) return "below";
  if (value === "below" || value === "right" || value === "background") return value;
  return undefined;
}

function unsplashUrl(id, position) {
  if (typeof id !== "string" || !UNSPLASH_ID.test(id)) return undefined;
  const frame = UNSPLASH_FRAME[position];
  if (!frame) return undefined;
  const params = new URLSearchParams({
    auto: "format",
    fit: "crop",
    w: frame.w,
    h: frame.h,
    q: "70",
    utm_source: "reqlan",
    utm_medium: "referral",
  });
  return `https://images.unsplash.com/${id}?${params.toString()}`;
}

function unsplashFigure(src, position) {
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

function isReqlanLang(lang) {
  const normalized = String(lang || "").toLowerCase();
  return normalized === "rq" || normalized === "reqlan";
}

function languageClass(lang) {
  if (!lang) return "plaintext";
  return LANG_CLASS[lang.toLowerCase()] || lang.toLowerCase();
}

function renderCodeBlock(code, lang, label) {
  const labelHtml = label
    ? `<span class="code-label">${escapeHtml(label)}</span>`
    : "";
  const langAttr = lang ? ` data-lang="${escapeHtml(lang)}"` : "";
  if (isReqlanLang(lang)) {
    return `<pre class="code"${langAttr}>${labelHtml}<code class="language-rq nohighlight" data-noescape>${highlightRqHtml(code)}</code></pre>`;
  }
  const hljsLang = languageClass(lang);
  return `<pre class="code"${langAttr}>${labelHtml}<code class="language-${escapeHtml(hljsLang)}" data-trim>${escapeHtml(code)}</code></pre>`;
}

function renderSlide(slide) {
  const content = slide.content || {};
  const bgClass = slide.background ? `bg-${slide.background}` : "bg-brand-dark";
  const transition = slide.transition || "fade";
  const position =
    content.unsplash && !content.asset && !content.code && !content.code_b
      ? unsplashPosition(content.unsplash_position)
      : undefined;
  const unsplashSrc =
    position && content.unsplash ? unsplashUrl(content.unsplash, position) : undefined;
  const mediaKey =
    !unsplashSrc && content.asset && content.asset !== "logo"
      ? content.asset
      : undefined;
  const shape = mediaKey ? assetShape(mediaKey) : undefined;
  const hasCode = Boolean(content.code || content.code_b);

  const copy = [];
  if (content.asset === "logo") {
    copy.push(
      `<img class="slide-asset logo" src="${assetUrl("logo")}" alt="reqlan" width="96" height="96" />`,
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

  let bodyHtml;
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

async function loadDeck(deckId) {
  const indexResponse = await fetch(
    `../decks/${encodeURIComponent(deckId)}/index.html`,
  );
  if (indexResponse.ok) {
    const indexHtml = await indexResponse.text();
    const index = parseRevealIndex(indexHtml);
    if (index.id !== deckId) {
      throw new Error(`Deck id ${index.id} does not match ${deckId}`);
    }
    const files = new Map();
    for (const href of index.hrefs) {
      const slideResponse = await fetch(
        `../decks/${encodeURIComponent(deckId)}/${href}`,
      );
      if (!slideResponse.ok) {
        throw new Error(`Missing slide ${href}`);
      }
      files.set(href, await slideResponse.text());
    }
    return assembleRevealFolder(indexHtml, files);
  }

  const response = await fetch(`../decks/${encodeURIComponent(deckId)}.jsonc`);
  if (!response.ok) {
    throw new Error(`Deck not found: ${deckId}`);
  }
  return parseJsonc(await response.text());
}

function showError(message) {
  const el = document.getElementById("deck-error");
  el.style.display = "block";
  el.textContent = message;
  document.querySelector(".reveal")?.setAttribute("hidden", "true");
}

async function main() {
  const deckId = deckIdFromQuery();
  document.title = `reqlan · ${deckId}`;

  let deck;
  try {
    deck = await loadDeck(deckId);
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
    return;
  }

  document.title = `reqlan · ${deck.title || deckId}`;
  const slidesRoot = document.getElementById("slides");
  let kind;
  try {
    kind = deckKind(deck);
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
    return;
  }
  if (kind === "reveal") {
    try {
      slidesRoot.innerHTML = highlightRqCodeBlocksInHtml(vanillaRevealHtml(deck));
    } catch (error) {
      showError(error instanceof Error ? error.message : String(error));
      return;
    }
  } else {
    slidesRoot.innerHTML = (deck.slides || []).map(renderSlide).join("\n");
  }

  await Reveal.initialize({
    hash: true,
    fragmentInURL: true,
    slideNumber: false,
    controls: true,
    progress: true,
    transition: deck.transition || "fade",
    backgroundTransition: "fade",
    width: 960,
    height: 540,
    margin: 0.08,
    plugins: [RevealHighlight],
  });
}

main();
