---
name: explainer
description: Build a visual, interactive HTML page (chart explorer, step-through
  explanation, study page, diagram, comparison, report) as one file that opens
  offline. Use when the user wants something to see and explore rather than read
  as text. Skip plain-text answers, production web apps, and slide decks.
license: MIT
compatibility: Needs Bun 1.4.3 or later, and Google Chrome or Chromium for check.
---
# Explainer

A page makes one subject click in about a minute: the main picture is visible without clicks, every interaction is a what-if, and every decision is shown as its consequences.

Design for this reader and subject. The kit supplies defaults, not a template. Choose the composition, density, typography and colour that clarify the work (`kit looks`, `kit theme`). Follow the user’s or project’s style. Keep contrast, alignment, keyboard access and phone layout intact.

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

**Keep one reading path.** Choose `navigation: plain` for a short page, `sidebar` for a long document, `tabs` for independent questions (especially inline). Tabs use top-level `##` sections. Keep sequences continuous, essential evidence visible, and folds for optional detail. In chat, let the host scroll the page.

**Give controls a purpose.** Let the reader change a value, switch a scenario or take a part away and see the effect immediately. Open on the finding. Keep each control and its result in view together. A still figure is fine when nothing needs changing.

**A decision is its consequences.** For each choice the page asks or reports, draw what happens under each option on one figure, numbers on the marks; where an option was tried, show what came out. "More flexible but more complex" describes; two bars reading 3 ms and 40 ms, with 12 € a month on the faster one, show. Ask on that figure, your recommendation marked.

**Words point at the picture.** Plain headings name the subject. Say what to notice and what follows. Tie numbers to sources or an explicit model. Put an assumption, unknown or caveat beside the claim it changes.

**The subject shapes the page.** Draw it as its field draws it: a control loop is a block diagram with a summing junction and its signs, a circuit a schematic, not a circle of labelled boxes. What moves is drawn live, quickly: the reader sees the end state at once or within seconds. A system is a map, a thing that exists is its photo or drawing, numbers take the chart their claim needs. A page that could be about anything with the nouns swapped is not done.

**Colour needs a reason.** Take it from the subject: its material, its field's conventions, the project's brand. A tinted background is a strong choice, so make it only when the subject clearly calls for it, and look at it in light and dark. An abstract subject has no colour of its own: keep the background neutral and let the figure make the page distinctive.

## Build

The CLI sits next to this file: `bun <this-directory>/cli.ts <command>`, each with `--help`.

1. `kit` lists what a page can use; `kit <name>` documents one, `kit page` the page file. Build from the kit before writing scripts or styles of your own: it already handles dark, phones, keyboard and print. `example/page.mdx` is one finished page, for technique, not a layout to copy.
2. Write `page.mdx` with the `.ts` or `.json` data it imports. Write the first screen, pack it and look at it (step 4) before writing the rest.
3. `pack page.mdx -o page.html` makes the one offline file. `check page.html` opens it in light and dark, desktop and phone, and reports errors, overflow, broken controls and walls of text.
4. `check page.html --shots` saves screenshots. Open the first screens, desktop and phone, then the whole page, and take the minute test as the reader:
   - Does the first screen show the picture, on the phone too, and does the picture say the click sentence before any text is read?
   - Reading down without clicks, is anything needed for the main point hidden? Does every section still show its point, or has the page turned into text after its first figure?
   - After the first what-if (`--do click:<css>`, or `set:<css>=<value>` for a slider, then `--do shot:<css>`), has the picture changed where the eye is?
   - Is each decision's consequence on a figure?

   Then cut every sentence, section and control whose absence loses nothing.

Handed only a packed page to change? `unpack page.html -o <dir>` writes its source back; edit that and `pack` it again. Look over source from someone else first: `pack` runs it. Readers of your page receive its source too, every file it imports whole, unused data and comments included; `pack --no-source` leaves it out.

`--view all` checks every tab and linked View. Notes stay local by default (`reply: false` disables annotations). Hand over the packed file or its link. For inline chat, also preview at the host’s width.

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
| The reader's answers should come back to you | `serve --help` |
| The reader's language is not English | `kit labels`, with `lang` in the frontmatter |
