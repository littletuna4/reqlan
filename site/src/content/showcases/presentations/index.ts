// rq:["../../../../../reqlan rq/site/site.rq".showcase_presentations]
// rq:["../../../../../reqlan rq/site/site.rq".presentation_player_route]
// rq:["../../../../../reqlan rq/site/site.rq".sync_presentations]
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { presentationsRevision } from "@/content/presentations-revision";
import { parseRevealIndex } from "@/lib/vanilla-reveal";

export type ShowcasePresentation = {
  id: string;
  title: string;
  summary: string;
};

const INTRO_DECK_INDEX = "intro-reqlan/index.html";
const INTRO_DECK_ID = "intro-reqlan";

function readIntroDeck(revision: string): { id: string; title: string } {
  if (revision.length < 1) {
    throw new Error("Presentations revision is empty");
  }
  const path = join(process.cwd(), "..", "presentations", "decks", INTRO_DECK_INDEX);
  return parseRevealIndex(readFileSync(path, "utf8"));
}

const introDeck = readIntroDeck(presentationsRevision);
if (introDeck.id !== INTRO_DECK_ID) {
  throw new Error(`${INTRO_DECK_INDEX} id must be ${INTRO_DECK_ID}`);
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
