# reqlan-extension

## 1.23.0

### Minor Changes

- b11fd39: code actions for reference errors. granular tokenisation for string matching in file references and strict checking. improved refactor support. change to lsp file reindexing triggers.

### Patch Changes

- Updated dependencies [b11fd39]
  - @reqlan/analytical@1.24.0
  - @reqlan/language@1.19.0

## 1.22.0

### Minor Changes

- c3f2faa: html and markdown upgrades, extension cli compatability check, minor parser & linker bugfixes.

### Patch Changes

- Updated dependencies [c3f2faa]
  - @reqlan/analytical@1.23.0
  - @reqlan/language@1.18.0

## 1.21.1

### Patch Changes

- 88572b7: bundlesize and autocomplete improvements
- Updated dependencies [88572b7]
  - @reqlan/analytical@1.22.1
  - @reqlan/language@1.17.1

## 1.21.0

### Minor Changes

- fcd1858: initisialise rope, some quick fix fixes,

### Patch Changes

- Updated dependencies [fcd1858]
- Updated dependencies [b65e0f3]
  - @reqlan/analytical@1.22.0
  - @reqlan/language@1.17.0

## 1.20.0

### Minor Changes

- 452fe8b: update to rq error specifity; remove go back keybinding overrides; oom mitigations
- 7628288: verbose logging; check --no-cache flag; other minor

### Patch Changes

- Updated dependencies [452fe8b]
- Updated dependencies [7628288]
  - @reqlan/analytical@1.21.0
  - @reqlan/language@1.16.0

## 1.19.4

### Patch Changes

- 3bdbb10: `reqlan check` reports a qualified reference when the `.rq` file is missing. The language server reports that same target as an unresolved idea. A missing file does not also report a missing idea.
- 3bdbb10: Build one bounded `CheckIndex` snapshot per `reqlan check` run and split the check engine into modular submodules under `reqlan-index::check`.
- 3bdbb10: A Quick Fix can create every unresolved local idea in the current file, or write them into one new file and import them.
- 3bdbb10: The language server applies each edit as a range instead of replacing the whole file on every keystroke. Open and close still send the full buffer, and the server reparses that buffer after the edits.
- 3bdbb10: Path completion keeps its ranked file list and filters that list on the next keystroke. Find references, rename, and import fixes look up one idea name instead of loading the whole index. Workspace search reports progress when the percentage changes, not once per idea.
- 3bdbb10: Expand Selection in `.rq` files follows the parse. A reference name grows through the bracket reference, the body line, and the enclosing idea. An attribute name grows through `@name`, the attribute, and the enclosing idea.
- 3bdbb10: Semantic tokens now colour `import`, `from`, and `as`, and each name in a file-symbol reference. The editor maps those token types to the existing TextMate scopes.
- 3bdbb10: `reqlan check` accepts a code-symbol target and does not parse that target as a requirement file. The parser stops when a list makes no progress, so the check does not run out of memory.
- Updated dependencies [3bdbb10]
- Updated dependencies [3bdbb10]
- Updated dependencies [3bdbb10]
- Updated dependencies [3bdbb10]
  - @reqlan/analytical@1.20.0
  - @reqlan/language@1.15.4

## 1.19.3

### Patch Changes

- 2ef9025: update the html export template
- Updated dependencies [2ef9025]
  - @reqlan/analytical@1.19.3
  - @reqlan/language@1.15.3

## 1.19.2

### Patch Changes

- 99f2c56: update the link resolution in inlay hints, update the diff display. support more language comments for rq comments
- 99f2c56: test deployment changes
- Updated dependencies [99f2c56]
- Updated dependencies [99f2c56]
  - @reqlan/analytical@1.19.2
  - @reqlan/language@1.15.2

## 1.19.1

### Patch Changes

- 7933774: rust engine regression fixes.
- Updated dependencies [7933774]
  - @reqlan/analytical@1.19.1
  - @reqlan/language@1.15.1

## 1.19.0

### Minor Changes

- e2f09ed: up

### Patch Changes

- Updated dependencies [e2f09ed]
  - @reqlan/analytical@1.19.0
  - @reqlan/language@1.15.0

## 1.18.0

### Minor Changes

