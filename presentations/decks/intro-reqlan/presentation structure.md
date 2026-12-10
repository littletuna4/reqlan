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

### Why not x

#### Why not markdown

- poor listing
  - this started because i was designing an application, and managing a todo list became long and unruly
  - semantics are webby - not listy
  - status tracking etc requires static analsysis or an application - why not bake it into the text.
- maintaining D.R.Y. specifications is a bit clunky.
- poor atomicity.
- competing standards
- built for readmes - not specification.
- lack static verification
- it's a fun excersie to make a language.

Also, it can be:

- it can be: `reqlan export md`

#### Why not Kiro

- It's more of a workflow

#### Why not TLA+/quint

- Formal verification is great, but sometimes it's overkill.
- good for capturing state machines not so much semantics, or architecture.
- (truthfully i don't have lots)

#### Summary table.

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

- MCP, skills etc bundled in the

### Use cases & tips:

- Referntial integrity check in ci
  - Run it next to text
  - Improves the verifiability of your specs (at least topologically)
- Ingestion files
  - for imperitive requirments.
- js test requiring rq integratoin

### Known limitations:

- traction
  - LLM training
    - llms don't have fantastic in-weight syntax support
      - some initial manual effort required to develop repo patterns, then they seem to do ok.
- symbolic references
- skills don't really lean on context efficient `click` and `rope` functions.
  - not benchmarked -> still uncertain
- wildcard links pretty untested (I just haven't really used them)
- alot of this was built in my ai-psychosis phase - although I do remain confident in it as a consequence of daily use, and test converage.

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
