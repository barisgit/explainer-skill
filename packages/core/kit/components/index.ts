/* page: how an .mdx page is written. It imports the kit's components from "kit": import { Chart, View } from "kit".
   Frontmatter: title (default: the text of the #), lang (default en), labels (the kit's own texts, English unless set: kit labels
   prints them all to translate and paste here; pack warns when lang is not English and they are missing), reply: false (disable notes,
   not answers; notes are local by default), reply: true (keep a Reply bar even before the first note), replyTo (the URL
   serve prints; adds Send alongside Copy, never sends automatically), navigation: plain (no contents), sidebar (contents rail) or tabs (parallel sections).
   Omit it for a rail only with two or more View names. Legacy contents: true means sidebar; use just one key.
   A page with a rail, tabs or Views has a search over all of it, closed folds and other views included (kit search).
   scheme: light or dark (sets the initial choice; else the page follows the system),
   display: condensed (poster capitals for the # and ##: kit display), look: quiet, blueprint, book or instrument (warm paper,
   machines and circuits, mathematics, figures the reader operates), or your own stylesheet beside the page, look: ./look.css (kit looks).
   The # is the masthead, the title naming what the page covers; paragraphs under it are body text. Each ##
   starts a section. With navigation: tabs, two or more such overview sections become tabs. Keep the shared opening brief;
   the first section opens on load, links open the section they name and print shows them all. For a short tab or rail label use
   <h2 data-nav="Price">The price is 40 €</h2>. A ### in a section is a topic indented under it in the rail (data-nav works there
   too), so a long page groups its rail by ## chapters. A <section> you write
   yourself (class="band", say) is kept as written. A Markdown table is a table.compare: its first column names the rows, a
   right-aligned column (---:) is numeric (class="num"); on a phone a table of two columns stacks each name over its value
   (data-stack), and a wider one that does not fit scrolls sideways, its first column staying in view.
   Computed destinations use <a href={...}>; braces in Markdown destinations fail pack. Destinations with spaces use angle brackets, [design](<docs/My Design Doc.md>), or %20. pack and check warn
   when link syntax stays literal outside code; use backticks or <code> for intentional examples. check treats missing #targets
   as problems and missing relative files as warnings: distribute those files beside the exported HTML. External links are not fetched.
   Data and styles are imported files: import plan from "./plan.json", import { rows } from "./data.ts", import "./page.css".
   For an action, import { Play } from "kit/icons" (kit icons); for a result, <Verdict state="right" /> (kit Verdict).
   An imported image or font is a data: URL pack embeds: import icon from "./icon.svg", then <img src={icon} />. Client code must
   import the files it shows: pack fails on a file path written in it, in its props or in a filled view's records, since the
   browser would load that file later, from beside the page. An SVG file a client component draws keeps its own colours in dark.
   A long page can be split into parts: import Intro from "./parts/intro.mdx", then <Intro /> on a line of its own (no props) is
   laid out as if its text were written there; its imports join the page's, so one name must mean one thing in every part.
   Component names start with a capital letter: MDX writes <s10_Mean /> as an HTML element, so pack fails on one that names an import.
   Your own components live in .tsx files next to the page; they import kit components from "kit" and hooks from "preact/hooks".
   To typecheck the page's own .ts and .tsx files, run kit types > tsconfig.json beside the page, then bun --check (no install); the first command only prepares the config, the second reports type errors or success. MDX expressions are not typechecked.
   pack renders every component to static HTML; a module whose first line is "use client" is also hydrated in the browser, so its
   state and handlers work. Props from the page into such a component must be JSON, or functions a "use client" module exports
   (a formatter, Explore's frame). Markdown written between its tags is its children, rendered once as static HTML that it
   places with {children} exactly once, so a section's prose stays in the page; a ## first in them starts the section the
   component is in. Chart and Plot may sit in them; your own client components go inside the component instead.
   The packed page carries its source, page.mdx and your own files it imports (parts, data, components, types, CSS, look, images,
   fonts), so unpack page.html gives them back to change and pack again. Readers receive each of those files whole, unused data
   and comments included: pack --no-source leaves them out. Name your files by relative path: a page that names one by an absolute
   path, or a package from node_modules, packs without its source. A file your code opens itself while packing is not carried.
   A control with an id keeps its value across reloads (kit keep); in such a component, set its state in onInput or onChange
   with a functional update (setState((s) => ...)), which the restore and Clear fire too. */
export { Chart } from "./chart.tsx";
export { Controls, Explore } from "./explore.tsx";
export {
	type Charge,
	type FieldLine,
	type FieldLineOptions,
	fieldAt,
	fieldLines,
	potential,
} from "./field.ts";
export { type HeatmapOptions, heatmap } from "./heatmap.ts";
export { type Derivative, rk4 } from "./integrate.ts";
export { Choice, type ChoiceProps } from "./leaves/choice.tsx";
export { ControlLoop, type ControlLoopProps } from "./leaves/control-loop.tsx";
export { Readout, type ReadoutProps } from "./leaves/readout.tsx";
export { Slider, type SliderProps } from "./leaves/slider.tsx";
export {
	type Rgb,
	Stage,
	type StageHandle,
	type StagePointer,
	type StageProps,
	type StageTheme,
	type StageView,
} from "./leaves/stage.tsx";
export { Transport, type TransportProps } from "./leaves/transport.tsx";
export {
	TreeDiagram,
	type TreeDiagramProps,
	type TreeNode,
	type TreeTone,
} from "./leaves/tree-diagram.tsx";
export { Verdict, type VerdictProps } from "./leaves/verdict.tsx";
export type { Pen, PenStyle } from "./parts/pen.ts";
export { Plot } from "./plot.tsx";
export { Question } from "./question.tsx";
export { Recall, Term } from "./recall.tsx";
export { Records, type RecordsProps } from "./records.tsx";
export { type Camera, type Scene, type SceneStyle, scene, type Vec3 } from "./scene.ts";
export {
	type Rail,
	Sim,
	type SimHandle,
	type SimParam,
	type SimPoint,
	type SimPointer,
	type SimPreset,
	type SimProps,
	type SimReadout,
	type SimValues,
	type SimView,
	type Tone,
} from "./sim.tsx";
export { Stepper } from "./stepper.tsx";
export { Table } from "./table.tsx";
export { View } from "./view.tsx";
