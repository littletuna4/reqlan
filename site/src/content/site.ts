// rq:["../../../reqlan rq/site/site.rq".copy]
export type {
  CodeLanguage,
  FaqItem,
  FaqPageLink,
  FaqSupportLink,
  FeaturedItem,
  LinkItem,
  MotivationFeature,
  MotivationSlide,
  NavGraphEdge,
  NavGraphNode,
  NavGraphNodeKind,
  NavItem,
  PackageItem,
  RoadmapItem,
  SyntaxExample,
  SyntaxSnippet,
} from "@/content/types";

import { contact } from "@/content/contact";
import { example } from "@/content/example";
import { faq } from "@/content/faq";
import { featured } from "@/content/featured";
import { founderNote } from "@/content/founder-note";
import { cta, hero } from "@/content/hero";
import { brand, footer, meta, pages } from "@/content/meta";
import { motivation } from "@/content/motivation";
import { nav, navGraph } from "@/content/nav";
import { positioning } from "@/content/positioning";
import { quizStickerTab } from "@/content/quiz-sticker";
import { roadmap } from "@/content/roadmap";
import { stickyCta } from "@/content/sticky-cta";
import { support } from "@/content/support";
import { syntax } from "@/content/syntax";

export const siteContent = {
  meta,
  pages,
  brand,
  nav,
  navGraph,
  hero,
  cta,
  positioning,
  featured,
  motivation,
  syntax,
  example,
  roadmap,
  founderNote,
  contact,
  faq,
  support,
  stickyCta,
  quizStickerTab,
  footer,
} as const;

export type SiteContent = typeof siteContent;
