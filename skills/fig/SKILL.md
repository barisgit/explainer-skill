---
name: fig
description: Build a visual, interactive HTML artifact (a fig) when the user
  says "fig me", or wants something to see, explore, simulate or decide rather
  than read as text (interactive explanation, study lesson, system tour,
  diagram, chart explorer, comparison, decision review). One file that opens
  offline, or a lesson inside an existing app. Skip plain-text answers, whole
  web apps, and slide decks.
license: MIT
compatibility: Needs Bun 1.4.3 or later, and Google Chrome or Chromium for check.
---
# Fig

A fig makes one subject click in about a minute: the main picture is visible without clicks, every interaction is a what-if, and every decision is shown as its consequences.

Design for this reader and subject. The kit supplies defaults, not a template. Choose the composition, density, typography and colour that clarify the work (`fig kit looks`, `fig kit theme`). Follow the user's or project's style. Keep contrast, alignment, keyboard access and phone layout intact.

## Three lines before any page

1. **The click.** The sentence the reader can say after a minute that they could not say before. If you cannot write it yet, read more of the source or ask.
2. **The picture.** The one figure that makes that sentence visible: the subject itself, drawn, with the answer on it.
3. **The what-if.** What the reader asks that picture next. It becomes the first control.

Illustrative:

| Subject | The picture | The what-if |
|---|---|---|
| Why a café queue explodes | Wait against how busy the barista is | Drag "busy" from 50% to 95% |
| Where a project stands | Its parts as one map, each with its job and state, the blocker in the accent | Pick an open decision's option: the parts it changes are marked |
| Cache or no cache | Response time under both, side by side, the cost on each | Raise the traffic until one option breaks |
| A pendulum's period | The pendulum, swinging | Drag the bob along its string |

The reader settles all three: what they already know, and whether they will decide, understand or act. Ask when you cannot tell and it would change the page. The rest of the page is what this reader asks next, in their order, one figure an answer; it stops when their questions do.

## What makes it click

**Show the answer on arrival.** A plain title, one sentence and a large figure often suffice. Show a relation: how parts connect, what changes over time, where two options diverge. Give the evidence more space than the framing. If a list loses nothing, use a list.

**Open at the reader's altitude.** The first screen uses words they already have; field terms arrive with the figure that shows them. Implementation detail waits in a fold or `View`.

**Figures carry the page, folds do not.** Prose with 15 `<details>` and no diagram, plot, schematic or live figure is not done. Draw the main points first; fold only what some readers need.

**Vary the form with the subject.** A simulator on top is one form of many: ask for a guess first when intuition misleads, build up one part at a time when the whole overwhelms, work an example when the method is the point, or use a still figure when nothing needs changing.

**Give controls a purpose.** Let the reader change a value, switch a scenario or remove a part and see the effect immediately. Open on the finding; keep each control and its result in view together.

**A decision is its consequences.** For each choice the page asks or reports, draw what happens under each option on one figure, numbers on the marks; where an option was tried, show what came out. "More flexible but more complex" describes; two bars reading 3 ms and 40 ms, with 12 € a month on the faster one, show. Ask on that figure, your recommendation marked.

**Words point at the picture.** Plain headings name the subject. Say what to notice and what follows. Tie numbers to sources or an explicit model. Put an assumption, unknown or caveat beside the claim it changes.

**The subject shapes the page.** Draw it as its field draws it: a control loop is a block diagram with a summing junction and its signs, a circuit a schematic, not a circle of labelled boxes. What moves is drawn live, and quickly: the end state shows at once or within seconds. A system is a map, a thing that exists is its photo or drawing, numbers take the chart their claim needs. A page that could be about anything with the nouns swapped is not done.

**Keep one reading path.** Choose `navigation: plain` for a short page, `sidebar` for a long document, `tabs` for independent questions (especially inline). Tabs use top-level `##` sections. Keep sequences continuous and essential evidence visible. In chat, let the host scroll the page.

**Colour needs a reason.** Take it from the subject: its material, its field's conventions, the project's brand. A tinted background is a strong choice, so make it only when the subject clearly calls for it, and look at it in light and dark. An abstract subject has no colour of its own: keep the background neutral and let the figure make the page distinctive.

## Build

Run `fig <command>`, or `bunx --bun -p github:barisgit/explainer-skill fig <command>` when `fig` is not installed (or install once with `bun add -g github:barisgit/explainer-skill`). Each command has `--help`.

1. `fig kit` lists what a page can use; `fig kit <name>` documents one, `fig kit page` the page file, `fig kit example` worked examples. Build from the kit before writing scripts or styles of your own: it already handles dark, phones, keyboard and print.
2. Write `page.mdx` with the `.ts` or `.json` data it imports (`fig dev page.mdx` live-reloads while iterating). Write the first screen, pack it and look at it (step 4) before writing the rest.
3. `fig pack page.mdx -o page.html` builds one offline file. `fig check page.html` opens it in light and dark, desktop and phone, and reports errors, overflow, broken controls and walls of text (`--view all` covers every tab and `View`).
4. `fig check page.html --shots` saves screenshots. Open the first screens (desktop and phone), then the whole page, and run the minute test as the reader:
   - Does the first screen show the picture on phone too, stating the click (or setting up the guess) before any text is read?
   - Reading down without clicks, is any main point hidden, or did the page turn into text after its first figure?
   - After the first what-if (`--do click:<css>` or `set:<css>=<value>`, then `--do shot:<css>`), did the picture change where the eye is?
   - Is each decision's consequence on a figure?

   Cut every sentence, section and control whose absence loses nothing.

Leave reader notes on by default (`reply: false` only if asked). Hand over the packed file, or use `fig serve` (one file, several files, or a directory) when answers should come back to you. For inline chat, preview at the host's width.

Need to edit a packed file? `fig unpack page.html -o <dir>` restores its source (inspect untrusted source first: `fig pack` executes it; `--no-source` omits embedded source).

## When the page needs more

| When | Read, next to this file or from the CLI |
|---|---|
| The reader must choose, approve or answer | `guide/decision.md` |
| The subject is a whole system, project or codebase | `guide/system.md` |
| Many records of one kind sit behind the story (tasks, costs, findings) | `guide/records.md` |
| The reader will study, practise or follow steps | `guide/study.md` |
| The page has a chart | `guide/charts.md` |
| The page has a diagram, map or image | `guide/diagrams.md` |
| The subject moves or has a shape | `guide/live.md` |
| The fig lives inside an existing app | `guide/embed.md` |
| The reader's language is not English | `fig kit labels`, with `lang` in the frontmatter |
