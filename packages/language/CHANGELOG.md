# @reqlan/language

## 1.19.0

### Minor Changes

- b11fd39: code actions for reference errors. granular tokenisation for string matching in file references and strict checking. improved refactor support. change to lsp file reindexing triggers.

### Patch Changes

- Updated dependencies [b11fd39]
  - @reqlan/analytical@1.24.0

## 1.18.0

### Minor Changes

- c3f2faa: html and markdown upgrades, extension cli compatability check, minor parser & linker bugfixes.

### Patch Changes

- Updated dependencies [c3f2faa]
  - @reqlan/analytical@1.23.0

## 1.17.1

### Patch Changes

- 88572b7: bundlesize and autocomplete improvements
- Updated dependencies [88572b7]
  - @reqlan/analytical@1.22.1

## 1.17.0

### Minor Changes

- fcd1858: initisialise rope, some quick fix fixes,

### Patch Changes

- Updated dependencies [fcd1858]
- Updated dependencies [b65e0f3]
  - @reqlan/analytical@1.22.0

## 1.16.0

### Minor Changes

- 452fe8b: update to rq error specifity; remove go back keybinding overrides; oom mitigations
- 7628288: verbose logging; check --no-cache flag; other minor

### Patch Changes

- Updated dependencies [452fe8b]
- Updated dependencies [7628288]
  - @reqlan/analytical@1.21.0

## 1.15.4

### Patch Changes

- 3bdbb10: Build one bounded `CheckIndex` snapshot per `reqlan check` run and split the check engine into modular submodules under `reqlan-index::check`.
- Updated dependencies [3bdbb10]
- Updated dependencies [3bdbb10]
- Updated dependencies [3bdbb10]
- Updated dependencies [3bdbb10]
  - @reqlan/analytical@1.20.0

## 1.15.3

### Patch Changes

- 2ef9025: update the html export template
- Updated dependencies [2ef9025]
  - @reqlan/analytical@1.19.3

## 1.15.2

### Patch Changes

- 99f2c56: update the link resolution in inlay hints, update the diff display. support more language comments for rq comments
- Updated dependencies [99f2c56]
- Updated dependencies [99f2c56]
  - @reqlan/analytical@1.19.2

## 1.15.1

### Patch Changes

- 7933774: rust engine regression fixes.
- Updated dependencies [7933774]
  - @reqlan/analytical@1.19.1

## 1.15.0

### Minor Changes

- e2f09ed: up

### Patch Changes

- Updated dependencies [e2f09ed]
  - @reqlan/analytical@1.19.0

## 1.14.5

### Patch Changes

- Updated dependencies [a6c9d7a]
  - @reqlan/analytical@1.18.0

## 1.14.4

### Patch Changes

- 798b868: Update configuration default handling
- Updated dependencies [798b868]
  - @reqlan/analytical@1.17.4

## 1.14.3

### Patch Changes

- Updated dependencies [ad703c9]
  - @reqlan/analytical@1.17.3

## 1.14.2

### Patch Changes

- Updated dependencies [2c83893]
  - @reqlan/analytical@1.17.2

## 1.14.1

### Patch Changes

- 0e9a53a: fix the collection and remove build waste
- Updated dependencies [0e9a53a]
  - @reqlan/analytical@1.17.1

## 1.14.0

### Minor Changes

- aaeceee: LSP rust port. and various bug fixes

### Patch Changes

- aaeceee: bug fix
- Updated dependencies [aaeceee]
- Updated dependencies [aaeceee]
  - @reqlan/analytical@1.17.0

## 1.13.4

### Patch Changes

- 63c9461: fix the reference sequencing.
- Updated dependencies [63c9461]
  - @reqlan/analytical@1.16.2

## 1.13.3

### Patch Changes

- 27096bf: refactor bugfix. ci fmt gate changes
- Updated dependencies [27096bf]
  - @reqlan/analytical@1.16.1

## 1.13.2

### Patch Changes

- 738060c: check file references exist in check.

## 1.13.1

### Patch Changes

- d33b539: update

## 1.13.0

### Minor Changes

- 4c84457: update references; add site meta

### Patch Changes

- 2b16ef4: up
- Updated dependencies [2b16ef4]
- Updated dependencies [4c84457]
  - @reqlan/analytical@1.16.0

## 1.12.1

### Patch Changes

- 218e41b: up
- Updated dependencies [218e41b]
  - @reqlan/analytical@1.15.1

## 1.12.0

### Minor Changes

- 2db2890: update to text mate syntax, ext performance & site.

### Patch Changes

- Updated dependencies [9943897]
- Updated dependencies [2db2890]
  - @reqlan/analytical@1.15.0

## 1.11.3

### Patch Changes

- 1c639d8: update site; update root license; update textmate support.
- Updated dependencies [1c639d8]
  - @reqlan/analytical@1.14.2

