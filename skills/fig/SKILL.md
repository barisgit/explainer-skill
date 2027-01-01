---
name: fig
description: Build a visual, interactive HTML artifact (a fig) when the user
  says "fig me", or wants something to see, explore, simulate or decide rather
  than read as text (playground, interactive explanation, study lesson, system
  tour, diagram, chart explorer, comparison, decision review). One file that
  opens offline, or a lesson inside an existing app. Skip plain-text answers,
  whole web apps, and slide decks.
license: MIT
compatibility: Needs Bun 1.4.3 or later, and Google Chrome or Chromium for check.
---
# Fig

A fig makes one subject click in about a minute: the main picture is visible without clicks, every interaction is a what-if, and every decision is shown as its consequences.

Design for this reader and subject. The kit supplies defaults, not a template. Choose the composition, density, typography and colour that clarify the work (`fig kit looks`, `fig kit theme`). Follow the user's or project's style. Keep contrast, alignment, keyboard access and phone layout intact.

## Four lines before any page

1. **The click.** The sentence the reader can say after a minute that they could not say before. If you cannot write it yet, read more of the source or ask.
2. **The picture.** The one figure that makes that sentence visible: the subject itself, drawn, with the answer on it.
3. **The what-if.** What the reader asks that picture next. It becomes the first control.
4. **The way through.** The order in which this idea makes sense; it decides the page's form more than the topic does. Ask first what most readers would guess, and whether it is wrong.

| Subject | The picture | The what-if |
|---|---|---|
| Why a café queue explodes | Wait against how busy the barista is | Drag "busy" from 50% to 95% |
| Where a project stands | Its parts as one map, each with its job and state, the blocker in the accent | Pick an open decision's option: the parts it changes are marked |

Ways through, mixed where the idea does:

- **Playground:** one behaviour to feel. The subject under the hand, then why.
- **Build-up:** the whole overwhelms. The simplest case, then the same drawing with one thing added each time.
- **Puzzle:** intuition misleads. The question, a guess, what happens, why.
- **Following one thing:** a route with a cost at each stop, start to end.
- **Worked example:** the method is the point. One case, its numbers carried through.
- **Comparison:** a choice. The cases side by side, then what separates them.
- **Answer, then evidence:** a result to act on.

The reader settles all four: what they already know, and whether they will decide, understand or act. Ask when you cannot tell and it would change the page. The rest is what this reader asks next, one figure an answer; it stops when their questions do.

## What makes it click

**Open where the way through starts.** Someone who came for a result gets it on arrival: a plain title, one sentence and a large figure often suffice. If most readers would guess wrong, ask before telling: title, sentence and figure leave the answer open until they guess. Show a relation: how parts connect, what changes, where options diverge. If a list loses nothing, use a list.

**Open at the reader's altitude.** The first screen uses words they already have; field terms arrive with the figure that shows them. Implementation detail waits in a fold or `View`.

**Figures carry the page, folds do not.** Prose with 15 `<details>` and no figure is not done. Draw the main points first; fold only what some readers need.

**Let the reader play.** What behaves is understood by handling it: drag the part itself, switch the scenario, take a piece away, push it until it breaks, and every view answers at once, in sight of the control. The main figure changes what the page is about: the cause its title names. Leave still what has nothing to try.

**A decision is its consequences.** For each choice the page asks or reports, draw what happens under each option on one figure, numbers on the marks; where an option was tried, show what came out. Bars reading 3 ms and 40 ms, the faster costing 12 € more a month, beat "more flexible but more complex". Ask on that figure, your recommendation marked.

**Words point at the picture.** Plain headings name the subject. Say what to notice and what follows. Tie numbers to sources or an explicit model. Put an assumption, unknown or caveat beside the claim it changes.

