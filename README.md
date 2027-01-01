# Fig

Interactive explanations, simulations, study pages and decision reviews, each built as one HTML file that opens offline, or embedded live inside your own app.

[Docs](https://barisgit.github.io/fig/docs/) · [Browse all 12 examples](https://barisgit.github.io/fig/) · [Install](#install) · [Embed SDK](#embedding-in-an-app) · [Contributing](CONTRIBUTING.md)

> Explain how a B-tree finds one row in a million. Let me follow a lookup, then show what happens when a page fills up.

<a href="https://barisgit.github.io/fig/btree-index/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="examples/media/lookup-dark.webp">
  <img width="880" alt="A B-tree lookup follows the right branch to key 71 in three page reads" src="examples/media/lookup-light.webp">
</picture></a>

**[Open the B-tree example](https://barisgit.github.io/fig/btree-index/)** · [Source](examples/btree-index/page.mdx) · [Original prompt](examples/btree-index/prompt.md)

## Install

Fig has two parts: a skill that tells your coding agent how to design a page, and the `fig` CLI that builds and checks it. Both need [Bun](https://bun.sh) 1.4.3 or newer, and `fig check` needs Chrome or Chromium. Readers only need a browser.

**Agent skill**

```sh
npx skills add barisgit/fig --skill fig --global --agent claude-code --agent codex -y
```

Then say "fig me" and what you want to see: a pull request, two designs side by side, how a system works. The skill runs the CLI through `bunx` when `fig` is not installed.

**CLI**

```sh
bun add -g github:barisgit/fig
fig --help
```

To run a command without installing: `bunx --bun -p github:barisgit/fig fig <command>`.

<details>
<summary>Other agents, project installs and Caplet</summary>

Several agents share one copy in `~/.agents/skills/fig` and the others get symlinks; add `--copy` to give each agent its own copy. Without `--global` the skill goes into the current project. A local checkout works too: pass its path instead of `barisgit/fig`.

The repository also holds the skill under its old name, `explainer` ([`skills/explainer/`](skills/explainer/SKILL.md)). `--skill fig` leaves it out.

**Install with Caplet**

```sh
caplet add github:barisgit/fig@fig --pin v0.28.0 --scope user
```

`main` follows the latest commit on each `caplet update`; pin a release tag (`v0.28.0` or newer) to hold a version.

Caplet copies the skill into `~/.agents/skills/fig` and records the source in `~/.agents/capabilities.yml`. For one project, run `caplet init` in it, then the same command with `--scope project`.

Claude Code loads a separate plugin. If Caplet 0.1 leaves it unregistered ([#356](https://github.com/barisgit/fig/issues/356)), run:

```sh
claude plugin marketplace add ~/.claude/.acf/marketplace --scope user
claude plugin install fig@acf-user --scope user
```

For a Caplet project install, run both Claude commands from the project root with `--scope local` so the path stays out of shared settings. Use `./.claude/.acf/marketplace` and the marketplace name printed by the first command instead of `acf-user`.

Use one installer per machine: both write `~/.agents/skills/fig`, and Caplet does not warn when another source already emits a skill of the same name.

</details>

<details>
<summary>Update and uninstall</summary>

```sh
bun update -g fig                                                        # CLI
npx skills update fig --global                                           # skill, GitHub source
npx skills add <path> --skill fig --global --agent claude-code --agent codex -y   # local checkout: add again
caplet update fig --scope user                                           # re-reads the source and applies

bun remove -g fig
npx skills remove fig --global -y
caplet remove fig --scope user
```

Coming from `explainer`: remove it with the same commands under that name, then install `fig`.

`npx skills update` cannot check a local path, so add the checkout again after changing it.

If Claude Code still has the old user plugin after a Caplet update, run `claude plugin marketplace update acf-user` then `claude plugin update fig@acf-user --scope user`. Restart Claude Code to load the new version.

</details>

## Examples

<table>
<tr>
<td width="50%" valign="top">
<a href="https://barisgit.github.io/fig/fourier-series/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="examples/media/fourier-series-figure-dark.webp">
  <img alt="Five sine terms overshoot the square wave at its jump" src="examples/media/fourier-series-figure-light.webp">
</picture></a>
<br><a href="https://barisgit.github.io/fig/fourier-series/"><b>The Gibbs overshoot</b></a><br>Add sine waves to sharpen a square wave.
</td>
<td width="50%" valign="top">
<a href="https://barisgit.github.io/fig/transmission-line/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="examples/media/transmission-line-figure-dark.webp">
  <img alt="An inverted pulse travels back along a shorted cable" src="examples/media/transmission-line-figure-light.webp">
</picture></a>
<br><a href="https://barisgit.github.io/fig/transmission-line/"><b>Reflected pulses</b></a><br>Change the load at the end of a cable.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://barisgit.github.io/fig/node-modules/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="examples/media/node-modules-figure-dark.webp">
  <img alt="A treemap of installed packages by size" src="examples/media/node-modules-figure-light.webp">
</picture></a>
<br><a href="https://barisgit.github.io/fig/node-modules/"><b>Inside node_modules</b></a><br>Find out which packages take up the most space.
</td>
<td width="50%" valign="top">
<a href="https://barisgit.github.io/fig/saas-database/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="examples/media/saas-database-figure-dark.webp">
  <img alt="Four database options against five requirements" src="examples/media/saas-database-figure-light.webp">
</picture></a>
<br><a href="https://barisgit.github.io/fig/saas-database/"><b>Choosing a database</b></a><br>Set your requirements and compare four options.
</td>
</tr>
</table>

[All 12 examples](https://barisgit.github.io/fig/) · [Page sources and prompts](https://github.com/barisgit/fig/tree/main/examples)

## What readers can do

Expand a diagram or chart to inspect it, wrap or copy a code listing, or select a passage to leave a local note. Sending requires a destination (the CLI's `serve`, or a `replyTo` URL in the frontmatter) and an explicit click.

Use a slider to change a graph, step through a diagram or follow a code change from prose to diff. A page can be one continuous explanation, a guide with a sidebar, or a few chapters with tabs.

## How it works

A page is `page.mdx`: Markdown, the kit's components, and the `.ts` or `.json` data it imports. The agent reads [`SKILL.md`](skills/fig/SKILL.md), with a short file per kind of page in [`guide/`](skills/fig/guide), and drives the CLI. You can write a page by hand with the same commands.

```sh
fig kit                          # what a page can use; fig kit <name> documents one
fig dev page.mdx                 # live preview: reloads on each change, writes no file
fig pack page.mdx -o out.html    # one offline HTML file
fig check out.html               # opens it in headless Chrome and reports problems
fig serve out.html               # serves it and collects readers' replies
fig unpack out.html -o src       # gives the page's source back
```

- **`kit`** also has `kit leaves` (the smaller components the others are built from), `kit example` (a [decision page](skills/explainer/example/page.mdx) and a [system tour](skills/explainer/example/tour/page.mdx) to read) and `kit types > tsconfig.json`, which lets `bun --check` typecheck a page's own components.
- **`pack`** renders the page to static HTML, draws diagrams, circuits, formulas, code colours and most charts into it, and inlines the fonts, local images and only the kit scripts the page uses. It fails on any network dependency. `--embed` packs for a host app, and `--embed --chrome bare` also leaves out the masthead, contents rail and reader bar.
- **`check`** opens the page in light and dark at 1440 and 390 px wide, scrolls it, samples its controls, and reports errors, network use, broken local links and overflow. `--shots` saves screenshots; `--do` runs the clicks, drags and keys you name.
- **`serve`** adds Send to the reply dialog, prints each reply and keeps it as `.md` and `.json`. Given a directory or several files, it serves every page behind one index. It listens on this machine only unless you pass `--host`.
- **`unpack`** works because a packed file carries its source. Readers receive those files whole, unused data and comments included; `pack --no-source` leaves them out. Look over a stranger's source before you pack it, since `pack` runs its code.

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

## Embedding in an app

`@fig/core` packs a page from Bun, and `@fig/embed` shows it in the browser: an iframe as tall as its content, in the host's colours, with the reader's answers as events.

```ts
// Server or agent loop (Bun — no caller-managed files required; uses an internal self-cleaning temp dir)
import { checkHtml, packSource } from "@fig/core";

const { html } = await packSource(mdxString, {
  embed: true,
  chrome: "bare",
  files: { "./model.ts": modelCode },
});
const { ok, problems } = await checkHtml(html, { quick: true });
```

```ts
// Browser (isolated iframe)
import { mountFig } from "@fig/embed";

const fig = mountFig(container, { html }, { // or { url: "/lesson.html" }
  id: "lesson-queues", // keeps saved answers apart when you mount html
  scheme: "dark",
  tokens: { "--accent": "#2563eb" },
  onAnswer: ({ name, value, correct }) => saveAnswer(name, value, correct),
  onReply: ({ markdown }) => saveReply(markdown),
});

fig.setScheme("light");
fig.destroy();
```

For one trusted MDX lesson in the app's own DOM, use `pack(path, { inline: true })` or `packSource(mdx, { inline: true, files })`. Serve the returned `module` as JavaScript; it contains the `html`, `css` and runtime. In the browser, `const { mount } = await import("/lesson.js")`, then `const lesson = mount(container, { scheme, tokens, answers, onAnswer })`. Text selection crosses the app heading, and figures can fill the container. Query `lesson.root`, and call `lesson.destroy()` before switching. [Inline example and limits](skills/fig/guide/embed.md).

Or mount individual kit components directly inside a Preact app with no `pack()` and no iframe, CSS scoped to `.fig-scope`:

```tsx
import { FigScope, Plot, Question, Stepper } from "@fig/core/live";
import "@fig/core/live.css";

<FigScope scheme="dark" tokens={{ "--accent": "#2563eb" }} onAnswer={saveAnswer}>
  <Plot label="Wait time" option={option} />
  <Question name="unit" legend="Which one is energy?" answer="kWh" options={["kW", "kWh"]}>
    Kilowatt-hours measure energy; kilowatts measure power.
  </Question>
</FigScope>;
```

A page given as `html` runs with your app's origin. Pass `sandbox: "allow-scripts"` for a page you did not make; it then keeps no answers.

- `@fig/core/render` draws single pieces as markup: `renderSchematic`, `renderMermaid`, `renderMath` and `highlightCode`.
- `@fig/embed/reply` has `replyHandler`, a web-standard `Request` to `Response` handler that serves pages and takes replies over storage you provide.

The packages are not on npm yet. Add them from a checkout of this repository:

```sh
bun add ../fig/packages/core ../fig/packages/embed
```

The [docs](https://barisgit.github.io/fig/docs/) have the full API.

## What a page can use

`fig kit` prints this list with sizes, and `fig kit <name>` documents one entry.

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

Pages open in the system's light or dark setting, and the reader can switch. A `.tsx` component whose first line is `"use client"` covers behaviour no component does. `fig kit example` lists two worked pages, and `fig kit example decision` prints one.

## Development

```sh
bun install       # dev tools, workspace links and the git hook
bun run ci        # typecheck, lint, tests and stories; what GitHub Actions runs
bun run stories   # packs, checks and measures the component stories
bun run media     # regenerates the images above from examples/
```

[CONTRIBUTING.md](CONTRIBUTING.md) covers setup, layout and pull requests. [AGENTS.md](AGENTS.md) records the design decisions and limits. The site is published from `examples/` by [`pages.yml`](.github/workflows/pages.yml).

## Credits

- [visual-explainer](https://github.com/nicobailon/visual-explainer) by Nico Bailon (MIT): the look and the reply flow.
- [Apache ECharts](https://echarts.apache.org) (Apache-2.0), bundled in the kit.
- [pele](https://github.com/kepano/pele) by kepano (MIT): the Mermaid renderer `pack` uses, not shipped in pages.
- [Preact](https://preactjs.com) and preact-render-to-string (MIT): the components and their hydration; [MDX](https://mdxjs.com) (MIT) with its unified, remark and micromark packages (MIT, one ISC), used by `pack`, not shipped in pages.
- [Temml](https://temml.org) by Ron Kok (MIT) with remark-math, micromark-extension-math and mdast-util-math (MIT): TeX to MathML in `pack`; `temml.woff2` is from the KaTeX fonts (MIT, Khan Academy).
- [TanStack Table](https://tanstack.com/table) by Tanner Linsley (MIT), with TanStack Store (MIT): the sorting, filtering, grouping and facets of `Records`.
- [refractor](https://github.com/wooorm/refractor) by Titus Wormer with [Prism](https://prismjs.com)'s grammars by Lea Verou and others (MIT), and the hast packages it uses (MIT): code fence colours in `pack`, not shipped in pages.
- [Lucide](https://lucide.dev) by Lucide Icons and Contributors (ISC), with the drawings it keeps from [Feather](https://feathericons.com) by Cole Bemis (MIT): the icons of `kit/icons` and the kit's controls.
- [Geist and Geist Mono](https://vercel.com/font) by Vercel, [Barlow Condensed](https://github.com/jpt/barlow) by The Barlow Project Authors and [STIX Two Text](packages/core/kit/licenses/stix-two-text.txt) by The STIX Fonts Project Authors (SIL OFL 1.1).

Licence texts are in `packages/core/kit/licenses/`. The examples cite their own sources; the electricity data is from [Our World in Data](https://github.com/owid/energy-data) and [Energy-Charts](https://energy-charts.info) (Fraunhofer ISE, CC BY 4.0).

## Licence

MIT, see [LICENSE](LICENSE). A copy sits in [`skills/fig/LICENSE`](skills/fig/LICENSE) so installed copies carry it. The licences of bundled code and fonts are in [`packages/core/kit/licenses/`](packages/core/kit/licenses).
