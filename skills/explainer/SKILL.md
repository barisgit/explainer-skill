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

The aim is the most understanding for the least effort and time, with some fun in it: the fun of working the thing, never decoration (banners, kickers, metric-card strips, panels, a marketing tone). Everything below is a default: guidance from the user, the project or another loaded skill wins.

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

**The picture comes first, whole.** The first screen is a plain title naming the subject, one sentence with the finding, and the picture, large. A picture shows a relation: how parts connect, how one quantity depends on another, what changes over time. When a list of words could replace it and lose nothing (a grid of status marks, a table of counts or dates, boxes repeating the headings), it is reference, not a picture; the same goes for every figure further down. Emphasis comes from size and placement, not from panels or taglines.

**The reader scrolls; nobody clicks to read.** Everything needed to understand shows by scrolling. Views, folds, steppers and trees hold what most readers never open; what understanding depends on stays on the main path. Illustrative: a system of eight parts is one map with each part's job written on it and sections for the two that matter, not eight views. A stepper of eight steps is eight clicks; the same figure with numbered parts, or in `.scrolly`, needs none.

**A click is a what-if.** A control earns its place by changing the picture at once to answer a question the reader has: drag a value, switch a scenario, take a part away. One question a figure, so usually one control, on the thing itself or right beside it, where the eye already is, so the control and what it changes stay in one view: beside the picture or above a tall one; a live figure's sliders right under its capped canvas are fine. It opens on the state that shows the finding. No question, no control: a still figure is fine.

**A decision is its consequences.** For each choice the page asks or reports, draw what happens under each option on one figure, numbers on the marks; where an option was tried, show what came out. "More flexible but more complex" describes; two bars reading 3 ms and 40 ms, with 12 € a month on the faster one, show. Ask on that figure, your recommendation marked.

**Words point at the picture.** A few sentences a section: what to see, what follows from it. Headings name their subject in a few words; no subtitles, kickers, intros or notes on how the page was made. A source, assumption or caveat is one line beside the claim it changes, never a closing block. Every number comes from the source or from a model named beside it. Unknown stays unknown: said at the claim it weakens when the reader would act on it, otherwise left out.

**The subject shapes the page.** Draw it as its field draws it: a control loop is a block diagram with a summing junction and its signs, a circuit a schematic, not a circle of labelled boxes. What moves is drawn live, quickly: the reader sees the end state at once or within seconds. A system is a map, a thing that exists is its photo or drawing, numbers take the chart their claim needs. Take the accent from the subject. A page that could be about anything with the nouns swapped is not done.

## Build

The CLI sits next to this file: `bun <this-directory>/cli.ts <command>`, each with `--help`.

1. `kit` lists what a page can use; `kit <name>` documents one, `kit page` the page file. Build from the kit before writing scripts or styles of your own: it already handles dark, phones, keyboard and print. `example/page.mdx` is one finished page, for technique, not a layout to copy.
2. Write `page.mdx` with the `.ts` or `.json` data it imports. Write the first screen, pack it and look at it (step 4) before writing the rest.
3. `pack page.mdx -o page.html` makes the one offline file. `check page.html` opens it in light and dark, desktop and phone, and reports errors, overflow, broken controls and walls of text.
4. `check page.html --shots` saves screenshots. Open the first screens, desktop and phone, then the whole page, and take the minute test as the reader:
   - Does the first screen show the picture, on the phone too, and does the picture say the click sentence before any text is read?
   - Reading down with no clicks, is anything hidden that understanding needs? Does every section still show its point, or has the page turned into text after its first figure?
   - After the first what-if (`--do click:<css>`, or `set:<css>=<value>` for a slider, then `--do shot:<css>`), has the picture changed where the eye is?
   - Is each decision's consequence on a figure?

   Then cut every sentence, section and control whose absence loses nothing.

Hand over the packed file or its link, not an embed in a host's inline frame: the page assumes a browser window.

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
