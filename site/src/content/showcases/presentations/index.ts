// rq:["../../../../../reqlan rq/site/site.rq".showcase_presentations]
// rq:["../../../../../reqlan rq/site/site.rq".presentation_player_route]
// rq:["../../../../../reqlan rq/site/site.rq".sync_presentations]
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { presentationsRevision } from "@/content/presentations-revision";
import { parseJsonc } from "@/lib/parse-jsonc";

export type ShowcasePresentation = {
  id: string;
  title: string;
  summary: string;
};

const INTRO_DECK_FILE = "intro-reqlan.jsonc";
const INTRO_DECK_ID = "intro-reqlan";

function isDeckMeta(value: unknown): value is { id: string; title: string } {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if (!("id" in value) || !("title" in value)) {
    return false;
  }
  return typeof value.id === "string" && typeof value.title === "string";
}

function readDeck(fileName: string): { id: string; title: string } {
  const path = join(
    process.cwd(),
    "..",
    "presentations",
    "decks",
    fileName,
  );
  const parsed: unknown = parseJsonc(readFileSync(path, "utf8"));
  if (!isDeckMeta(parsed)) {
    throw new Error(`${fileName} must contain string id and title`);
  }
  return parsed;
}

function readIntroDeck(revision: string): { id: string; title: string } {
  if (revision.length < 1) {
    throw new Error("Presentations revision is empty");
  }
  return readDeck(INTRO_DECK_FILE);
}

const introDeck = readIntroDeck(presentationsRevision);
if (introDeck.id !== INTRO_DECK_ID) {
  throw new Error(`${INTRO_DECK_FILE} id must be ${INTRO_DECK_ID}`);
}

export const showcasePresentations: ShowcasePresentation[] = [
  {
    id: introDeck.id,
    title: introDeck.title,
    summary: "An intro talk. Name an idea. Link the code. Prove it.",
  },
];

export function presentationPlayerPath(deckId: string): string {
  return `/presentations/player/?deck=${encodeURIComponent(deckId)}`;
}