- a6c9d7a: new diff function

### Patch Changes

- Updated dependencies [a6c9d7a]
  - @reqlan/analytical@1.18.0
  - @reqlan/language@1.14.5

## 1.17.4

### Patch Changes

- 798b868: Update configuration default handling
- Updated dependencies [798b868]
  - @reqlan/analytical@1.17.4
  - @reqlan/language@1.14.4

## 1.17.3

### Patch Changes

- ad703c9: More aggressive startup resource use caps and filters. Tool tips in html export.
- Updated dependencies [ad703c9]
  - @reqlan/analytical@1.17.3
  - @reqlan/language@1.14.3

## 1.17.2

### Patch Changes

- 2c83893: size verif change
- Updated dependencies [2c83893]
  - @reqlan/analytical@1.17.2
  - @reqlan/language@1.14.2

## 1.17.1

### Patch Changes

- 0e9a53a: fix the collection and remove build waste
- Updated dependencies [0e9a53a]
  - @reqlan/analytical@1.17.1
  - @reqlan/language@1.14.1

## 1.17.0

### Minor Changes

- aaeceee: LSP rust port. and various bug fixes

### Patch Changes

- aaeceee: bug fix
- Updated dependencies [aaeceee]
- Updated dependencies [aaeceee]
  - @reqlan/analytical@1.17.0
  - @reqlan/language@1.14.0

## 1.16.4

### Patch Changes

- 63c9461: fix the reference sequencing.
- Updated dependencies [63c9461]
  - @reqlan/language@1.13.4
  - @reqlan/analytical@1.16.2

## 1.16.3

### Patch Changes

- 27096bf: refactor bugfix. ci fmt gate changes
- Updated dependencies [27096bf]
  - @reqlan/analytical@1.16.1
  - @reqlan/language@1.13.3

## 1.16.2

### Patch Changes

- 738060c: check file references exist in check.
- Updated dependencies [738060c]
  - @reqlan/language@1.13.2

## 1.16.1

### Patch Changes

- d33b539: update
- Updated dependencies [d33b539]
  - @reqlan/language@1.13.1

## 1.16.0

### Minor Changes

- 4c84457: update references; add site meta

### Patch Changes

- 2b16ef4: up
- Updated dependencies [2b16ef4]
- Updated dependencies [4c84457]
  - @reqlan/analytical@1.16.0
  - @reqlan/language@1.13.0

## 1.15.1

### Patch Changes

- 218e41b: up
- Updated dependencies [218e41b]
  - @reqlan/analytical@1.15.1
  - @reqlan/language@1.12.1

## 1.15.0

### Minor Changes

- 2db2890: update to text mate syntax, ext performance & site.

### Patch Changes

- 9943897: Add same-file inbound/backlinks to local symbolic analysis, expose via `reqlan analyse --local-symbolic`, and merge live inbound into the activity bar references pane.
- Updated dependencies [9943897]
- Updated dependencies [2db2890]
  - @reqlan/analytical@1.15.0
  - @reqlan/language@1.12.0

## 1.14.3

### Patch Changes

- 1c639d8: update site; update root license; update textmate support.
- Updated dependencies [1c639d8]
  - @reqlan/analytical@1.14.2
  - @reqlan/language@1.11.3

## 1.14.2

### Patch Changes

- d62b31d: Fix MS11 VS Code language-server reference UX: import TextMate scopes after `import`, no happy document links for unresolved/missing targets, and Ctrl+click fallback via local-symbolic definition.
- Updated dependencies [d62b31d]
  - @reqlan/language@1.11.2

## 1.14.1

### Patch Changes

- Updated dependencies [2229655]
  - @reqlan/analytical@1.14.1
  - @reqlan/language@1.11.1

## 1.14.0

### Minor Changes

- f3fd1ae: add click
- 3b978db: update code completion, comment fencing, add install warning
- 315d4b1: improve caching and lessons.

### Patch Changes

