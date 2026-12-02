// rq:["../../../../reqlan rq/site/site.rq".intro_reqlan_showcase]
// rq:["../../../../reqlan rq/core_analysis/check.rq".check]
// rq:["../../../../reqlan rq/development/core.rq".code_comment_references]
import type { Showcase } from "./types";

export const introReqlanShowcase = {
  id: "intro-reqlan",
  title: "reqlan: quality code at agentic velocity",
  summary:
    "The intro talk — 13 slides, 20 minutes: named ideas, rq: comments, and a checker that fails the build when a link breaks.",
  tags: ["talk", "presentation"],
  mechanism: "Talk deck · 13 slides",
  domain: "Presentation",
  tier: "flagship",
  blocks: [
    {
      kind: "callout",
      text: "Name it, link it, prove it — and the checker fails the build when a link breaks.",
    },
    {
      language: "rq",
      label: "the worked example — auth.rq",
      code: `session_refresh {
    refresh tokens rotate on use
    implemented in ["./src/auth/session.ts".rotateRefresh]
    proven by ["./src/auth/session.test.ts:rejects reused refresh token"]
}`,
    },
    {
      kind: "exchange",
      label: "reqlan check — after the rename",
      query: "reqlan check",
      response: `## Issues (2)

auth.rq
- src/auth/session.ts:1 session_refresh [comment_link]
- src/auth/session.test.ts:1 session_refresh [comment_link]

exit 1`,
    },
    {
      kind: "exchange",
      label: "after — fix the two rq: comments",
      query: "reqlan check",
      response: `No issues.

exit 0`,
    },
    {
      kind: "presentation",
      label: "Watch the talk",
      deck: "intro-reqlan",
      caption: "13 slides, 20 minutes — the full intro, played in the browser.",
    },
  ],
} satisfies Showcase;
