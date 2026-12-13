# intro reqlan: design and motion spec

Companion to `intro-reqlan-plan.md` (same slide numbers, S1-S19). This spec covers layout, content, media, components, motion, and how the five assertions weave through the deck.

I haven't seen `deck.schema.json`. Fields I know exist are marked **[today]** (`heading`, `body`, `code`, `code_lang`, `code_label`, `asset`, `fragments`, `background`, `transition`). Anything else is **[proposed]** and needs player or schema work. A zero-schema fallback is at the end.

---

## 1. Global system

**Canvas.** 16:9, designed at 1920x1080. 12-column grid, 96px outer margin, 32px gutter. Keep everything inside a 1728x888 safe area.

**Type scale (minimums for a projected room).**

| Role             | Size    | Notes                                           |
| ---------------- | ------- | ----------------------------------------------- |
| Display          | 128     | S1, S19 only                                    |
| Heading          | 64      | Max two lines                                   |
| Body             | 36      | Never below 32                                  |
| Code             | 30 mono | Never below 28. Long idea names wrap at hyphens |
| Caption / labels | 24      | Chips, code labels, footers                     |

**Backgrounds [today].**

- `brand-dark`: S1, S18, S19 (bookends).
- `brand-contrast`: S12 and S16 (the two "this is real" slides: demo and what's next).
- `brand-panel`: everything else.

**Transitions [today].**

- `fade` between narrative slides.
- `none` for the code and demo run S9-S12 and for S16. Cuts feel faster when the audience is reading code.

**Persistent chrome [proposed].**

- **Ledger strip:** top-right, 5 slots of 28px pips, 12px apart. Appears from S2 and persists until S18. Hidden on S1 and S19.
- **Progress rail:** bottom edge, 4px tall, segmented by phase. Hidden on S1, S18 and S19.
- Neither may ever overlap content: reserve the top-right 280x56 px and bottom 4px on every slide.

**Motion tokens.**

| Token         | Value                                                              |
| ------------- | ------------------------------------------------------------------ |
| `fragment-in` | opacity 0→1 + translateY 12→0, 240ms, `cubic-bezier(0.2, 0, 0, 1)` |
| `stagger`     | 80ms                                                               |
| `card-in`     | opacity 0→1 + translate 40px from nearest edge, 320ms, ease-out    |
| `dock`        | scale to pip size + translate to slot, 450ms, ease-in-out          |
| `edge-draw`   | stroke-dashoffset draw, 700ms, ease-in-out                         |
| `pip-fill`    | 250ms                                                              |
| `echo`        | pip glow pulse, 400ms, once                                        |
| `slide-fade`  | 300ms                                                              |

**Motion rules.**

1. One moving thing at a time.
2. Nothing over 900ms except the S2 diverging-lines draw.
3. No motion during live demo (S8-S12) except the proof sequence after S12 goes green.
4. `prefers-reduced-motion`: replace every translate, scale and draw with a 120ms fade.

**Images and assets checklist.**

- Existing `logo` asset (light and dark variants).
- Headshot, square crop, 600px.
- QR codes: `reqlan.com`, `reqlan.com/spec`, the presentation link, LinkedIn. Generate as SVG, high-contrast on a light tile.
- Screen recording for S11 (30-40s, no audio, 1920x1080).
- Screenshots for fallbacks: failing `reqlan check` output (S12), editor with problems panel (S11), `reqlan init` tree (S8).
- Graph visualisation export from the sample project (S13).
- Rendered `reqlan.com/spec` page screenshot (S13).
- Hand-drawn SVGs: abstraction stack (S5), context-window bar (S3), pipeline (S17).
- No book cover for the reading recommendation. Text only.

---

## 2. The assertion system

### 2.1 Components [proposed]

**AssertionCard.** A real `.rq` block, rendered like the code blocks, so the audience learns the syntax by osmosis before S9. 560px wide, enters bottom-right, holds about 2.5s (or until the next click), then docks into its pip slot.

**Pip.** Three states:

- ring = `@status to-prove`
- half-filled = in progress
- filled = proven

Pips fill only through the proof sequence, never by themselves.

**Proof sequence.** (1) An edge draws from the proof element on screen (terminal output, editor clip, transcript) to the pip, 700ms. (2) The pip fills. (3) A proof card enters with `aligns with [the-assertion's-long-title]`, holds 2s, docks.

**Echo.** The pip glows once when a slide restates the claim. There is no card and no state change.

**Ledger strip.** The five slots are visible from S2 as faint outlines, so the audience sees a count before the content.

### 2.2 The five assertions (illustrative blocks)

Check syntax against real `.rq`. I only know the status values `to-prove` and `in-progress`. `proven` below is a placeholder for your real done-value.

```
agent-intent-drifts-out-of-the-repo-and-agents-are-starved-of-the-why {
    The rule an agent needs ends up in a six-month-old chat thread. The code
    lives in the repo and nothing connects the two.
    @status to-prove
}
```

| ID  | Long title (idea name)                                                       | Card text, one line                              |
| --- | ---------------------------------------------------------------------------- | ------------------------------------------------ |
| A1  | `agent-intent-drifts-out-of-the-repo-and-agents-are-starved-of-the-why`      | The rule ends up in a chat, not the repo.        |
| A2  | `specifications-belong-beside-the-code-where-a-harness-can-reach-them`       | Keep requirements where the agent already looks. |
| A3  | `trust-in-automated-decisions-comes-from-verification-not-determinism-alone` | Determinism is one piece of trust.               |
| A4  | `language-servers-stay-valuable-because-understanding-still-matters`         | The IDE isn't replaced by a chat window.         |
| A5  | `atomic-idea-level-navigation-saves-agent-context`                           | Read one idea, not a whole file.                 |

Proof ideas (each `aligns with` its assertion):

| Proof card                                                              | Proves           | Appears |
| ----------------------------------------------------------------------- | ---------------- | ------- |
| `rename-breaks-the-check-until-the-links-are-fixed`                     | A1               | S12     |
| `an-agent-reads-one-idea-from-the-repo-over-mcp`                        | A2               | S14     |
| `a-language-server-for-specifications-gives-navigation-and-quick-fixes` | A4               | S11     |
| A3: no card. Half-filled pip only.                                      | A3 (partly)      | S12     |
| A5: none, deliberately.                                                 | stays `to-prove` | S18     |

### 2.3 The weave: state of each pip by slide

Legend: `·` slot empty, `◌` asserted (ring), `◐` partial, `●` proven, `~` echo pulse, `↑` card event.

| Slide | A1  | A2  | A3  | A4  | A5  | Event                                                                                    |
| ----- | --- | --- | --- | --- | --- | ---------------------------------------------------------------------------------------- |
| S1    |     |     |     |     |     | Strip hidden                                                                             |
| S2    | ◌↑  | ·   | ·   | ·   | ·   | A1 card; five empty slots appear. Say: "five claims; I'll tell you which I can't prove." |
| S3    | ◌~  | ·   | ·   | ·   | ·   | Echo A1 on "starved of the why"                                                          |
| S4    | ◌   | ◌↑  | ·   | ◌↑  | ·   | A4 card after row 2, A2 card after row 3                                                 |
| S5    | ◌   | ◌   | ◌↑  | ◌   | ·   | A3 card                                                                                  |
| S6    | ◌   | ◌   | ◌   | ◌   | ·   | Recap: pips pulse in order. A1 card re-expands as the anatomy example                    |
| S7    | ◌   | ◌   | ◌   | ◌   | ·   | None (breathing room)                                                                    |
| S8    | ◌   | ◐   | ◌   | ◌   | ·   | Specs now sit in the repo beside `src`: A2 half-fills                                    |
| S9    | ◌   | ◐   | ◌   | ◌   | ·   | None                                                                                     |
| S10   | —   | —   | —   | —   | —   | Dropped; pin lives on S6                                                                 |
| S11   | ◌   | ◐   | ◌   | ●↑  | ·   | A4 proof sequence at the end of the clip                                                 |
| S12   | ●↑  | ◐   | ◐   | ●   | ·   | A1 proof sequence on green. A3 half-fills ("the deterministic half")                     |
| S13   | ●   | ◐   | ◐   | ●   | ·   | None                                                                                     |
| S14   | ●   | ●↑  | ◐   | ●   | ◌↑  | A2 proof sequence (MCP transcript). Then the A5 card, dashed border, "not benchmarked"   |
| S15   | ●   | ●   | ◐   | ●   | ◌   | None                                                                                     |
| S16   | ●   | ●   | ◐   | ●   | ◌~  | Echo A5 on "unbenchmarked"                                                               |
| S17   | ●   | ●   | ◐   | ●   | ◌   | None                                                                                     |
| S18   | ●   | ●   | ◐   | ●   | ◌   | Strip expands into the full ledger                                                       |
| S19   |     |     |     |     |     | Strip hidden                                                                             |

Design intent:

- **Rhythm:** claims cluster early (S2-S5), proofs cluster late (S11-S14), and S6-S8 are the quiet middle where the audience learns the language.
- **Teaching by repetition:** by S8 the audience has seen `.rq` blocks and the cart.js pin; demo trilogy then proves both directions.
- **Honest ending:** the deck finishes with four lit pips, one half, and one ring. That is the point.
- **20-minute cut:** S5 is dropped, so A3 is never asserted. Run the strip with 4 slots and renumber (A3→gone, A4→A3, A5→A4). Also S13 and S17 are cut, which touches no pip.

---

## 3. Slide-by-slide spec

Format: **Layout · Content · Media · Motion · Notes**. Copy in quotes is on-screen text.

### S1: Title (0:30) · `brand-dark` · fade

- **Layout [proposed cards].** Left, cols 1-7: logo (about 360px tall) at the top, then title, subtitle, sub-subtitle. Right, cols 8-12: large card (rows 1-7) with QR and links, smaller card (rows 8-10) with headshot above name and title. Thin footer card (72px) spans the bottom with date and context.
- **Content.** Title "reqlan" (display). Subtitle "quality code at agentic velocity" (56). Sub-subtitle "A lightweight toolset for detailed, coherent, long-lasting specifications that match the system you actually want." (32). Card: "reqlan.com" and "github.com/littletuna4/reqlan". Name "Tony Cerqui", title `[your title]`.
- **Media.** `logo`, QR to `reqlan.com`, headshot (circle, 160px).
- **Motion.** Logo fade 400ms, then title and subtitles fragment-in with stagger. Cards slide in from the right 24px, stagger 100ms. Everything done in under 1.2s.
- **Notes.** The footer is event-specific. See open question 1 in the plan.

### S2: The problem (2:00) · `brand-panel` · fade

- **Layout.** Heading cols 1-8, top. Below, a diverging-lines chart, cols 1-7. Body line cols 1-7 under the chart. A1 card lands bottom-right.
- **Content.** Heading "Code is easy now. Keeping it in your head isn't." (existing). Body "Our ability to generate code has outpaced our ability to understand it." Chart labels "code generated" (rising) and "code understood" (flat), tagged "illustrative".
- **Media.** SVG chart, two lines and a shaded gap.
- **Motion.** Heading fade. Lines draw over 900ms (the one long animation). Body fragment-in. Then five slots appear (stagger 60ms) and the A1 card enters and docks into slot 1.
- **Assertion.** A1 asserted.

### S3: Agents are savants of the how (2:00) · `brand-panel` · fade

- **Layout.** Heading top. Three-column SVG: LAYER · WHO BUILDS · MECHANICAL TOOLS. Caption under.
- **Content.** Thesis: room for mechanical tools despite AI. Layers problem→hardware. Mechanical fate: amortised (hardware, compilers), made redundant by LLMs (app code), limited penetration (spec/why band).
- **Media.** SVG three-column solution stack.
- **Motion.** Fragments bottom-up: hardware+amortised → compilers+amortised → humans/LLMs+redundant-by-LLMs → upper band write-it-down + limited penetration.
- **Notes.** See `intro_agents_why`.

### S4: What do developers do? (1:00) · `brand-panel` · fade

- **Layout.** Heading top. Three full-width rows (about 150px each): verb at left (64), tool tag at right.
- **Content.** Heading "What do software developers do?" Rows: "Search" (tag "LSP"), "Autocomplete" (tag "LSP"), "Write specifications" (tag: dashed outline, "no tool").
- **Media.** Small tag chips. No images.
- **Motion.** Rows reveal one per click (fragment-in). After row 2, the A4 card enters and docks. After row 3, the A2 card enters and docks. Hold each 2s so they don't overlap.
- **Assertion.** A4 and A2 asserted.
- **Cut for 10-minute.**

### S5: The stack of abstractions (2:00) · `brand-panel` · fade

- **Layout.** Left, cols 1-7: a seven-step ascending staircase. Right, cols 8-12: a "what verifies it" column aligned to the steps.
- **Content.** Steps, bottom to top: relays/actions, machine code, assembly, intermediate language, low-level language, high-level language, **specification**. Verifier column: "compiler / type checker" on the language steps, **"—"** (dashed) on the specification step. Caption "Each layer earned trust through verification."
- **Media.** SVG staircase.
- **Motion.** Steps rise bottom-up, 150ms stagger. The specification step arrives last, dashed, with an empty verifier. Then the A3 card enters.
- **Assertion.** A3 asserted.
- **Notes.** The framing is mine; keep only if it matches your argument. **Cut for 20 min.**

### S6: What it is (2:00) · `brand-panel` · fade

- **Layout.** Left, cols 1-8: the A1 card as a large code block with three callouts. Right, cols 9-12: four stacked chips.
- **Content.** Callouts "a name", "a short body", "@status". Chips "a language for specification", "static analysis across projects", "search", "exports". Footer line "fairly unopinionated".
- **Media.** None. The code block is the visual.
- **Motion.** The A1 card un-docks from its pip and scales to centre (450ms, a reverse dock) so the audience sees "that was a reqlan file the whole time". Callouts fade in, stagger 200ms. All pips pulse in sequence (recap).
- **Assertion.** Recap only.

### S7: Why not markdown (3:00) · `brand-panel` · fade

- **Layout.** Heading top. Feature × tool matrix (features Y, tools X). Chip under the table.
- **Content.** Columns: Markdown · Obsidian/Dendron · Kiro · TLA+/Quint · reqlan. Rows: Built for (READMEs / notetaking / vibecoding / invariant analysis / structured specs) → used as second-brain → atomicity → beside code → hard links / CI → same surface → state-machine invariants → wide adoption. Chip: "Still want markdown? `reqlan export md/json`".
- **Media.** None.
- **Motion.** Headers visible; each row one `fade-up` fragment (8 + chip). Current-row highlight; prior rows stay readable. No wash-out.
- **Notes.** Walk rows. Second-brain is Obsidian's win; reqlan ✗. MD can live beside code — say that. reqlan fails at invariants + adoption; leave those ✗ visible. Built-for frames the lane before the ticks.

### S8: Start (1:30) · `brand-panel` · none

- **Layout.** Left, cols 1-6: terminal block. Right, cols 7-12: folder tree card. IDE-extension chip under the tree.
- **Content.** Terminal: the install command (`[verify exact command]`) and `reqlan init`. Tree: paste the real `init` output.
- **Media.** Screenshot of the `init` tree (fallback).
- **Motion.** None. Presenter is live. Lines are fragments only if the presenter wants to narrate the slide instead of going live.
- **Assertion.** A2 pip half-fills (250ms) when the tree shows specs beside `src`.
- **Notes.** Slides S8-S12 are stage cards: the command and the expected result stay on screen while you alt-tab to the terminal and editor.

### S9: Write — dropped

- Removed from the live deck (`09-write.html` gone; not linked from `index.html`). Link-type teaching lives in earlier assertion cards and S10+.

### S10: Pin from code — dropped

- Removed from the live deck (`10-pin-from-code.html` gone). `rq:` pin lives on what-it-is beside `implemented in` (`cart.js` → `cart_total`).

### S11 editor — dropped

- Removed from the live deck (`11-editor.html` gone). A4 lands on what-it-is pin + IDE chips. Slot reused by the shopping-cart demo trilogy.

### S11–S12c: Demo trilogy · shopping cart (~2:00) · none

- **S11 cart** (`brand-panel`): happy path — `reqs/cart.rq` with `add_to_cart` + `checkout`; `src/cart.ts` and `src/cart-api.ts` pin `add_to_cart`; terminal `$ reqlan check` → `No issues.`
- **S12 rename** (`brand-panel`): one diff — `add_to_cart` → `add_line_item` in the `.rq` only. Caption: comments still say `add_to_cart`.
- **S12 check** (`brand-contrast`): exact terminal failure:

```
$ reqlan check
## Issues (2)

../reqs/cart.rq.add_to_cart
- src/cart-api.ts:1 [comment_link]
- src/cart.ts:1 [comment_link]
```

  Then fix both `rq:` comments → `No issues.`
- **Assertion.** A1 proven, A3 partial.

### S16: What's next (2:00) · `brand-panel` · fade

- **Layout.** Heading + lead, then `limits-stage` — three dashed icon cards over a shared code spotlight.
- **Content.** Lead: check resolves links; it does not invent them. Cards: substrate / fan-out / skills (`typed-schema-gates`, `wildcard-membership`, `skills-on-click-rope`).
- **Motion.** Card + matching code share a fragment index; current card aqua focus; code uses `current-visible` so only the focused claim is shown.
- **Notes.** Honesty beat short; pivot to forwards before under-the-hood.

### S13: Exports and the graph (2:00) · `brand-panel` · fade

- **Layout.** Graph hero, cols 1-8. Right cols 9-12: format chips and QR to `reqlan.com/spec`.
- **Content.** Chips "static HTML", "md", "json". Caption "This site is a reqlan export."
- **Media.** Graph visualisation image, plus an optional screenshot of `reqlan.com/spec` in a browser frame.
- **Motion.** Graph nodes fade in (40ms stagger), then edges draw (400ms).
- **Notes.** **Cut for 20 min.**

### S14: For agents (2:00) · `brand-panel` · fade

- **Layout.** Diagram: agent + developer on the left → MCP / CLI / LSP (problems) / exports → `.rq` same index. Below: agents-bento phases that flick.
- **Content.** Search phase: `click` and `rope` bolded in one tile beside MCP transcript. Benchmark phase: dashed `atomic-idea-level-navigation-saves-agent-context` (`@status to-prove`). No bottom proof cards.
- **Motion.** Diagram on. Search bento fades in, then benchmarking bento covers it.
- **Assertion.** A5 asserted (open); MCP click proof stays in the ledger.

### S15: Adoption & recommendations (1:00) · `brand-panel` · fade

- **Layout.** Heading, then `adoption-bento` — eight shared bento tiles (2×4) with aqua stroke icons; no code-labels.
- **Content.** `@opinionated` tips: seed → CI check → rq refs in tests → declarative repo map → ingestion skill → minimise agent graph edits → cross-reference aggressively → bug regression links.
- **Motion.** Tiles fade-in; current tile aqua focus; other visible tiles mute.
- **Notes.** Speaker tips, not product gates.

### S17: Under the hood (2:00) · `brand-panel` · fade

- **Layout.** One horizontal pipeline across the middle, branches above and below.
- **Content.** tokeniser → parser → lang (core analysis) → linker → LSP. Branches: CLI and utilities (`check`, …), MCP, editor extension. Label "Core in Rust. One index behind all of it."
- **Motion.** Boxes fade in, 200ms stagger, then a single dot travels the pipeline once (600ms).
- **Notes.** **Cut for 20 min.**

### S18: The ledger (1:00) · `brand-dark` · fade

- **Layout.** Five full-width rows. Each row: pip, long title (code font), one-line outcome, proof-slide reference.
- **Content.** A1 ● "proved: rename → check fails → fix → green (S12)". A2 ● "proved: an agent reads one idea over MCP (S14)". A3 ◐ "partly: the check is the deterministic piece". A4 ● "shown: navigation and quick fixes (S11)". A5 ◌ "still to prove: not benchmarked".
- **Motion.** Pips un-dock from the strip and expand into rows (600ms, stagger 120ms). A5's row gets a single dashed-outline pulse.
- **Notes.** Spoken: "Four I can show you. One I can't, yet."

### S19: Thank you (1:00) · `brand-dark` · fade

- **Layout.** Same as S1, mirrored in feel: logo left, display text, two cards right, thin footer card.
- **Content.** "Thank you." and "Questions?" Card 1: QR to the presentation, links, "★ star it on GitHub", "issues welcome for now". Card 2: LinkedIn handle or QR. Footer: "Reading: _Six Degrees: The Science of a Connected Age_, Duncan J. Watts" plus `[one sentence on why, or cut]`.
- **Motion.** Reuse S1's entrance exactly so the bookends match.

---

## 4. Schema mapping

**Works today.**

- All text, code blocks, backgrounds and transitions.
- Reveals via `fragments`.
- S12 and S16 as designed, minus the proof sequence.

**Needs proposing [proposed].**

```jsonc
{
  "ledger": [
    {
      "id": "A1",
      "title": "agent-intent-drifts-out-of-the-repo-and-agents-are-starved-of-the-why",
      "body": "…",
      "status": "to-prove",
    },
  ],
  "slides": [
    {
      "id": "problem",
      "content": { "heading": "…", "body": "…" },
      "cues": [{ "at": "fragment:2", "assert": "A1" }],
    },
    {
      "id": "demo",
      "cues": [{ "at": "fragment:4", "prove": "A1", "from": "#terminal" }],
    },
  ],
}
```

- `cues` with `assert`, `echo`, `prove` and `partial` verbs, plus an anchor selector for the edge origin.
- A `ledger` overlay component (strip, and the S18 expansion).
- A `diagram` asset type with step reveals (S3, S5, S14, S17).
- A `media` asset with cue points (S11).
- A `cards` layout for S1 and S19.

**Zero-schema fallback.**

- Render each assertion and proof card as a `code` block (`code_lang: "rq"`) revealed by a fragment on the relevant slide.
- Skip the strip and use S18 as a plain list slide in `fragments`. You lose the docking motion, and the ledger returns only at S6 and S18.
- This still delivers the core device: claims in `.rq`, proofs that reference them, and an honest final tally.

## 5. Build order

1. Ledger component and the S2 / S12 / S18 trio. If those three work, the device works.
2. S1 and S19 card layout (shared).
3. Recording and screenshots for S8, S11 and S12 fallbacks.
4. Diagrams (S3, S5, S14, S17).
5. Everything else from existing copy.

## 6. Placeholders to fill

- Your title on the S1 card.
- Exact install command and the real `init` tree (S8).
- One-line definition of `rope` (S14).
- A real MCP transcript (S14).
- Your done-value for `@status` (I assumed `proven`).
- Why the Six Degrees recommendation (S19).
