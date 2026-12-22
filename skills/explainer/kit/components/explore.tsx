/* Explore: sliders, choices or toggles switching a plot, chart, readout or parts' states through your function; Controls shares them.
   <Explore label="Envelope against g(t)" controls={[{ id: "m", label: "Modulation index m", range: [0, 1.5, 0.05], value: 0.5 }]}
     frame={envelope} />
     controls  one or more, each with a label and an id (its value is kept across reloads; a choice's id is also its radio name, so use one different from a Question's name):
       range: [min, max, step]   a slider; value is where it starts (default min), format writes its readout ({ digits: 2 }, { unit: "%" })
       choice: ["LC", "SC"]      one of the texts, as a segmented switch; for a value apart from its text, [["0.5", "Half"], ["1", "Full"]]
                                 in the order to show, or { lc: "With carrier", ... } (gives frame "lc");
                                 value is the one it starts on (default the first); axis: true makes it the plot's
                                 columns: one choice per category, a strip under them in place of their labels, the
                                 picked column framed and the legend its key (its name and each series' value); a
                                 mouse over a column shows its frame and key until it leaves, and a click picks it
       toggle: true              a switch, off then on; value: true starts it on
     In check --do: set:#m=0.8 moves a slider; a choice, in the row or as the strip under a plot, is radios with ids m-0, m-1, ...
     (click:#m-1 picks the second); click:#m flips a toggle.
     frame     (...values) => what the figure shows, given the controls' values in order (a number, a text, true or false), as an
               object of these keys ({ plot }, { chart }, { readout }), never a bare option:
       plot     a Plot option (kit Plot), or chart, a Chart option (kit Chart): (m) => ({ chart: { xAxis: {...}, series: [...] } })
       readout  text or JSX (blocks too) in a live line over the figure; stats { "Carrier": "67%" }, text or JSX, are figures in a row.
                Numbers on the figure's own marks (a bar's label, a marker, an axis choice's key) read faster than a row beside it
       caption  text or JSX under the figure
       states   a state per data-ref of the page's own parts, anywhere on it (HTML, hand-built SVG, a Mermaid node by its
                id): states: { numpy: "imports", torch: kind === "gpu" ? "imports" : "never" }. kit:link.js writes it as
                data-state on each, and the page's CSS styles the names: [data-state="never"] { opacity: 0.4; }; add a word
                for screen readers when colour carries the meaning. A ref the frame leaves out (or gives undefined) has no
                state. pack writes the starting frame's states into the file and fails on a ref no element has
       disabled  ids of the controls that do not apply here: disabled: kind === "am" ? [] : ["m"]. Each stays in place, dimmed, keeps
                its value for when it applies again, and leaves the line of chosen values and the reader's reply. Let another
                control decide it: pack fails when a control's own value would switch it off
     base      what every frame shares (axes, colours, the caption); a frame's keys merge over it
     label     the figure's accessible name
     class     more classes on the plot or chart alone, e.g. "tall"
     id        the figure's own id: to make it narrower or centre it, style #id, so its readout and caption move with it
     height    the plot or chart's height, as in kit Chart: "clamp(16rem, 34vw, 21rem)"
   Where frame runs: exported from a module whose first line is "use client", it ships and runs in the browser on each change
   (base is then JSON); use that for sliders over model curves. Otherwise pack calls it for every combination and the page
   carries the results as JSON (formats as JSON too), which suits a choice, toggles or a few steps; above 100 KB pack fails.
   For a client frame, pack checks all combinations up to 256; above that it checks the defaults and 255 evenly spaced
   combinations in control order, including all-minimum and all-maximum values. Untested combinations can fail for readers.
   What pack warns of in the drawn figure (crowded notes or names, short arrows, unnamed lines) it warns of in each frame it
   checks, naming the frame.
   The starting frame is in the page as SVG when pack can draw its Plot or Chart (see kit Chart); a Plot then moves to each new
   frame from where it is, as a Chart does.
   Controls: one set of controls for figures in different sections. Write <Controls id="usage" controls={[...]} /> once, where the
   reader should find it, then <Explore use="usage" label="..." frame={daily} /> after it, in any section, in place of controls.
   Every such Explore follows the same choices, takes the other props as usual (a "use client" frame, base, height, a readout or
   stats alone) and shows a line of the chosen values that links back to the controls, except right under them. A control is dimmed
   there when every figure's frame disables it; a figure that never reads one can say so with base={{ disabled: ["m"] }}. Put a Controls
   and its Explores in one place: the page outside the Views, or one View, or one record of a filled View. frame gets all
   the set's values in the order written, so list first the ones most figures read: (period, host) => ... may leave later ones
   out. Each precomputed Explore carries its own frames (100 KB): add a control for what changes the
   figures, not for what one figure shows; a slider of many steps among others suits a "use client" frame. A frame that turns
   something back on says so: legend: { show: view === "breakdown" }, not {}.
   Children: Explore and Controls take none, and pack fails on markup written inside them. Write the parts beside it with
   data-ref and set their states from frame; a figure that draws other markup per frame is your own "use client" component. */