- f505b95: Add click: local graph slice with SQLite session keys so CLI/MCP agents do not resurface the same ideas. Configurable `click.maxSessions` (default 100) evicts by last touch.
- 082ee6a: fix reference issues
- fc827cf: fmt
- Updated dependencies [f505b95]
- Updated dependencies [f3fd1ae]
- Updated dependencies [3b978db]
- Updated dependencies [3b978db]
- Updated dependencies [082ee6a]
- Updated dependencies [315d4b1]
- Updated dependencies [fc827cf]
  - @reqlan/analytical@1.14.0
  - @reqlan/language@1.11.0

## 1.13.4

### Patch Changes

- Updated dependencies [e388596]
  - @reqlan/analytical@1.13.4
  - @reqlan/language@1.10.5

## 1.13.3

### Patch Changes

- 6f39ab6: cicd tweaks
- b5e5373: cicd test
- 2622292: deploy
- Updated dependencies [6f39ab6]
- Updated dependencies [b5e5373]
- Updated dependencies [2622292]
  - @reqlan/analytical@1.13.3
  - @reqlan/language@1.10.4

## 1.13.2

### Patch Changes

- a18c1ff: decouple extension from core.
- Updated dependencies [a18c1ff]
- Updated dependencies [70715af]
  - @reqlan/analytical@1.13.2
  - @reqlan/language@1.10.3

## 1.13.1

### Patch Changes

- Updated dependencies [4a70c69]
  - @reqlan/analytical@1.13.1
  - @reqlan/language@1.10.2

## 1.13.0

### Patch Changes

- c219dbe: ci sequencing fix for deployment
- 7c6eca5: add skip gitignored targets
- d6b6246: build fix and cicd refinement
- 9b788d2: fix ci
- 900a2fd: testing fixes and cicd changes.
- 70bcb70: Move testin in ci, add ignore check targets to check function for ci environment, fix folder references in ci environemnt.
- 76546b3: fix ci testting.
- Updated dependencies [c219dbe]
- Updated dependencies [7c6eca5]
- Updated dependencies [d6b6246]
- Updated dependencies [9b788d2]
- Updated dependencies [900a2fd]
- Updated dependencies [70bcb70]
- Updated dependencies [7c6eca5]
- Updated dependencies [70bcb70]
- Updated dependencies [76546b3]
  - @reqlan/analytical@1.13.0
  - @reqlan/language@1.10.1

## 1.12.0

### Minor Changes

- 15b6a53: Add check; and fix broken references.

### Patch Changes

- Updated dependencies [15b6a53]
- Updated dependencies [15b6a53]
  - @reqlan/analytical@1.12.0
  - @reqlan/language@1.10.0

## 1.11.3

### Patch Changes

- 9571467: Update site; and a few little bug fixes
- Updated dependencies [9571467]
  - @reqlan/analytical@1.11.3
  - @reqlan/language@1.9.7

## 1.11.2

### Patch Changes

- ae5fbc3: Publish test distribution fixes, click idea development.
- Updated dependencies [ae5fbc3]
  - @reqlan/analytical@1.11.2
  - @reqlan/language@1.9.6

## 1.11.1

### Patch Changes

- c6d524e: Useability bug fixes.
- Updated dependencies [c6d524e]
  - @reqlan/analytical@1.11.1
  - @reqlan/language@1.9.5

## 1.11.0

### Minor Changes

- 6036b1a: up

### Patch Changes

- @reqlan/analytical@1.11.0

## 1.10.9

### Patch Changes

- Updated dependencies [07e7c2f]
  - @reqlan/analytical@1.10.9

## 1.10.8

### Patch Changes

- a315963: Keep the VS Code extension on the same semver as `@reqlan/analytical` and its platform native packages. Marketplace already published 1.10.x, so the shared number stays on that line rather than 0.10.x.
- Updated dependencies [a315963]
  - @reqlan/analytical@1.10.8

## 1.10.7

### Patch Changes

- fccc1ea: build matrix in extension build
- Updated dependencies [fccc1ea]
  - @reqlan/analytical@0.10.6
  - @reqlan/language@1.9.4

## 1.10.6

### Patch Changes

- 712ae40: avoid linux in production.
- Updated dependencies [712ae40]
  - @reqlan/analytical@0.10.5
  - @reqlan/language@1.9.3

## 1.10.5

### Patch Changes

- 5348d34: update target binary
- Updated dependencies [5348d34]
  - @reqlan/analytical@0.10.4

