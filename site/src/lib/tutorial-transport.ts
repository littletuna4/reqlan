// rq:["../../../reqlan rq/site/site.rq".tutorial_player_transport]
// rq:["../../../reqlan rq/site/site.rq".player_slide_url]
import { sitePath } from "./paths";

export type TransportDir = "prev" | "next";

export type TransportNeighbor = {
  slug: string;
  title: string;
  slideCount: number;
};

export type TransportStep =
  | { kind: "slide"; dir: TransportDir }
  | {
      kind: "lesson";
      dir: TransportDir;
      slug: string;
      title: string;
      slide: number;
    }
  | { kind: "none"; dir: TransportDir };

/** 0-based Reveal fragment index, or null when none are shown. */
export type SlideFragment = number | null;

/** Authored slide id (`data-slide-id`), or null when absent / invalid. */
export type SlideId = string | null;

const SLIDE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

export function normalizeSlideFragment(value: unknown): SlideFragment {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) {
    return null;
  }
  return Math.floor(n);
}

export function normalizeSlideId(value: unknown): SlideId {
  if (typeof value !== "string") {
    return null;
  }
  const id = value.trim();
  if (!SLIDE_ID.test(id)) {
    return null;
  }
  return id;
}

type SlideIdNode = {
  getAttribute(name: string): string | null;
};

type SlideIdRoot = {
  querySelectorAll(selectors: string): ArrayLike<SlideIdNode>;
};

/** 0-based index of a section with matching data-slide-id, or null. */
export function indexOfSlideId(
  root: SlideIdRoot,
  slideId: string,
): number | null {
  const id = normalizeSlideId(slideId);
  if (!id) {
    return null;
  }
  const sections = root.querySelectorAll(":scope > section");
  for (let i = 0; i < sections.length; i += 1) {
    if (sections[i]?.getAttribute("data-slide-id") === id) {
      return i;
    }
  }
  return null;
}

export function resolveTransportStep(
  dir: TransportDir,
  canMoveSlide: boolean,
  neighbor: TransportNeighbor | null,
): TransportStep {
  if (canMoveSlide) {
    return { kind: "slide", dir };
  }
  if (!neighbor) {
    return { kind: "none", dir };
  }
  return {
    kind: "lesson",
    dir,
    slug: neighbor.slug,
    title: neighbor.title,
    slide: dir === "prev" ? Math.max(1, neighbor.slideCount) : 1,
  };
}

export function transportControlCopy(
  step: TransportStep,
  slideLabel: string,
): { aria: string; tooltip: string; disabled: boolean } {
  if (step.kind === "slide") {
    const which = step.dir === "prev" ? "Previous" : "Next";
    const key = step.dir === "prev" ? "←" : "→";
    return {
      aria: `${which} slide (${slideLabel})`,
      tooltip: `${which} slide · ${slideLabel} (${key})`,
      disabled: false,
    };
  }
  if (step.kind === "lesson") {
    const which = step.dir === "prev" ? "Previous" : "Next";
    const key = step.dir === "prev" ? "←" : "→";
    return {
      aria: `${which} lesson: ${step.title}`,
      tooltip: `${which} lesson · ${step.title} (${key})`,
      disabled: false,
    };
  }
  return {
    aria: step.dir === "prev" ? "Previous slide" : "Next slide",
    tooltip: step.dir === "prev" ? "Start of deck" : "End of deck",
    disabled: true,
  };
}

export function tutorialLessonHref(
  slug: string,
  slide = 1,
  fragment: SlideFragment = null,
  slideId: SlideId = null,
): string {
  const path = sitePath(`/tutorials/${slug}/`);
  const params = new URLSearchParams();
  if (slide > 1) {
    params.set("slide", String(slide));
  }
  const id = normalizeSlideId(slideId);
  if (id) {
    params.set("id", id);
  }
  const f = normalizeSlideFragment(fragment);
  if (f !== null) {
    params.set("f", String(f));
  }
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export function tutorialPlayerSrc(
  deckId: string,
  slide = 1,
  fragment: SlideFragment = null,
  slideId: SlideId = null,
): string {
  const params = new URLSearchParams({
    deck: deckId,
    embed: "1",
    slide: String(Math.max(1, slide)),
  });
  const id = normalizeSlideId(slideId);
  if (id) {
    params.set("id", id);
  }
  const f = normalizeSlideFragment(fragment);
  if (f !== null) {
    params.set("f", String(f));
  }
  return sitePath(`/presentations/player/?${params.toString()}`);
}