import { type ComponentChildren, Fragment, h } from "preact";
import { renderToString } from "preact-render-to-string";
import { isClientExport, notJson } from "../islands/props.ts";
import { Controls as ControlsIsland } from "./parts/controls-island.tsx";
import { diagnoseFrame, placeOf, validateChart, validatePlot } from "./parts/drawn.ts";
import { Explore as ExploreChart } from "./parts/explore-chart.tsx";
import {
	checkDisabled,
	checkWayBack,
	type DisabledFrame,
	type ExploreControlProps,
	parseControls,
} from "./parts/explore-controls.ts";
import { Explore as ExplorePlot } from "./parts/explore-plot.tsx";
import { Explore as ExploreText } from "./parts/explore-text.tsx";
import {
	axisOf,
	type ExploreControl,
	type ExploreData,
	type ExploreFrame,
	type ExploreValue,
	type FrameFunction,
	valueAt,
	valueCount,
	withBase,
} from "./parts/explore-view.tsx";
import { diff, isPoint, type Json } from "./parts/frames.ts";
import { type Place, usePlace } from "./parts/place.ts";
import { sharedControls } from "./parts/shared-controls.ts";
import { plotPlace } from "./plot.tsx";

export type { ExploreControlProps, ExploreFrame, ExploreValue };

/** The controls an Explore follows: its own, or the set of the Controls whose `id` is `use`. */
type ExploreControls =
	| { controls: readonly ExploreControlProps[]; use?: never }
	| { use: string; controls?: never };

export type ExploreProps = ExploreControls & {
	/** The frame for the controls' values; `never[]` lets a function with narrower parameters ((kind: Kind, m: number)) through. */
	frame: (...values: never[]) => ExploreFrame;
	base?: ExploreFrame;
	label?: string;
	class?: string;
	height?: string;
	id?: string;
	/** Set by pack on an Explore with `use` written right under its Controls, which leaves out its line on screen. */
	under?: boolean;
	/** Markup written inside it, which pack refuses: Explore shows only what its frames return. */
	children?: ComponentChildren;
};

/** What Controls takes: the set's `id`, which Explores name in `use`, and the controls as Explore writes them. */
export interface ControlsProps {
	id: string;
	controls: readonly ExploreControlProps[];
	/** Markup written inside it, which pack refuses. */
	children?: ComponentChildren;
}

/** A precomputed frame as the island gets it (explore-view.tsx): the figure's option as JSON, and HTML for the rest. */
interface Shown {
	plot?: Json;
	chart?: Json;
	readout?: string;
	stats?: Record<string, string>;
	caption?: string;
	states?: Record<string, string>;
	disabled?: string[];
}

/** The English texts the component adds, by kitLabels key; `kit labels` lists them with the kit scripts' own. */
const LABELS = {
	off: "off",
};

/** The page's text for `key`, else the English one (the page's frontmatter labels are kitLabels, in pack and in the browser). */
const kitText = (key: keyof typeof LABELS) =>
	(typeof kitLabels === "undefined" ? undefined : kitLabels?.[key]) || LABELS[key];

const FRAME_KEYS = new Set(["plot", "chart", "readout", "stats", "caption", "states", "disabled"]);
/** The most precomputed frames may take in the page; past it, the browser computing them is the better trade. */
const PRECOMPUTED_LIMIT = 100_000;