## 1.10.4

### Patch Changes

- 2860f9f: deployment binary availability fix attempt
- Updated dependencies [2860f9f]
  - @reqlan/analytical@0.10.3

## 1.10.3

### Patch Changes

- 75902d5: fix tests; and decouple golden corpus.
- Updated dependencies [75902d5]
  - @reqlan/analytical@0.10.2
  - @reqlan/language@1.9.2

## 1.10.2

### Patch Changes

- 597f6bf: No longer build the site in cicd - no need.

## 1.10.1

### Patch Changes

- 06e9150: fix build and deps.
- Updated dependencies [06e9150]
  - @reqlan/analytical@0.10.1
  - @reqlan/language@1.9.1

## 1.10.0

### Minor Changes

- e9b7e8a: rust

### Patch Changes

- 72246b6: up pnpm
- 70ccc6f: up pnpm version
- Updated dependencies [72246b6]
- Updated dependencies [e9b7e8a]
- Updated dependencies [70ccc6f]
  - @reqlan/analytical@0.10.0
  - @reqlan/language@1.9.0

## 1.9.2

### Patch Changes

- 45d37df: Publish the MCP stdio server to npm as `@reqlan/mcp` on the `mcp/v*` Changesets channel. Install Cursor Skills uses `npx @reqlan/mcp` when the workspace has no local MCP bin.
- Updated dependencies [45d37df]
  - @reqlan/language@1.8.3
  - @reqlan/analytical@0.9.1

## 1.9.1

### Patch Changes

- 4dbb28e: update timeout.

## 1.9.0

### Minor Changes

- 2294beb: minor improvements to graph and search and website

### Patch Changes

- Updated dependencies [2294beb]
  - @reqlan/analytical@0.9.0

## 1.8.2

### Patch Changes

- fc3cdb6: fix cicd and release.
- Updated dependencies [fc3cdb6]
  - @reqlan/analytical@0.8.2
  - @reqlan/language@1.8.2

## 1.8.1

### Patch Changes

- d46b740: Fix missed build and test errors.
- Updated dependencies [d46b740]
  - @reqlan/analytical@0.8.1
  - @reqlan/language@1.8.1

## 1.8.0

### Minor Changes

- 93368c6: Update exports; add support for wildcard import; update search functionality; add barrel import

### Patch Changes

- Updated dependencies [93368c6]
  - @reqlan/analytical@0.8.0
  - @reqlan/language@1.8.0

## 1.7.0

### Minor Changes

- f7023c1: various changes and improvements.

### Patch Changes

- Updated dependencies [f7023c1]
  - @reqlan/analytical@0.7.0
  - @reqlan/language@1.7.0

## 1.6.5

### Patch Changes

- 0bf2fb6: Make extension activation non-blocking so the Context sidebar and commands become available immediately; start indexing and the language server in the background afterward.

## 1.6.4

### Patch Changes

- 7ccb4f2: update svg to png

## 1.6.3

### Patch Changes

- 674da15: fix image in readme, update site copy, add graph navigator to landing.
- Updated dependencies [674da15]
  - @reqlan/analytical@0.6.3

## 1.6.2

### Patch Changes

- eb9da11: test references fix
- Updated dependencies [eb9da11]
  - @reqlan/language@1.6.2
  - @reqlan/analytical@0.6.2

## 1.6.1

### Patch Changes

- 0a5649e: update the site base path, and untrack build artifacts
- Updated dependencies [0a5649e]
  - @reqlan/analytical@0.6.1
  - @reqlan/language@1.6.1

## 1.6.0

### Minor Changes

- 54a2536: introduce bases, refine config, improvements to summary, site improvements.

### Patch Changes

- Updated dependencies [54a2536]
  - @reqlan/analytical@0.6.0
  - @reqlan/language@1.6.0

## 1.5.6

### Patch Changes

- d440fbe: deployment improvements. add npm package references to deployement.

## 1.5.5

### Patch Changes

- 0cf3f8d: initilialise tutorial in site.

## 1.5.4

### Patch Changes

- Updated dependencies [3e940a2]
  - @reqlan/analytical@0.5.4
  - @reqlan/language@1.5.3

## 1.5.3

### Patch Changes

