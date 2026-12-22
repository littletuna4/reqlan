# @reqlan/mcp

## 0.13.1

### Patch Changes

- Updated dependencies [b11fd39]
  - @reqlan/analytical@1.24.0

## 0.13.0

### Minor Changes

- c3f2faa: html and markdown upgrades, extension cli compatability check, minor parser & linker bugfixes.

### Patch Changes

- Updated dependencies [c3f2faa]
  - @reqlan/analytical@1.23.0

## 0.12.1

### Patch Changes

- Updated dependencies [88572b7]
  - @reqlan/analytical@1.22.1

## 0.12.0

### Minor Changes

- fcd1858: initisialise rope, some quick fix fixes,

### Patch Changes

- Updated dependencies [fcd1858]
- Updated dependencies [b65e0f3]
  - @reqlan/analytical@1.22.0

## 0.11.0

### Minor Changes

- 452fe8b: update to rq error specifity; remove go back keybinding overrides; oom mitigations
- 7628288: verbose logging; check --no-cache flag; other minor

### Patch Changes

- Updated dependencies [452fe8b]
- Updated dependencies [7628288]
  - @reqlan/analytical@1.21.0

## 0.10.4

### Patch Changes

- 3bdbb10: Build one bounded `CheckIndex` snapshot per `reqlan check` run and split the check engine into modular submodules under `reqlan-index::check`.
- Updated dependencies [3bdbb10]
- Updated dependencies [3bdbb10]
- Updated dependencies [3bdbb10]
- Updated dependencies [3bdbb10]
  - @reqlan/analytical@1.20.0

## 0.10.3

### Patch Changes

- 2ef9025: update the html export template
- Updated dependencies [2ef9025]
  - @reqlan/analytical@1.19.3

## 0.10.2

### Patch Changes

- 99f2c56: update the link resolution in inlay hints, update the diff display. support more language comments for rq comments
- Updated dependencies [99f2c56]
- Updated dependencies [99f2c56]
  - @reqlan/analytical@1.19.2

## 0.10.1

### Patch Changes

- 7933774: rust engine regression fixes.
- Updated dependencies [7933774]
  - @reqlan/analytical@1.19.1

## 0.10.0

### Minor Changes

- e2f09ed: up

### Patch Changes

- Updated dependencies [e2f09ed]
  - @reqlan/analytical@1.19.0

## 0.9.0

### Minor Changes

- a6c9d7a: new diff function

### Patch Changes

- Updated dependencies [a6c9d7a]
  - @reqlan/analytical@1.18.0

## 0.8.4

### Patch Changes

- Updated dependencies [798b868]
  - @reqlan/analytical@1.17.4

## 0.8.3

### Patch Changes

- Updated dependencies [ad703c9]
  - @reqlan/analytical@1.17.3

## 0.8.2

### Patch Changes

- Updated dependencies [2c83893]
  - @reqlan/analytical@1.17.2

## 0.8.1

### Patch Changes

- 0e9a53a: fix the collection and remove build waste
- Updated dependencies [0e9a53a]
  - @reqlan/analytical@1.17.1

## 0.8.0

### Minor Changes

- aaeceee: LSP rust port. and various bug fixes

### Patch Changes

- aaeceee: bug fix
- Updated dependencies [aaeceee]
- Updated dependencies [aaeceee]
  - @reqlan/analytical@1.17.0

## 0.7.2

### Patch Changes

- 63c9461: fix the reference sequencing.
- Updated dependencies [63c9461]
  - @reqlan/analytical@1.16.2

## 0.7.1

### Patch Changes

- 27096bf: refactor bugfix. ci fmt gate changes
- Updated dependencies [27096bf]
  - @reqlan/analytical@1.16.1

## 0.7.0

### Minor Changes

- 4c84457: update references; add site meta

### Patch Changes

- 2b16ef4: up
- Updated dependencies [2b16ef4]
- Updated dependencies [4c84457]
  - @reqlan/analytical@1.16.0

## 0.6.1

### Patch Changes

- 218e41b: up
- Updated dependencies [218e41b]
  - @reqlan/analytical@1.15.1

## 0.6.0

### Minor Changes

- 2db2890: update to text mate syntax, ext performance & site.

### Patch Changes

- Updated dependencies [9943897]
- Updated dependencies [2db2890]
  - @reqlan/analytical@1.15.0

## 0.5.1

### Patch Changes

- 1c639d8: update site; update root license; update textmate support.
- Updated dependencies [1c639d8]
  - @reqlan/analytical@1.14.2