const fail = (message: string): never => {
	throw new Error(`<Explore> ${message}`);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === "object" && !Array.isArray(value);

/** Bounds client validation work independently of the product; 255 stride points leave room for the defaults. */
const CLIENT_FRAME_LIMIT = 256;

/** A row-major rank as control indices; BigInt keeps huge products and their endpoints exact. */
function combinationAt(counts: bigint[], rank: bigint): number[] {
	const indices: number[] = [];
	for (const count of counts.toReversed()) {
		indices.unshift(Number(rank % count));
		rank /= count;
	}
	return indices;
}

/**
 * Lazily visits row-major combinations. A client frame's large product instead gets the defaults and an evenly spaced
 * stride including both ends; no array or loop grows with the product. Precomputed frames still need every combination.
 */
function* combinations(
	controls: ExploreControl[],
	start: number[],
	live: boolean,
): Generator<number[]> {
	const counts = controls.map((control) => BigInt(valueCount(control)));
	const total = counts.reduce((product, count) => product * count, 1n);
	if (live && total > BigInt(CLIENT_FRAME_LIMIT)) {
		const initial = counts.reduce((rank, count, i) => rank * count + BigInt(start[i] ?? 0), 0n);
		const ranks = new Set([initial]);
		for (let i = 0; i < CLIENT_FRAME_LIMIT - 1; i++) {
			ranks.add(((total - 1n) * BigInt(i)) / BigInt(CLIENT_FRAME_LIMIT - 2));
		}
		for (const rank of ranks) {
			yield combinationAt(counts, rank);
		}
		return;
	}
	for (let rank = 0n; rank < total; rank++) {
		yield combinationAt(counts, rank);
	}
}

/**
 * Says what the frames pack does not draw would warn of as drawn in the Explore's figure:
 * crowded or short marks, lines left unnamed, each warning led by its frame's call.
 */
function diagnoseOthers(
	frames: [string, ExploreFrame][],
	extra: string | undefined,
	id: string | undefined,
	height: string | undefined,
) {
	for (const [call, { chart, plot }] of frames) {
		const place = plot
			? plotPlace(plot, extra, id, height).place
			: placeOf(extra ? `chart ${extra}` : "chart", id, height);
		diagnoseFrame(call, { ...(chart && { chart }), ...(plot && { plot }) }, place);
	}
}

/** The controls' values at the indices `at`. */
const valuesAt = (controls: ExploreControl[], at: number[]) =>
	controls.map((control, c) => valueAt(control, at[c] ?? 0));

/** frame's result for `values`, checked, with the call written as the author would (`frame(0.5)`) for messages. */
function called(frame: FrameFunction, values: ExploreValue[]): [string, ExploreFrame] {
	const call = `frame(${values.map((v) => JSON.stringify(v)).join(", ")})`;
	let result: unknown;
	try {
		result = frame(...values);
	} catch (e) {
		return fail(`${call} threw: ${e instanceof Error ? e.message : String(e)}`);
	}
	if (!isRecord(result)) {
		return fail(
			`${call} returned no frame: return { plot, chart, readout, stats, caption, states, disabled }`,
		);
	}
	const unknown = Object.keys(result).find((key) => !FRAME_KEYS.has(key));
	if (unknown) {
		fail(
			`${call} returned "${unknown}": a frame holds plot, chart, readout, stats, caption, states or disabled`,
		);
	}
	if (result.plot && result.chart) {
		fail(`${call} returned a plot and a chart: an Explore draws one`);
	}
	return [call, result];
}

/** A ref or a state name: one word, as data-ref and data-state hold space-separated words. */
const WORD = /^\S+$/;

/** The states of a frame (`call`), base merged in, checked: a map of one-word refs to one-word states or undefined. */
function checkStates(call: string, states: unknown) {
	if (!isRecord(states)) {
		return fail(`${call}.states is not a map of ref to state: return states: { cache: "hit" }`);
	}
	for (const [ref, state] of Object.entries(states)) {
		if (!WORD.test(ref)) {
			fail(
				`${call}.states names the ref ${JSON.stringify(ref)}: a ref is one word, as in data-ref`,
			);
		}
		if (state !== undefined && !(typeof state === "string" && WORD.test(state))) {
			fail(
				`${call}.states.${ref} is ${JSON.stringify(state)}: a state is one word the page's CSS styles ([data-state="hit"]), or undefined for none`,
			);
		}
	}
}

/** `frame` (`call`), base merged in, its figure's option and its states checked. */
function checkFrame(call: string, frame: ExploreFrame): ExploreFrame {
	if (frame.chart) {
		validateChart(frame.chart);
	}
	if (frame.plot) {
		try {
			validatePlot(frame.plot);
		} catch (e) {
			fail(`${call}: ${e instanceof Error ? e.message : String(e)}`);
		}
	}
	if (frame.states !== undefined) {
		checkStates(call, frame.states);
	}
	return frame;
}

/** Fails for a base JSON cannot carry to a frame computed in the browser. */
function checkBase(base: ExploreFrame) {
	const problem = notJson(base, "base")?.path;
	if (problem) {
		fail(
			`${problem} is not JSON: with frame computed in the browser, base reaches it as JSON; return the rest from frame`,
		);
	}
}

/** Whether `children` holds anything but whitespace: what MDX passes for markup written between a component's tags. */
const holds = (children: ComponentChildren): boolean =>
	Array.isArray(children)
		? children.some(holds)
		: children != null && typeof children !== "boolean" && String(children).trim() !== "";

/** Fails for markup written inside an Explore or Controls (`tag`), which neither shows. */
function refuseChildren(tag: string, children: ComponentChildren) {
	if (holds(children)) {
		throw new Error(
			`${tag} shows nothing written inside it: write those parts before or after it; to change them with the controls, give them data-ref and return states from frame (kit Explore)`,
		);
	}
}

/** Text or JSX as HTML, rendered now: the island shows it as it is. */
const toHtml = (content: ComponentChildren) => renderToString(h(Fragment, null, content));

/** A computed frame, with the base under it, as the island gets it; `kind` is the figure every frame draws. */
function shownFrame([call, frame]: [string, ExploreFrame], kind: "plot" | "chart" | undefined) {
	const shown: Shown = {};
	const option = kind && frame[kind];
	if (kind && option !== undefined) {
		const bad = notJson(option, `${call}.${kind}`)?.path;
		if (bad) {
			fail(
				`${bad} is not JSON: write formats and labels as JSON ({ digits: 1, unit: "kHz" }), or export frame from a "use client" module`,
			);
		}
		shown[kind] = JSON.parse(JSON.stringify(option));
	}
	if (frame.readout != null) {
		shown.readout = toHtml(frame.readout);
	}
	if (frame.stats && Object.keys(frame.stats).length) {
		shown.stats = Object.fromEntries(
			Object.entries(frame.stats).map(([term, value]) => [term, toHtml(value)]),
		);
	}
	if (frame.caption != null) {
		shown.caption = toHtml(frame.caption);
	}
	const states = Object.entries(frame.states ?? {}).filter((entry): entry is [string, string] =>
		Boolean(entry[1]),
	);
	if (states.length) {
		shown.states = Object.fromEntries(states);
	}
	if (frame.disabled?.length) {
		shown.disabled = [...frame.disabled];
	}
	return shown;
}

/** Fails unless every frame draws columns, one per value of the controls' axis choice (axis: true), when they have one. */
function checkAxis(controls: ExploreControl[], frames: [string, ExploreFrame][]) {
	const control = controls[axisOf(controls)];
	if (!(control && "choice" in control)) {
		return;
	}
	const count = control.choice.length;
	for (const [call, { plot }] of frames) {
		if (!plot?.categories || plot.horizontal || plot.categories.length !== count) {
			fail(
				`control "${control.id}" has axis: true, so ${call} returns a plot of columns, one category per choice: categories with ${count} names, not horizontal`,
			);
		}
	}
}

/** The figure the frames draw, the same in every one. */
function figureKind(frames: ExploreFrame[]): "plot" | "chart" | undefined {
	const kinds = new Set(
		frames.flatMap((f) => [
			...(f.plot ? ["plot" as const] : []),
			...(f.chart ? ["chart" as const] : []),
		]),
	);
	return kinds.size > 1
		? fail("draws a plot in some frames and a chart in others: choose one")
		: [...kinds][0];
}

/**
 * A readout, caption or stats row some frame has and another lacks becomes empty there, so the live region stays in place; each
 * frame keeps its own stats, so a term one frame alone gives shows in that frame alone.
 */
function fillGaps(frames: Shown[]) {
	for (const frame of frames) {
		for (const key of ["readout", "caption"] as const) {
			if (frame[key] === undefined && frames.some((f) => f[key] !== undefined)) {
				frame[key] = "";
			}
		}
		if (frame.stats === undefined && frames.some((f) => f.stats !== undefined)) {
			frame.stats = {};
		}
		if (frame.disabled === undefined && frames.some((f) => f.disabled !== undefined)) {
			frame.disabled = [];
		}
	}
}

/** Smallest and largest of many numbers, without spreading them into one call. */
function extent(values: Iterable<number>): [number, number] {
	let lo = Number.POSITIVE_INFINITY;
	let hi = Number.NEGATIVE_INFINITY;
	for (const v of values) {
		lo = Math.min(lo, v);
		hi = Math.max(hi, v);
	}
	return [lo, hi];
}

/**
 * Line points rounded to 1/10000 of the x and y ranges every frame's lines span, a tenth of a pixel on a 1000-pixel plot: computed
 * values carry 17 digits, which would be most of the page's size. Stems and bars print their values, so they are kept as given.
 */
function roundLines(frames: Shown[]) {
	const lines = frames.flatMap((f) =>
		((f.plot as PlotOption | undefined)?.series ?? []).filter((s) => (s.type ?? "line") === "line"),
	);
	const points = lines.flatMap((s) => s.data.filter(isPoint));
	const places = (k: 0 | 1) => {
		const [lo, hi] = extent(points.map((p) => p[k]));
		return hi > lo ? Math.max(0, Math.ceil(-Math.log10((hi - lo) / 1e4))) : undefined;
	};
	const [dx, dy] = [places(0), places(1)];
	const round = (v: number, d: number | undefined) => (d === undefined ? v : +v.toFixed(d));
	for (const s of lines) {
		s.data = s.data.map((p) => (isPoint(p) ? [round(p[0], dx), round(p[1], dy)] : p));
	}
}

/** The first frame whole, each frame's patch against it (each distinct patch once), and which patch each frame takes. */
function compact(frames: Shown[]): { first: Json; patches: Json[]; at: number[] } {
	const first = frames[0] as Json;
	const patches: Json[] = [];
	const seen = new Map<string, number>();
	const at = frames.map((frame) => {
		const patch = diff(first, frame as Json) ?? {};
		const key = JSON.stringify(patch);
		const known = seen.get(key);
		if (known !== undefined) {
			return known;
		}
		seen.set(key, patches.length);
		return patches.push(patch) - 1;
	});
	return { first, patches, at };
}

/** The computed frames as the page carries them, failing when they would take more than PRECOMPUTED_LIMIT of it. */
function precomputed(frames: [string, ExploreFrame][], kind: "plot" | "chart" | undefined) {
	const shown = frames.map((frame) => shownFrame(frame, kind));
	fillGaps(shown);
	if (kind === "plot") {
		roundLines(shown);
	}
	const carried = compact(shown);
	const size = JSON.stringify(carried).length;
	if (size > PRECOMPUTED_LIMIT) {
		fail(
			`frames would take ${Math.round(size / 1024)} KB of the page: export frame from a module whose first line is "use client", and the browser computes each frame instead`,
		);
	}
	return carried;
}

/** The entries of `props` that have a value. */
const present = (props: Record<string, string | undefined>) =>
	Object.fromEntries(Object.entries(props).filter(([, value]) => value));

/** The controls an Explore follows, and the index each starts on: the set `use` names (which Controls declared above), or its own. */
function followed({ controls, use }: ExploreControls, place: Place) {
	if (use === undefined) {
		return controls?.length
			? parseControls(controls, fail)
			: fail(
					"needs controls (a range, a choice or a toggle) or use, the id of a Controls above it",
				);
	}
	if (controls) {
		fail(`takes controls or use, not both: use="${use}" follows the controls of that Controls`);
	}
	const set = sharedControls(place, use);
	if (!set) {
		const above = [...place.sets.keys()];
		return fail(
			`use="${use}" finds no <Controls id="${use}"> above it in the same place (the page outside its Views, or one View, or one record): write the Controls before the figures that follow it, in the same place${above.length ? ` (above it: ${above.join(", ")})` : ""}`,
		);
	}
	return set;
}

/** Checks which controls the frames of `combos` disable; a set of Controls (not `owned`) is off only where every figure says so. */
function checkApplying(
	controls: ExploreControl[],
	start: number[],
	combos: number[][],
	frames: [string, ExploreFrame][],
	frame: FrameFunction,
	base: ExploreFrame,
	owned: boolean,
) {
	const disabledIn = ([call, f]: [string, ExploreFrame], at: number[]): DisabledFrame => ({
		call,
		at,
		disabled: withBase(base, f).disabled,
	});
	const disabled = frames.map((result, i) => disabledIn(result, combos[i] ?? start));
	const look = (at: number[]) => disabledIn(called(frame, valuesAt(controls, at)), at);
	checkDisabled(controls, disabled, look, fail);
	const every = controls.reduce((n, control) => n * valueCount(control), 1) === combos.length;
	if (every && owned && disabled.some((f) => f.disabled !== undefined)) {
		checkWayBack(controls, disabled, start, fail);
	}
}

/**
 * Checks all precomputed frames or a bounded sample of client frames (in the browser, only the starting values),
 * and renders the island for the figure they draw: with the frame function when a client module exports it, else with the
 * frames precomputed. Inside your own client component frame always runs in the browser.
 */
export function Explore({
	frame,
	base = {},
	label,
	class: extra,
	height,
	id,
	under,
	children,
	...own
}: ExploreProps) {
	if (typeof frame !== "function") {
		fail("needs frame, a function of the controls' values");
	}
	refuseChildren("<Explore>", children);
	const place = usePlace();
	const { controls: shown, start } = followed(own, place);
	const live = isClientExport(frame) || typeof document !== "undefined";
	const fn = frame as FrameFunction;
	const combos = typeof document === "undefined" ? [...combinations(shown, start, live)] : [start];
	const frames = Array.from(combos, (combo) => called(fn, valuesAt(shown, combo)));
	const merged = frames.map(([call, f]): [string, ExploreFrame] => [
		call,
		checkFrame(call, withBase(base, f)),
	]);
	checkAxis(shown, merged);
	if (typeof document === "undefined") {
		checkApplying(shown, start, combos, frames, fn, base, own.use === undefined);
	}
	// pack draws the start frame, which says what it warns of itself.
	const others = merged.filter((_, i) => combos[i]?.join() !== start.join());
	diagnoseOthers(others, extra, id, height);
	const stated = [...new Set(merged.flatMap(([, f]) => Object.keys(f.states ?? {})))];
	const kind = figureKind(merged.map(([, f]) => f));
	if (kind && !label) {
		fail(`needs a label: the accessible name of its ${kind}`);
	}
	if (live) {
		checkBase(base);
	}
	const data: ExploreData = {
		...(own.use === undefined
			? { controls: shown, start }
			: {
					use: own.use,
					off: kitText("off"),
					...(under && { under }),
				}),
		label: label ?? "",
		...present({ class: extra, height, id }),
		...(stated.length && { stated }),
		...(live ? { frame: fn, base } : precomputed(merged, kind)),
	};
	const Island = kind === "plot" ? ExplorePlot : kind === "chart" ? ExploreChart : ExploreText;
	return <Island {...data} />;
}

/**
 * The row of controls that Explores with `use` of its `id` follow. Its island declares the set as it renders, so an Explore
 * after it in the same place (parts/place.ts) finds the controls, and every one of them updates as the reader chooses.
 */
export function Controls({ id, controls, children }: ControlsProps) {
	const place = usePlace();
	const tag = `<Controls${id ? ` id="${id}"` : ""}>`;
	const failed = (message: string): never => {
		throw new Error(`${tag} ${message}`);
	};
	refuseChildren(tag, children);
	if (!id) {
		failed("needs an id, which the Explores that follow it name in use");
	}
	if (!controls?.length) {
		failed("needs controls (a range, a choice or a toggle)");
	}
	// Pack finds a second Controls with the id; in the browser a client component renders again and again, so it must not.
	if (typeof document === "undefined" && place.sets.has(id)) {
		failed("is on the page twice: give each set its own id");
	}
	return <ControlsIsland id={id} {...parseControls(controls, failed)} />;
}
