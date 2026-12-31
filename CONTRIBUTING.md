# Contributing to Fig

How to set up the repository, find your way around it and get a change merged. [AGENTS.md](AGENTS.md) holds the design decisions and the promises the kit keeps; read the part about what you are changing before you change it.

## Setup

You need:

- [Bun](https://bun.sh) 1.4.3 or newer. CI pins 1.4.3.
- Google Chrome or Chromium, for `check`, the tests and the stories. `CHROME=/path/to/chrome` overrides the search.
- ffmpeg with the `libwebp` and `libwebp_anim` encoders, only for `bun run media`. `ffmpeg -encoders | grep webp` lists them. Homebrew's build lacks `libwebp_anim`; Debian's has it.

```sh
git clone https://github.com/barisgit/fig.git
cd fig
bun install                      # also links the workspaces and installs the git hook
bun apps/cli/src/cli.ts --help   # the CLI from this checkout
```

A global `fig` is a separate copy. Use `bun apps/cli/src/cli.ts` to run your changes.

## Layout

| Path | What it holds |
|---|---|
| [`packages/core`](packages/core) | `@fig/core`: `pack`, `check` and `serve` as functions, the `./render` functions, the kit pages are built from (`kit/`) and the vendored bundles (`vendor/`) |
| [`packages/embed`](packages/embed) | `@fig/embed`: `mountFig`, the messages between a page and its host, and the reply protocol and handler |
| [`apps/cli`](apps/cli) | `@fig/cli`: the `fig` command, a thin layer over `@fig/core` |
| [`skills/fig`](skills/fig) | The agent skill: `SKILL.md` and a guide per kind of page. [`skills/explainer`](skills/explainer) is the skill under its old name, and holds the worked examples `kit example` prints |
| [`examples/`](examples) | The published site: the gallery, one directory per page with its packed `index.html`, and the README media |
| [`stories/`](stories) | One page per component or layout showing its states, light beside dark. Not published |
| [`build/`](build) | The scripts behind `vendor`, `stories`, `media` and `verify:install` |
| [`test/`](test) | Contract tests and their fixtures |

Never edit generated files: `packages/core/vendor/` and `packages/core/kit/echarts.js` come from `bun run vendor`, `examples/media/` from `bun run media`, and each `examples/**/index.html` from `pack`. The exception is the declaration files beside the vendored bundles, which are written by hand (all but `table-core.d.ts`).

## Runtime boundaries

Code here runs in Bun, in the reader's browser, or in both. `bun run typecheck` checks each group with only the types it may use, so reaching for the wrong runtime is a type error.

| Config | Covers | Types | Why |
|---|---|---|---|
| [`tsconfig.json`](tsconfig.json) | CLI, core, build scripts, tests | Bun | They run in Bun |
| [`tsconfig.kit.json`](tsconfig.kit.json) | Kit scripts and components, examples, stories | DOM, no Bun | They end up in pages |
| [`tsconfig.records.json`](tsconfig.records.json) | `packages/core/kit/records` | The language only: no DOM, no Bun | The same code runs in `pack` and in the page |
| [`tsconfig.embed.json`](tsconfig.embed.json) | `packages/embed/src` | DOM, no Bun or Node | Hosts run it in a browser, on the edge or in Bun |

[`apps/cli/src/cli.ts`](apps/cli/src/cli.ts) must also start in Node, where it prints how to install Bun. TypeScript that needs more than type stripping (enums, namespaces, parameter properties) is off everywhere.

## Commands

| Command | What it does |
|---|---|
| `bun run typecheck` | The four configs above, and that the vendored copy of `kit-types/globals.d.ts` is current |
| `bun run lint` | Biome: format, lint and import order. Warnings fail. Writes nothing |
| `bun run format` | Biome with formatting and safe fixes applied |
| `bun run test` | All tests, about six minutes with Chrome. `bun test test/plot.test.ts` runs one file |
| `bun run stories [name ...]` | Packs, checks and measures the stories: shared edges, spacing, corners |
| `bun run ci` | Typecheck, lint, tests and stories. GitHub Actions runs the same command |
| `bun run vendor` | Regenerates the vendored bundles, fonts, declarations and licence texts from the pinned dev dependencies |
| `bun run media [name ...]` | Regenerates `examples/media/`. `readme`, `hero` or an example's name does only that part; keep the machine awake while it records |
| `bun run release <vX.Y.Z>` | Renames `## Unreleased` in `CHANGELOG.md` and sets `VERSION` in `packages/core/src/paths.ts`; pushing tag `vX.Y.Z` triggers `.github/workflows/release.yml` to publish release notes |
| `bun run verify:install` | Before a release: installs the committed skill with both installers into a temporary HOME. Needs network, Chrome and `caplet` |

While you work, run lint, the typecheck and the test files you touched; the pull request's CI runs the rest. Run one Chrome-driving command at a time, since two slow each other down.

## Changing an example or the docs

Pages are committed packed, and the site publishes `examples/` as it is. After editing a page, or a kit file that pages use, pack it again from its own directory:

```sh
cd examples/battery
bun ../../apps/cli/src/cli.ts dev page.mdx                  # preview while you edit
bun ../../apps/cli/src/cli.ts pack page.mdx -o index.html
bun ../../apps/cli/src/cli.ts check index.html              # must report no problems
```

Commit `index.html` with its source. For a visual change, add `--shots` and look at the pictures. If the opening screen or a recorded interaction changed, run `bun run media` for that page too.

## Changing the kit

- Pack and check [`skills/explainer/example/page.mdx`](skills/explainer/example/page.mdx) and a few examples, and compare the screenshots with the ones from before.
- A new component is a module in `packages/core/kit/components/`, exported from [`index.ts`](packages/core/kit/components/index.ts). Its leading comment is its documentation: `kit <Name>` prints it. Add a story, a use in `test/fixtures/mdx-all/` and an entry in `COMPONENT_USES` in [`test/mdx-islands.test.ts`](test/mdx-islands.test.ts).
- Add a line to [CHANGELOG.md](CHANGELOG.md) under `## Unreleased` when an author or a reader would notice the change.

## Style and commits

[Biome](biome.json) sets the limits, and all of them are errors: 600 lines a file, 80 lines a function without blanks, cognitive complexity 15, no `any`, no non-null assertions, no `@ts-ignore`, no import cycles, no unused code. A suppression needs a reason specific to the rule; AGENTS.md lists the few there are.

Use [Conventional Commits](https://www.conventionalcommits.org) such as `feat(kit):`, `fix(check):` or `docs:`, with one change per commit. Every commit passes the checks.

The pre-commit hook runs Biome on the staged files and then the typecheck, in about two seconds. Never skip it with `--no-verify`. It backs up through `git stash`, which worktrees share, so commit in one worktree at a time.

## Issues and pull requests

[Issues](https://github.com/barisgit/fig/issues) give the symptom, `Path:`, `Suspected cause:` and what counts as done. Use made-up data in English in issues, tests and screenshots, never someone's real page.

Before you ask for a merge:

- [ ] The description opens with what changed and why, and links the issue it closes.
- [ ] The branch is up to date with `main`. GitHub runs no CI on a pull request with conflicts.
- [ ] CI passed on the latest commit, and the description links the tests that cover the change.
- [ ] A visible change shows before and after, in light and dark, and on a phone where layout matters. An interaction has a short animated WebP.
- [ ] That media is on the `pr-media` branch, not `main`; see [Pull requests in AGENTS.md](AGENTS.md#pull-requests).
- [ ] Changed pages are packed again and check with no problems.
- [ ] The description says what you did not verify.
- [ ] A change to a decision in AGENTS.md updates that entry too.