- Updated dependencies [9586a97]
  - @reqlan/analytical@0.5.3
  - @reqlan/language@1.5.2

## 1.5.2

### Patch Changes

- Updated dependencies [b905cd0]
  - @reqlan/analytical@0.5.2
  - @reqlan/language@1.5.1

## 1.5.1

### Patch Changes

- 4f86d2b: fix the graph rendering.
- Updated dependencies [4f86d2b]
  - @reqlan/analytical@0.5.1

## 1.5.0

### Minor Changes

- 627d502: updates to cli, site export, site (showing spec), replace welcome screen, temp remove old extension name.

### Patch Changes

- Updated dependencies [627d502]
  - @reqlan/analytical@0.5.0
  - @reqlan/language@1.5.0

## 1.4.1

### Patch Changes

- 3a051bd: unused name
- 1790ce1: Update the landers.
- Updated dependencies [1790ce1]
  - @reqlan/language@1.4.1
  - @reqlan/analytical@0.4.1

## 1.4.0

### Minor Changes

- 8ac3f82: Minor site showcase fixes, extension search functinoality, cli init.

### Patch Changes

- Updated dependencies [8ac3f82]
  - @reqlan/analytical@0.4.0
  - @reqlan/language@1.4.0

## 1.3.0

### Minor Changes

- 4b9d33b: brevity improvements in activitybar. graph interactivity improvements. various syntactic fixes

### Patch Changes

- Updated dependencies [4b9d33b]
  - @reqlan/analytical@0.3.0
  - @reqlan/language@1.3.0

## 1.2.0

### Minor Changes

- e5389ba: Improve import ergonomics and code completion.

### Patch Changes

- Updated dependencies [e5389ba]
  - @reqlan/language@1.2.0
  - @reqlan/analytical@0.2.1

## 1.1.0

### Minor Changes

- e56ac74: onboarding, index corruption recovery, syntax edge case support, inlay hint development

### Patch Changes

- Updated dependencies [e56ac74]
  - @reqlan/analytical@0.2.0
  - @reqlan/language@1.1.0

## 1.0.1

### Patch Changes

- b8a50cd: minor fixes
- Updated dependencies [b8a50cd]
  - @reqlan/analytical@0.1.4
  - @reqlan/language@1.0.1

## 1.0.0

### Major Changes

- 931fc87: build fix

### Patch Changes

- Updated dependencies [931fc87]
  - @reqlan/language@1.0.0
  - @reqlan/analytical@0.1.3

## 0.1.2

### Patch Changes

- fcb99a0: Various vibed changes
- Updated dependencies [fcb99a0]
  - @reqlan/analytical@0.1.2
  - @reqlan/language@0.1.2

## 0.1.1

### Patch Changes

- d9f43be: remove :memory:
- Updated dependencies [d9f43be]
  - @reqlan/analytical@0.1.1
  - @reqlan/language@0.1.1

## 0.1.0

### Minor Changes

- 65840f4: update to extension activity bar; update to the syntax. addition of testing. bidirectional references.

### Patch Changes

- ea699c2: Add file icon; add refactor support; chat participant bug fixes.
- Updated dependencies [65840f4]
  - @reqlan/analytical@0.1.0
  - @reqlan/language@0.1.0

## 0.0.11

### Patch Changes

- a6c2066: Branding change
- Updated dependencies [a6c2066]
  - @reqlan/analytical@0.0.5
  - @reqlan/language@0.0.5

## 0.0.10

### Patch Changes

- 020cd59: Fix blocking build issues and update some of the physics
- Updated dependencies [020cd59]
  - @reqlan/language@0.0.4
  - @reqlan/analytical@0.0.4

## 0.0.9

### Patch Changes

- 66e5027: updates to animation behaviour; and some grammar/language tweaks
- Updated dependencies [66e5027]
  - @reqlan/language@0.0.3
  - @reqlan/analytical@0.0.3

## 0.0.8

### Patch Changes

- f6bae00: rebase the semver to the manual version
- d50f988: test increment of \*
- Updated dependencies [f6bae00]
- Updated dependencies [d50f988]
  - @reqlan/analytical@0.0.2
  - @reqlan/language@0.0.2