## 0.5.0

### Minor Changes

- 2229655: Add an MCP `check` tool that wraps AnalysisApi.check and returns JSON issue rows.
- a9d6b94: Make `click` the only MCP search and retrieval tool. Remove parse, search, list, file_context, local_graph, summarize_subtree, requirement_reference, file_reference, and list_interactions from the MCP surface.

### Patch Changes

- Updated dependencies [2229655]
  - @reqlan/analytical@1.14.1

## 0.4.0

### Minor Changes

- f505b95: Add click: local graph slice with SQLite session keys so CLI/MCP agents do not resurface the same ideas. Configurable `click.maxSessions` (default 100) evicts by last touch.
- f3fd1ae: add click
- 3b978db: update code completion, comment fencing, add install warning
- 315d4b1: improve caching and lessons.

### Patch Changes

- 3b978db: Warn on a published install when the host native optionalDependency is missing, and document how to go from every-platform or no-native pnpm installs to the host arch only.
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

## 0.3.9

### Patch Changes

- e388596: cicd changes
- Updated dependencies [e388596]
  - @reqlan/analytical@1.13.4

## 0.3.8

### Patch Changes

- 6f39ab6: cicd tweaks
- b5e5373: cicd test
- 2622292: deploy
- Updated dependencies [6f39ab6]
- Updated dependencies [b5e5373]
- Updated dependencies [2622292]
  - @reqlan/analytical@1.13.3

## 0.3.7

### Patch Changes

- Updated dependencies [a18c1ff]
- Updated dependencies [70715af]
  - @reqlan/analytical@1.13.2

## 0.3.6

### Patch Changes

- Updated dependencies [4a70c69]
  - @reqlan/analytical@1.13.1

## 0.3.5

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

## 0.3.4

### Patch Changes

- Updated dependencies [15b6a53]
- Updated dependencies [15b6a53]
  - @reqlan/analytical@1.12.0

## 0.3.3

### Patch Changes

- 9571467: Update site; and a few little bug fixes
- Updated dependencies [9571467]
  - @reqlan/analytical@1.11.3

## 0.3.2

### Patch Changes

- ae5fbc3: Publish test distribution fixes, click idea development.
- Updated dependencies [ae5fbc3]
  - @reqlan/analytical@1.11.2

## 0.3.1

### Patch Changes

- Updated dependencies [c6d524e]
  - @reqlan/analytical@1.11.1

## 0.3.0

### Minor Changes

- 6036b1a: up

### Patch Changes

- @reqlan/analytical@1.11.0

## 0.2.9

### Patch Changes

- Updated dependencies [07e7c2f]
  - @reqlan/analytical@1.10.9

## 0.2.8

### Patch Changes

- Updated dependencies [a315963]
  - @reqlan/analytical@1.10.8

## 0.2.7

### Patch Changes

- fccc1ea: build matrix in extension build
- Updated dependencies [fccc1ea]
  - @reqlan/analytical@0.10.6

## 0.2.6

### Patch Changes

- 712ae40: avoid linux in production.
- Updated dependencies [712ae40]
  - @reqlan/analytical@0.10.5

## 0.2.5

### Patch Changes

- 5348d34: update target binary
- Updated dependencies [5348d34]
  - @reqlan/analytical@0.10.4

## 0.2.4

### Patch Changes

- Updated dependencies [2860f9f]
  - @reqlan/analytical@0.10.3

## 0.2.3

### Patch Changes

- 75902d5: fix tests; and decouple golden corpus.
- Updated dependencies [75902d5]
  - @reqlan/analytical@0.10.2

## 0.2.2

### Patch Changes

- 6f49b58: try again , with mcp permissions

## 0.2.1

### Patch Changes

- 06e9150: fix build and deps.
- Updated dependencies [06e9150]
  - @reqlan/analytical@0.10.1

## 0.2.0

### Minor Changes

- e9b7e8a: rust

### Patch Changes

- 72246b6: up pnpm
- 70ccc6f: up pnpm version
- Updated dependencies [72246b6]
- Updated dependencies [e9b7e8a]
- Updated dependencies [70ccc6f]
  - @reqlan/analytical@0.10.0

## 0.1.0

### Minor Changes

- 45d37df: Publish the MCP stdio server to npm as `@reqlan/mcp` on the `mcp/v*` Changesets channel. Install Cursor Skills uses `npx @reqlan/mcp` when the workspace has no local MCP bin.

### Patch Changes

- Updated dependencies [45d37df]
  - @reqlan/analytical@0.9.1