## 1.11.2

### Patch Changes

- d62b31d: Fix MS11 VS Code language-server reference UX: import TextMate scopes after `import`, no happy document links for unresolved/missing targets, and Ctrl+click fallback via local-symbolic definition.

## 1.11.1

### Patch Changes

- Updated dependencies [2229655]
  - @reqlan/analytical@1.14.1

## 1.11.0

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

## 1.10.5

### Patch Changes

- e388596: cicd changes
- Updated dependencies [e388596]
  - @reqlan/analytical@1.13.4

## 1.10.4

### Patch Changes

- 6f39ab6: cicd tweaks
- b5e5373: cicd test
- 2622292: deploy
- Updated dependencies [6f39ab6]
- Updated dependencies [b5e5373]
- Updated dependencies [2622292]
  - @reqlan/analytical@1.13.3

## 1.10.3

### Patch Changes

- Updated dependencies [a18c1ff]
- Updated dependencies [70715af]
  - @reqlan/analytical@1.13.2

## 1.10.2

### Patch Changes

- Updated dependencies [4a70c69]
  - @reqlan/analytical@1.13.1

## 1.10.1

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

## 1.10.0

### Minor Changes

- 15b6a53: Add check; and fix broken references.

### Patch Changes

- Updated dependencies [15b6a53]
- Updated dependencies [15b6a53]
  - @reqlan/analytical@1.12.0

## 1.9.7

### Patch Changes

- 9571467: Update site; and a few little bug fixes

## 1.9.6

### Patch Changes

- ae5fbc3: Publish test distribution fixes, click idea development.

## 1.9.5

### Patch Changes

- c6d524e: Useability bug fixes.

## 1.9.4

### Patch Changes

- fccc1ea: build matrix in extension build

## 1.9.3

### Patch Changes

- 712ae40: avoid linux in production.

## 1.9.2

### Patch Changes

- 75902d5: fix tests; and decouple golden corpus.

## 1.9.1

### Patch Changes

- 06e9150: fix build and deps.

## 1.9.0

### Minor Changes

- e9b7e8a: rust

### Patch Changes

- 72246b6: up pnpm
- 70ccc6f: up pnpm version

## 1.8.3

### Patch Changes

- 45d37df: Fix Windows CLI startup: dynamic import of `C:\...` is protocol `c:`; use `file://` URLs. Treat drive-letter paths as filesystem paths, not URI schemes.

## 1.8.2

### Patch Changes

- fc3cdb6: fix cicd and release.

## 1.8.1

### Patch Changes

- d46b740: Fix missed build and test errors.

## 1.8.0

### Minor Changes

- 93368c6: Update exports; add support for wildcard import; update search functionality; add barrel import

## 1.7.0

### Minor Changes

- f7023c1: various changes and improvements.

## 1.6.2

### Patch Changes

- eb9da11: test references fix

## 1.6.1

### Patch Changes

- 0a5649e: update the site base path, and untrack build artifacts

## 1.6.0

### Minor Changes

- 54a2536: introduce bases, refine config, improvements to summary, site improvements.

## 1.5.3

### Patch Changes

- 3e940a2: cicd trigger.

## 1.5.2

### Patch Changes

- 9586a97: package publish trigger

## 1.5.1

### Patch Changes

- b905cd0: update npm deployement.

## 1.5.0

### Minor Changes

- 627d502: updates to cli, site export, site (showing spec), replace welcome screen, temp remove old extension name.

## 1.4.1

### Patch Changes

- 1790ce1: Update the landers.

## 1.4.0

### Minor Changes

- 8ac3f82: Minor site showcase fixes, extension search functinoality, cli init.

## 1.3.0

### Minor Changes

- 4b9d33b: brevity improvements in activitybar. graph interactivity improvements. various syntactic fixes

## 1.2.0

### Minor Changes

- e5389ba: Improve import ergonomics and code completion.

## 1.1.0

### Minor Changes

- e56ac74: onboarding, index corruption recovery, syntax edge case support, inlay hint development

## 1.0.1

### Patch Changes

- b8a50cd: minor fixes

## 1.0.0

### Major Changes

- 931fc87: build fix

## 0.1.2

### Patch Changes

- fcb99a0: Various vibed changes

## 0.1.1

### Patch Changes

- d9f43be: remove :memory:

## 0.1.0

### Minor Changes

- 65840f4: update to extension activity bar; update to the syntax. addition of testing. bidirectional references.

## 0.0.5

### Patch Changes

- a6c2066: Branding change

## 0.0.4

### Patch Changes

- 020cd59: Fix blocking build issues and update some of the physics

## 0.0.3

### Patch Changes

- 66e5027: updates to animation behaviour; and some grammar/language tweaks

## 0.0.2

### Patch Changes

- f6bae00: rebase the semver to the manual version
- d50f988: test increment of \*
