# Explainer

Ask your coding agent for an interactive explanation. It writes one HTML file you can open offline, share or print.

[Browse all 12 examples](https://barisgit.github.io/explainer-skill/) · [Install](#install) · [How it works](#how-it-works)

> Explain how a B-tree finds one row in a million. Let me follow a lookup, then show what happens when a page fills up.

<a href="https://barisgit.github.io/explainer-skill/btree-index/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="examples/media/lookup-dark.webp">
  <img width="880" alt="A B-tree lookup follows the right branch to key 71 in three page reads" src="examples/media/lookup-light.webp">
</picture></a>

**[Open the B-tree example](https://barisgit.github.io/explainer-skill/btree-index/)** · [Source](examples/btree-index/page.mdx) · [Original prompt](examples/btree-index/prompt.md)

## Install

```sh
npx skills add barisgit/explainer-skill --global --agent claude-code --agent codex -y
```

Ask your agent to explain a pull request, compare two designs or walk you through a system. The agent needs [Bun](https://bun.sh) 1.4.3 or newer and Chrome or Chromium to check the page. Readers only need a browser.

<details>
<summary>Other agents, project installs and Caplet</summary>

Several agents share one copy in `~/.agents/skills/explainer` and the others get symlinks; add `--copy` to give each agent its own copy. Without `--global` the skill goes into the current project. A local checkout works too: pass its path instead of `barisgit/explainer-skill`.

**Install with Caplet**

```sh
caplet add github:barisgit/explainer-skill --pin v0.26.1 --scope user
```

Caplet needs a ref for GitHub sources. `main` follows the latest commit on each `caplet update`; pin a release tag instead to hold a version.

Caplet copies the skill into `~/.agents/skills/explainer` and records the source in `~/.agents/capabilities.yml`. For one project, run `caplet init` in it, then `caplet add <source> --scope project`. A local checkout works too: `caplet add <path> --scope user`.

Claude Code loads a separate plugin. If Caplet 0.1 leaves it unregistered ([#356](https://github.com/barisgit/explainer-skill/issues/356)), run:

```sh
claude plugin marketplace add ~/.claude/.acf/marketplace --scope user
claude plugin install explainer@acf-user --scope user
```

For a Caplet project install, run both Claude commands from the project root with `--scope local` so the path stays out of shared settings. Use `./.claude/.acf/marketplace` and the marketplace name printed by the first command instead of `acf-user`.

Use one installer per machine: both write `~/.agents/skills/explainer`, and Caplet does not warn when another source already emits a skill of the same name. `bun ~/.agents/skills/explainer/cli.ts kit` checks an installed copy.

</details>

<details>
<summary>Update and uninstall</summary>

```sh
npx skills update explainer --global                                     # GitHub source
npx skills add <path> --global --agent claude-code --agent codex -y      # local checkout: add again
caplet update explainer --scope user                                    # re-reads the source and applies

npx skills remove explainer --global -y
caplet remove explainer --scope user && caplet apply --scope user
```

`npx skills update` cannot check a local path, and plain `caplet apply` reuses the snapshot of a local source, so use the commands above after changing a checkout.

If Claude Code still has the old user plugin after a Caplet update, run `claude plugin marketplace update acf-user` then `claude plugin update explainer@acf-user --scope user`. Restart Claude Code to load the new version.

</details>

## Examples

<table>
<tr>
<td width="50%" valign="top">
<a href="https://barisgit.github.io/explainer-skill/fourier-series/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="examples/media/fourier-series-figure-dark.webp">
  <img alt="Five sine terms overshoot the square wave at its jump" src="examples/media/fourier-series-figure-light.webp">
</picture></a>
<br><a href="https://barisgit.github.io/explainer-skill/fourier-series/"><b>The Gibbs overshoot</b></a><br>Add sine waves to sharpen a square wave.
</td>
<td width="50%" valign="top">
<a href="https://barisgit.github.io/explainer-skill/transmission-line/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="examples/media/transmission-line-figure-dark.webp">
  <img alt="An inverted pulse travels back along a shorted cable" src="examples/media/transmission-line-figure-light.webp">
</picture></a>
<br><a href="https://barisgit.github.io/explainer-skill/transmission-line/"><b>Reflected pulses</b></a><br>Change the load at the end of a cable.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://barisgit.github.io/explainer-skill/node-modules/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="examples/media/node-modules-figure-dark.webp">
  <img alt="A treemap of installed packages by size" src="examples/media/node-modules-figure-light.webp">
</picture></a>
<br><a href="https://barisgit.github.io/explainer-skill/node-modules/"><b>Inside node_modules</b></a><br>Find out which packages take up the most space.
</td>
<td width="50%" valign="top">
<a href="https://barisgit.github.io/explainer-skill/saas-database/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="examples/media/saas-database-figure-dark.webp">
  <img alt="Four database options against five requirements" src="examples/media/saas-database-figure-light.webp">
</picture></a>
<br><a href="https://barisgit.github.io/explainer-skill/saas-database/"><b>Choosing a database</b></a><br>Set your requirements and compare four options.
</td>
</tr>
</table>

[All 12 examples](https://barisgit.github.io/explainer-skill/) · [Page sources and prompts](https://github.com/barisgit/explainer-skill/tree/main/examples)

## What readers can do

Expand a diagram or chart to inspect it, wrap or copy a code listing, or select a passage to leave a local note. Sending requires a destination (the CLI's `serve`, or a `replyTo` URL in the frontmatter) and an explicit click.

Use a slider to change a graph, step through a diagram or follow a code change from prose to diff. A page can be one continuous explanation, a guide with a sidebar, or a few chapters with tabs.

## How it works

The agent reads [`SKILL.md`](skills/explainer/SKILL.md) and drives a small CLI, run as `bun <skill directory>/cli.ts`:

1. **Write** `page.mdx`: Markdown prose, the kit's components and the `.ts` or `.json` data it imports. `kit` lists what is available and `kit <name>` documents one; [`SKILL.md`](skills/explainer/SKILL.md) says what a page is for, and [`guide/`](skills/explainer/guide) holds a short file per kind of page.
2. **Pack**: `pack page.mdx -o out.html` renders the page to static HTML, draws charts, diagrams, circuits, formulas and code colours into it, and inlines the fonts, local images and only the kit scripts the page uses, so the result is one offline file. The file carries the page's source too: `unpack out.html -o <dir>` gives `page.mdx` and its imports back to whoever is asked to change it. Readers receive those files whole, unused data and comments included; `--no-source` leaves them out.
3. **Check**: `check out.html` opens it in headless Chrome in light and dark at 1440 and 390 px wide, scrolls it and samples kit controls from fresh states, reports errors, network use, broken local links, clipping and overflow. Add `--shots` for screenshots, or `--do shot:<css>` for one element. `--do` runs the clicks, drags, hovers, keys and field values you name instead, and `--do reply` prints the reply the page would send.

A diagram whose parts light up from the text, for illustration:

````mdx
```mermaid
flowchart TD
  req["Request"] --> cache["Cache"] --> db["Database"]
```

1. <span data-ref="req">A request</span> arrives.
2. <span data-ref="cache">The cache</span> misses.
3. <span data-ref="db">The database</span> answers.
````

## What a page can use

| Write | Get |
|---|---|
| `Plot` | Line, stem and bar plots as SVG with no chart library: names and values on the marks, one accent with hollow and hatch states, labelled reference markers, filled and annotated areas |
| `Chart` | ECharts in the page theme: treemap, sankey, heatmap, zoom, click-to-drill; about 0.4 MB compressed, only on pages that use it |
| `Explore`, `Controls` | A slider, choice or toggle over a plot, chart, readout or the page's own parts; `axis: true` makes a choice the plot's columns; one set of controls can drive figures in several sections |
| `Stepper` | Back, Next, a count and arrow keys over HTML, hand-built SVG or Mermaid parts; scrubber from five steps by default; opt-in Play |
| `Sim` | A live canvas figure with knobs to drag, sliders under it and Play when it moves in time |
| `View` | Drill-down views inside the one file, with Back, breadcrumbs, previous and next, and a contents rail |
| `Records` | One collection as a grouped tree, sortable table or board, with search, facets, subtotals and an answer per row |
| `Question` | Choices, the rows of a comparison table, a self-check or a written answer, with a recommendation and a note; answers join the reply |
| `Recall`, `Term` | A reminder of a term that opens under it, inside the sentence |
| `Table` | A fixed comparison computed from data; a Markdown table gets the same look |
| ```` ```mermaid ```` | Flowchart, state, sequence, class, ER and xychart drawn at pack time, with number tags the text can point at |
| ```` ```schematic ```` | A circuit from a netlist: the wiring stated is the wiring drawn |
| ```` ```ts ````, ```` ```diff-ts ```` … | Code coloured at pack time, with marks that link to the prose |
| `$…$` | TeX drawn as MathML, no script |
| `data-ref` | Prose, table rows, diagram parts and marked code that share a name light up together; `.beside` keeps a figure in view while its text scrolls |
| Frontmatter | `navigation: plain`, `sidebar` or `tabs` for a continuous page, contents rail or independent chapters, `look: quiet` for warm paper or `look: ./look.css` for your own styles, `reply: false` to turn off local notes, `lang` and `labels` for a page in another language |

Pages follow the system's light or dark setting. A `.tsx` component whose first line is `"use client"` covers behaviour no component does. The skill ships two examples: a decision page, [`skills/explainer/example/`](skills/explainer/example/page.mdx), and a system tour, [`skills/explainer/example/tour/`](skills/explainer/example/tour/page.mdx).

## Development

```sh
bun install               # dev tools and the git hook
bun run ci                # typecheck, lint (Biome), tests and stories; what GitHub Actions runs
bun run media             # regenerates the README media from examples/ (Chrome, ffmpeg with libwebp_anim)
bun run verify:install    # before a release: installs with both installers into a temp HOME (network, Chrome)
```

`bun run media` needs the packed gallery (`examples/index.html`), all twelve packed `examples/<name>/index.html` pages, Chrome or Chromium (`CHROME=/path` overrides discovery), and ffmpeg on PATH with both `libwebp` and `libwebp_anim` encoders (`ffmpeg -encoders | grep webp`). Keep the machine awake while recording. Use `bun run media readme` for just the B-tree animation and four figures above. A full run also rebuilds the `hero` montage, opening cards and interaction clips. Pass `hero` or example names to rebuild those selectively. `--keep` retains the captured frames for inspection.

Layout, decisions and limits are in [AGENTS.md](AGENTS.md). The examples are published from `examples/` by `.github/workflows/pages.yml`.

## Credits

- [visual-explainer](https://github.com/nicobailon/visual-explainer) by Nico Bailon (MIT): the look and the reply flow.
- [Apache ECharts](https://echarts.apache.org) (Apache-2.0), bundled in the kit.
- [pele](https://github.com/kepano/pele) by kepano (MIT): the Mermaid renderer `pack` uses, not shipped in pages.
- [Preact](https://preactjs.com) and preact-render-to-string (MIT): the components and their hydration; [MDX](https://mdxjs.com) (MIT) with its unified, remark and micromark packages (MIT, one ISC), used by `pack`, not shipped in pages.
- [Temml](https://temml.org) by Ron Kok (MIT) with remark-math, micromark-extension-math and mdast-util-math (MIT): TeX to MathML in `pack`; `temml.woff2` is from the KaTeX fonts (MIT, Khan Academy).
- [TanStack Table](https://tanstack.com/table) by Tanner Linsley (MIT), with TanStack Store (MIT): the sorting, filtering, grouping and facets of `Records`.
- [refractor](https://github.com/wooorm/refractor) by Titus Wormer with [Prism](https://prismjs.com)'s grammars by Lea Verou and others (MIT), and the hast packages it uses (MIT): code fence colours in `pack`, not shipped in pages.
- [Geist and Geist Mono](https://vercel.com/font) by Vercel, [Barlow Condensed](https://github.com/jpt/barlow) by The Barlow Project Authors and [STIX Two Text](skills/explainer/kit/licenses/stix-two-text.txt) by The STIX Fonts Project Authors (SIL OFL 1.1).

Licence texts are in `skills/explainer/kit/licenses/`. The examples cite their own sources; the electricity data is from [Our World in Data](https://github.com/owid/energy-data) and [Energy-Charts](https://energy-charts.info) (Fraunhofer ISE, CC BY 4.0).

## Licence

MIT, see [LICENSE](LICENSE). A copy sits in `skills/explainer/` so installed copies carry it.
