// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".vanilla_reveal_deck]

const SECTION = /^<section\b([^>]*)>([\s\S]*)<\/section>$/;
const SLIDE_HREF = /^[a-z0-9][a-z0-9-]*\.html$/;
const TRANSITIONS = ["fade", "slide", "none"] as const;

export type RevealTransition = (typeof TRANSITIONS)[number];

export type RevealIndex = {
  id: string;
  title: string;
  transition: RevealTransition;
  hrefs: string[];
};

export type DeckKind = "reveal" | "structured";

/** reveal inserts authored sections. structured builds sections from content fields. Any other format is an error. */
export function deckKind(deck: unknown): DeckKind {
  if (typeof deck !== "object" || deck === null) {
    throw new Error("Deck is not an object");
  }
  const format = "format" in deck ? deck.format : undefined;
  if (format === undefined) return "structured";
  if (format === "reveal") return "reveal";
  throw new Error(`Unknown deck format: ${String(format)}`);
}

/** Join authored Reveal sections. A slide that is not one matching section is an error. */
export function vanillaRevealHtml(deck: unknown): string {
  if (deckKind(deck) !== "reveal") {
    throw new Error("Not a reveal deck");
  }
  if (typeof deck !== "object" || deck === null) {
    throw new Error("Deck is not an object");
  }
  const slides = "slides" in deck ? deck.slides : undefined;
  if (!Array.isArray(slides) || slides.length < 1) {
    throw new Error("Reveal deck has no slides");
  }
  return slides.map((slide) => oneSection(slide)).join("\n");
}

/** Read deck id, title, transition, and same-folder slide links from a reveal index page. */
export function parseRevealIndex(html: string): RevealIndex {
  const htmlTag = /<html\b([^>]*)>/.exec(html);
  if (!htmlTag) {
    throw new Error("Reveal index is missing an html element");
  }
  const attrs = htmlTag[1] ?? "";
  const id = attr(attrs, "data-deck-id");
  const transition = attr(attrs, "data-transition");
  const title = /<title>([^<]+)<\/title>/.exec(html)?.[1]?.trim();
  if (!id) {
    throw new Error("Reveal index is missing data-deck-id");
  }
  if (!title) {
    throw new Error("Reveal index is missing a title");
  }
  if (!isTransition(transition)) {
    throw new Error("Reveal index transition is missing or unknown");
  }
  const hrefs: string[] = [];
  for (const tag of html.match(/<link\b[^>]*>/g) ?? []) {
    if (attr(tag, "rel") !== "slide") continue;
    const href = attr(tag, "href");
    if (!href || !SLIDE_HREF.test(href)) {
      throw new Error("Reveal slide link is not a same-folder html file");
    }
    hrefs.push(href);
  }
  if (hrefs.length < 1) {
    throw new Error("Reveal index has no slides");
  }
  return { id, title, transition, hrefs };
}

/** Build a reveal deck from an index page and the slide files it names. */
export function assembleRevealFolder(
  indexHtml: string,
  files: ReadonlyMap<string, string>,
): {
  format: "reveal";
  id: string;
  title: string;
  transition: RevealTransition;
  slides: { id: string; html: string }[];
} {
  const index = parseRevealIndex(indexHtml);
  const slides = index.hrefs.map((href) => {
    const html = files.get(href);
    if (html === undefined) {
      throw new Error(`Missing slide file ${href}`);
    }
    const trimmed = html.trim();
    const id = /^<section\b[^>]*\bdata-slide-id="([^"]+)"/.exec(trimmed)?.[1];
    if (!id) {
      throw new Error(`Slide file ${href} is not one Reveal section`);
    }
    return { id, html: trimmed };
  });
  const deck = {
    format: "reveal" as const,
    id: index.id,
    title: index.title,
    transition: index.transition,
    slides,
  };
  vanillaRevealHtml(deck);
  return deck;
}

function attr(source: string, name: string): string | undefined {
  return new RegExp(`\\b${name}="([^"]*)"`).exec(source)?.[1];
}

function isTransition(value: string | undefined): value is RevealTransition {
  return value === "fade" || value === "slide" || value === "none";
}

function oneSection(slide: unknown): string {
  if (typeof slide !== "object" || slide === null) {
    throw new Error("Reveal slide is not an object");
  }
  const id = "id" in slide ? slide.id : undefined;
  const html = "html" in slide ? slide.html : undefined;
  if (typeof id !== "string" || id.length < 1) {
    throw new Error("Reveal slide is missing an id");
  }
  if (typeof html !== "string") {
    throw new Error(`Slide ${id} is missing html`);
  }
  const trimmed = html.trim();
  const match = SECTION.exec(trimmed);
  if (!match) {
    throw new Error(`Slide ${id} is not one Reveal section`);
  }
  const attrs = match[1] ?? "";
  const inner = match[2] ?? "";
  if (/<section\b/i.test(inner)) {
    throw new Error(`Slide ${id} contains a nested section`);
  }
  const idMatch = /\bdata-slide-id="([^"]*)"/.exec(attrs);
  if (!idMatch || idMatch[1] !== id) {
    throw new Error(`Slide ${id} section id does not match`);
  }
  return trimmed;
}