**The subject shapes the page.** Draw it as its field draws it: a control loop is a block diagram with a summing junction and its signs, a circuit a schematic, not a circle of labelled boxes. What moves is drawn live, and quickly: the end state shows at once or within seconds. A system is a map, a thing that exists is its photo or drawing, numbers take the chart their claim needs. A page that could be about anything with the nouns swapped is not done.

**Keep one reading path.** Choose `navigation: plain` for a short page, `sidebar` for a long document, `tabs` for independent questions. Tabs use top-level `##` sections. Keep sequences continuous and essential evidence visible.

**Colour needs a reason.** Take it from the subject: its material, its field's conventions, the project's brand. Tint the background only when the subject clearly calls for it, and look at it in light and dark. For an abstract subject keep the background neutral and let the figure make the page distinctive.

**Actions and verdicts read at a glance.** A meaning is a reason for colour: right, wrong and at risk take `--ok`, `--bad` and `--warn` with an icon and a word, never the colour alone. Main actions, secondary ones and resets look different (`.btn.primary`, `.btn`, `.btn.quiet`). Icons (`import { Play } from "kit/icons"`; search with `fig kit icons <word>`) go where they speed recognition, not on everything.

## Build

Run `fig <command>`, or `bunx --bun -p github:barisgit/fig fig <command>` when `fig` is not installed (install once with `bun add -g github:barisgit/fig`). Each command has `--help`.

1. `fig kit` lists what a page can use; `fig kit <name>` documents one, `fig kit page` the page file, `fig kit example` worked examples. The main picture is usually your own component. Take controls, tables, colours and layout from the kit: it already handles dark, phones, keyboard and print.
2. Write `page.mdx` with the `.ts` or `.json` data it imports (`fig dev page.mdx` live-reloads). Write the first screen, pack it and look at it (step 4) before the rest.
3. `fig pack page.mdx -o page.html` builds one offline file. `fig check page.html` opens it in light and dark, desktop and phone, and reports errors, overflow, broken controls and walls of text (`--view all` covers every tab and `View`).
4. `fig check page.html --shots` saves screenshots. Open the first screens, then the whole page, and run the minute test as the reader:
   - Does the first screen's picture, on phone too, say the click, its question or its simplest case before any text is read?
   - Reading down without clicks, is any main point hidden, or did the page turn into text after its first figure?
   - After the first what-if (`--do click:<css>` or `set:<css>=<value>`, then `--do shot:<css>`), did the picture change where the eye is?
   - Is each decision's consequence on a figure?

   Cut every sentence, section and control whose absence loses nothing.
5. When the page teaches and `fig check` is clean, have a second agent that has not seen the plan (or you, afresh, if you cannot start one) open it as the student, work every control, say what it learned, and look for a figure that contradicts the text or a trivial task. Fix, then look once more. One polished page asked which end to streamline while its simulation mostly showed the other; only playing it revealed that.

Leave reader notes on by default (`reply: false` only if asked). Hand over the packed file, or use `fig serve` when answers should come back to you. For inline chat, let the host scroll and preview at its width.

`fig unpack page.html -o <dir>` restores a packed file's source (inspect untrusted source first: `fig pack` executes it; `--no-source` omits it).

## When the page needs more

| When | Read, next to this file |
|---|---|
| The reader must choose, approve or answer | `guide/decision.md` |
| The subject is a whole system, project or codebase | `guide/system.md` |
| Many records of one kind sit behind the story | `guide/records.md` |
| The reader will study, practise or follow steps | `guide/study.md` |
| The subject behaves, moves or has a shape | `guide/interactive.md` |
| It is a signal, circuit, field or control loop | `guide/signals.md` |
| It needs a real simulation (flow, heat, a field) | `guide/simulation.md` |
| The page has a chart | `guide/charts.md` |
| The page has a diagram, map or image | `guide/diagrams.md` |
| The fig lives inside an existing app | `guide/embed.md` |
| The reader's language is not English | `fig kit labels`, with `lang` in the frontmatter |
