# intro reqlan

> presentation patterns

- track assertions -> bring them back up in
- show them as reqlan code blocks
  - long descriptive title.
  - And some fleshed out context
  - @status to-prove
- then, when we prove them, create a new idea with a reference to the [long-descriptive-title]

## Phase 1: title

### title card

- logo
- title: reqlan
- sub title: quality code at agentic velocity
- sub sub title: a light weight toolset that helps deliver detailed, coherent, long lasting specification that align with the system you actually want.
- author card: photo, name, title
- links and qr
- thin footer card: date, context

-Layout as left aligned main with a large logo, then two cards on the right: a large one for the qr and links, a smaller one underneath with the headshot above the name and title. A thin footer card spans the bottom and shows the date and the context.

## Phase 2: Audience Alignment

### Problem we face:

- Our ability to generate code is massively
- Our ability to understand all of of that code is impaired without tooling
- Agents are fantastic, but also kinda crappy.
  - They're savants - exeptional grasp for and the how
  - Limited context window.
    - need to continuously be fed the why and the bigger picture.
    - lots of context wasted in irrelevant implementation details
      - especially when the compiler can be configured to scream.

### Opportunities we have

- Code is getting really cheap to generate
- The code you actually want is getting really cheap to generate, once you've got a detailed specification.
- We have some great tools available to us in development environments.
  - Language server.

- LLMs excel in environments that have verifiable
  - They like tsc/rust compile checker.

### What is it that we actually do as software developers?

- press tab repeatedly
- Code search
- Gather requirements
- translate requirements into specification
- Understand things deeply
- track todo list/project charter

### What are the trends in software systems:

- Abstraction and compilation
  - relays & actions -> machine code -> assembly language -> intermediate language -> low level lang -> high level lang -> some objective
  - with engineering, we might add a specification, contracts, mgmt.
  - the better you understand this stack, the better you can operate the higher level tools.
  - assertion -> responsibility/acceptance for automated desicion making is a function of trust, not of determinism. determinism is just one piece of what makes a systme trustworthy.
- Declaritive vs imperitive system design.
  - Assertion: The gold standard of a tool is a declaritive language

- assertion: there will be more personal software - make sense to keep requirements beside code in a context a harness can easily access it.

- Assertion -> the ide, lsps etc will not be replaced by chat window, because there is still value in understanding how things work. (And even if super intelligence comes along and makes us understanding systems redundant - technical people will still like to.)

- questionable assertion -> LLMs will speak text
  - they do wel
  - computer use is currently developing much slower than verifiable tools

## Phase 3: Hello reqlan

### What is it:

- a language for specification
- syntax
- cross project static analysis tools
- exports
- search layer for
- fairly unopinionated

### Why not x · growing matrix (`07-why-not-markdown.html`)

Layout: one matrix table — rows stay. Tool label, then each miss|reqlan pair as a `fade-up` fragment; spaced rows; export chip last.

- Markdown
  - misses: weak atoms / webby lists · DRY copy-paste · no checker / @status elsewhere · README-shaped
  - reqlan: named ideas · reference once · @status + `reqlan check` · built for specs
  - speaker: todo list outgrew a README; webby, not listy
- Obsidian / Dendron
  - misses: note vaults, not repo specs · soft wikilinks / no CI · graph for humans, not agents
  - reqlan: spec graph in the repo · broken links fail check · same surface for humans, agents, CI
- Kiro
  - misses: workflow, not a language · process outside a checkable graph
  - reqlan: spec graph beside code · same syntax agents and CI verify
- TLA+/Quint
  - misses: formal often overkill · strong on state machines · weak for semantics / architecture
  - reqlan: lighter graph for intent · checks links, not proofs
- escape: `reqlan export md`

### Summary

### Get started

- installation
  - cli as (via npmjs)
  - IDE extension

### Ideas & attributes

- explaination
- js example

### references, and imports

- refernences
- import aliasaes
- familiar syntax
- incode comment references

### Bases and an example project

- `reqlan init`
- folder structure

### LSP Funcionality.

- Click navigationn
- problems (referntial integrity, syntax)
- really nice language server
  - lots of little tools
    - create undefined references
    - auto refactors
    - auto complete
  - quick fixes

### Static Analysis

- `reqlan check`
- `reqlan search`
  - `reqlan rope`
  - `reqlan click`
- graph visualisaion

### Demo trilogy (shopping cart)

1. Happy: `reqs/cart.rq` + `src/cart.ts` / `src/cart-api.ts` pin `add_to_cart` → `reqlan check` → `No issues.`
2. Change: rename `add_to_cart` → `add_line_item` in the `.rq` only.
3. Error: exact check transcript — `## Issues (2)` / `../reqs/cart.rq.add_to_cart` / two `[comment_link]` lines; fix comments → `No issues.`

premise of click:

- read atomic "ideas" not whole files and guests a line numbers
- c

premise of rope:

-> assertions: verifiability
-> untested assertion: context efficiency of atomic semantics search/navigation

### Export

- static html exports
- md
- json...
- example qr reqlan.com/spec

### Agentic interfaces

- Diagram: agent + developer → MCP / CLI / LSP (problems) / exports → same `.rq` index
- Bento flick: search on load (`click` · `rope` bold + MCP) → fragment covers with not-benchmarked claim
- MCP, skills etc bundled in the

### Adoption & recommendations (`15-adoption.html`)

Speaker tips as progressive bento tiles with icons + `@opinionated` rq blocks (no code-labels; mute non-focus):

- `start-with-one-real-requirement` — one idea in git before process
- `put-reqlan-check-in-ci` — broken links fail the build; run next to tsc
- `require-rq-refs-in-every-test` — force an `rq:` pin in every test (CI rule)
- `keep-a-declarative-repo-map` — final intended state in `.rq`, separate from plans
- `ship-an-ingestion-skill` — adhoc requests land via a skill into the spec
- `minimise-agent-edits-to-the-graph` — agents read/link; humans own graph surgery
- `cross-reference-aggressively` — dense links so check catches sneaky regressions
- `capture-bugs-with-regression-links` — name the bug; link the regression test when found
- `agents-sit-beside-the-spec-and-read-it` — keep `.rq` in the repo; point the agent at click, don't paste the why into chat

### Limits / what's next (S16):

Honest lead + three dashed claim cards in `limits-bento`:

- `typed-schema-gates` — shapes + check as skill substrate
- `wildcard-membership` — path+idea fan-out as membership
- `skills-on-click-rope` — tighten rq-*; navigate, don't paste

## Phase 4: Under the hood.

### How is it built

- diagram of stack.
- core language analysis
  - parser
    - tokeniser
- lang
- lsp
  - linker
- cli & utilities
  - check...
- ci-cd

### Thankyou questions support/links

- Thankyou question
- link/prompt to star on github
- issues welcome for now
- linkedin
- link to the presentation
- recommended books:
  - Six Degrees: The Science of a Connected Age by Duncan J. Watts

similar layout to title slide.
