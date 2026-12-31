/*
 * The browser side of Explore: its controls (or, with `use`, the ones Controls shows elsewhere on the page), stats, readout,
 * figure and caption for the frame the controls choose, taken from the frames pack computed or computed here by the page's
 * frame function. explore-plot.tsx, explore-chart.tsx and explore-text.tsx are the client modules around it, one per figure,
 * so a page carries the kit scripts of the figure it shows and no other.
 */
import type { ComponentChildren, JSX } from "preact";
import { useMemo, useState } from "preact/hooks";
import { Choice } from "../leaves/choice.tsx";
import { Readout } from "../leaves/readout.tsx";
import { Slider } from "../leaves/slider.tsx";
import type { ExploreControl } from "./control.ts";
import { apply, type Json, merge } from "./frames.ts";
import type { PickStripSpec } from "./pick-strip.tsx";
import { usePlace } from "./place.ts";
import {
	anchorOf,
	type ControlSet,
	newControlSet,
	sharedControls,
	useControlSet,
	useUnused,
} from "./shared-controls.ts";

export type { ExploreControl };

/** What one frame shows; in a page's frame function, readout, stats and caption are text or JSX. */
export interface ExploreFrame {
	plot?: PlotOption;
	chart?: ChartOption;
	readout?: ComponentChildren;
	stats?: Record<string, ComponentChildren>;
	caption?: ComponentChildren;
	/** A state name per data-ref of the page's own parts, which kit:link.js writes as their data-state; undefined is none. */
	states?: Record<string, string | undefined>;
	/** The ids of the controls that do not apply to this frame. */
	disabled?: readonly string[];
}

/** A control's value as the frame function gets it: a range's number, a choice's text, a toggle's true or false. */
export type ExploreValue = number | string | boolean;

/** The page's frame function, called with the controls' values in their order. */
export type FrameFunction = (...values: ExploreValue[]) => ExploreFrame;

/**
 * Explore's island props. Its controls, with the index each starts on, or `use`, the id of the Controls whose set it follows
 * (`under` when it is written right under them; `off` is the text of a toggle that is off).
 * Precomputed: the first frame, the distinct patches against it and which patch each frame takes (frames in row-major order),
 * their texts HTML. Live: the frame function, a client module's export, and the JSON base under its frames.
 */
export type ExploreData = {
	label: string;
	class?: string;
	height?: string;
	id?: string;
	/** Every ref the frames pack checked give a state, so a frame that leaves one out clears it. */
	stated?: string[];
} & (
	| { controls: ExploreControl[]; start: number[] }
	| { use: string; off: string; under?: boolean }
) &
	({ first: Json; patches: Json[]; at: number[] } | { frame: FrameFunction; base: ExploreFrame });

/** How many values a control has. */
export const valueCount = (control: ExploreControl): number =>
	"range" in control ? control.range.texts.length : "choice" in control ? control.choice.length : 2;

/** The control's value at index `i`. */
export function valueAt(control: ExploreControl, i: number): ExploreValue {
	if ("range" in control) {
		const { min, step, digits } = control.range;
		return +(min + i * step).toFixed(digits);
	}
	return "choice" in control ? (control.values[i] ?? "") : i === 1;
}

/** `frame` over `base`: the figure's option merged key by key, the texts and each stat replaced. */
export const withBase = (base: ExploreFrame, frame: ExploreFrame): ExploreFrame => ({
	...base,
	...frame,
	...(frame.plot && { plot: merge(base.plot, frame.plot) as PlotOption }),
	...(frame.chart && { chart: merge(base.chart, frame.chart) as ChartOption }),
	...((base.stats || frame.stats) && { stats: { ...base.stats, ...frame.stats } }),
	...((base.states || frame.states) && { states: { ...base.states, ...frame.states } }),
});

/**
 * The declaration kit:link.js reads (data-ref-states): every ref the frames name, with this frame's state or "" for none, so
 * the part of a ref this frame leaves out loses the state another frame gave it.
 */
function declaration(
	stated: string[] | undefined,
	states: ExploreFrame["states"],
): string | undefined {
	const named = [...new Set([...(stated ?? []), ...Object.keys(states ?? {})])];
	return named.length
		? JSON.stringify(Object.fromEntries(named.map((ref) => [ref, states?.[ref] ?? ""])))
		: undefined;
}

/** The control's markup, natively disabled when it does not apply; `set` takes the index of the value the reader chose. */
function Control({
	control,
	value,
	disabled,
	set,
}: {
	control: ExploreControl;
	value: number;
	disabled: boolean;
	set: (value: number) => void;
}) {
	const { id, label } = control;
	if ("range" in control) {
		const { min, step, digits, texts } = control.range;
		return (
			<Slider
				id={id}
				label={label}
				min={min}
				max={(min + (texts.length - 1) * step).toFixed(digits)}
				step={step}
				value={(min + value * step).toFixed(digits)}
				text={texts[value] ?? ""}
				disabled={disabled}
				onInput={(v) => {
					const i = Math.round((v - min) / step);
					set(Math.min(Math.max(i, 0), texts.length - 1));
				}}
			/>
		);
	}
	if ("choice" in control) {
		return (
			<Choice
				id={id}
				label={label}
				texts={control.choice}
				values={control.values}
				value={value}
				disabled={disabled}
				onChange={set}
			/>
		);
	}
	return (
		<label class="toggle">
			<input
				type="checkbox"
				id={id}
				checked={value === 1}
				disabled={disabled}
				onChange={(e) => set(e.currentTarget.checked ? 1 : 0)}
			/>
			<span>{label}</span>
		</label>
	);
}

/**
 * The controls' row, those whose id is in `off` disabled; `set` takes the control's index and the index of the value the reader
 * chose. A control `elsewhere` (an axis choice its plot shows under its columns) is left out, and so is a row left with none.
 */
export function ControlRow({
	controls,
	values,
	off,
	set,
	elsewhere,
}: {
	controls: ExploreControl[];
	values: number[];
	off: readonly string[];
	set: (c: number, value: number) => void;
	elsewhere?: number;
}) {
	if (controls.every((_, c) => c === elsewhere)) {
		return null;
	}
	return (
		<div class="controls">
			{controls.map((control, c) =>
				c === elsewhere ? null : (
					<Control
						control={control}
						value={values[c] ?? 0}
						disabled={off.includes(control.id)}
						set={(v) => set(c, v)}
					/>
				),
			)}
		</div>
	);
}

/** The index of the control whose choice is the plot's categories (axis: true), or -1. */
export const axisOf = (controls: ExploreControl[]): number =>
	controls.findIndex((control) => "choice" in control && control.axis === true);

/** What lets the reader pick a plot's column: `choose(i)`, and the strip under the columns where the Explore shows its controls. */
export interface ExplorePick {
	choose(i: number): void;
	strip?: PickStripSpec;
}

/**
 * A plot whose categories an axis choice picks: the choice's value as its `pick`, and what lets the reader pick on it. Where the
 * Explore shows its own controls the choice is a strip under the columns, which takes the place of their names. A choice that
 * does not apply (`unused`) picks no column (-1, which keeps the key's room, so the plot stays where it is).
 */
function picked(
	plot: PlotOption,
	controls: ExploreControl[],
	values: number[],
	unused: readonly string[],
	choose: (c: number, value: number) => void,
	shows: boolean,
): { plot: PlotOption; pick?: ExplorePick } {
	const c = axisOf(controls);
	const control = controls[c];
	if (!(control && "choice" in control)) {
		return { plot };
	}
	const at = values[c] ?? 0;
	const disabled = unused.includes(control.id);
	const strip = shows && {
		id: control.id,
		label: control.label,
		texts: control.choice,
		values: control.values,
		at,
		disabled,
	};
	return {
		plot: {
			...plot,
			pick: disabled ? -1 : at,
			...(strip && { x: { ...plot.x, labels: false } }),
		},
		pick: { choose: (i) => choose(c, i), ...(strip && { strip }) },
	};
}

/** The frame the controls' value indices choose: a patch applied to the first frame, or the frame function's result. */
function useFrame(data: ExploreData, controls: ExploreControl[], values: number[]): ExploreFrame {
	const index = controls.reduce((n, control, c) => n * valueCount(control) + (values[c] ?? 0), 0);
	// data is the island's props, the same object for its life, so the frame is computed again only when a value changes.
	return useMemo(
		() =>
			"frame" in data
				? withBase(data.base, data.frame(...controls.map((c, i) => valueAt(c, values[i] ?? 0))))
				: (apply(data.first, data.patches[data.at[index] ?? 0] ?? {}) as ExploreFrame),
		[data, controls, values, index],
	);
}

/**
 * The ids `disabled` names, less any control whose own move switched it off: it stays on from then, so the reader can go back.
 * Pack refuses such a frame, but of a frame function with many combinations it sees a sample.
 */
function useReversible(
	controls: ExploreControl[],
	values: number[],
	disabled: readonly string[],
): readonly string[] {
	const [seen] = useState(() => ({ values, disabled, kept: new Set<string>() }));
	const [moved, ...others] = controls.filter((_, c) => values[c] !== seen.values[c]);
	if (moved && !others.length && disabled.includes(moved.id) && !seen.disabled.includes(moved.id)) {
		seen.kept.add(moved.id);
	}
	seen.values = values;
	seen.disabled = disabled;
	return disabled.filter((id) => !seen.kept.has(id));
}

/**
 * What the chosen values say, in control order, those of `unused` controls left out: a choice's or range's text, a toggle's label
 * while it is on. A range's text follows its label, since a number alone says nothing. When that leaves nothing (every control a
 * toggle, all off), the line says each is `off`.
 */
function chosenTexts(
	controls: ExploreControl[],
	values: number[],
	unused: readonly string[],
	off: string,
): string[] {
	const applies = ({ id }: ExploreControl) => !unused.includes(id);
	const texts = controls.flatMap((control, c) => {
		if (!applies(control)) {
			return [];
		}
		const value = values[c] ?? 0;
		if ("range" in control) {
			return [`${control.label} ${control.range.texts[value]}`];
		}
		if ("choice" in control) {
			return [control.choice[value] ?? ""];
		}
		return value === 1 ? [control.label] : [];
	});
	return texts.length > 0 ? texts : controls.filter(applies).map(({ label }) => `${label} ${off}`);
}

/**
 * The line that tells a figure following a Controls what it shows, and links to the controls to change it. Spaces separate the
 * values, so a screen reader reads them as a list; the theme writes the dots. A figure right under its Controls (`under`)
 * shows it in print only, and one no control applies to now shows none.
 */
function ControlsState({
	use,
	controls,
	values,
	unused,
	off,
	under,
}: {
	use: string;
	controls: ExploreControl[];
	values: number[];
	unused: readonly string[];
	off: string;
	under: boolean;
}) {
	const texts = chosenTexts(controls, values, unused, off);
	if (!texts.length) {
		return null;
	}
	return (
		<p class="controls-state" data-under={under ? "" : undefined}>
			<a href={`#${anchorOf(use)}`}>
				{texts.flatMap((text, i) => (i ? [" ", <span>{text}</span>] : [<span>{text}</span>]))}
			</a>
		</p>
	);
}

/**
 * The set of controls Explore follows and the indices chosen in it: the set `use` names, which Controls declared as it
 * rendered earlier in the same place and shows, or its own controls, which Explore shows (`shows`).
 */
function useControls(data: ExploreData) {
	const place = usePlace();
	const [set] = useState<ControlSet>(() => {
		if (!("use" in data)) {
			return newControlSet(data.controls, data.start);
		}
		const shared = sharedControls(place, data.use);
		if (!shared) {
			throw new Error(
				`<Explore use="${data.use}"> found no <Controls id="${data.use}"> above it in its place`,
			);
		}
		return shared;
	});
	const [values, choose] = useControlSet(set);
	return { set, values, choose, shows: !("use" in data) };
}

/**
 * Explore's figure: its controls' row unless a Controls shows them, then the frame they choose; `figure` draws the frame's
 * option (none for text only).
 */
export function ExploreView({
	data,
	figure,
}: {
	data: ExploreData;
	figure?: (option: PlotOption | ChartOption, pick?: ExplorePick) => JSX.Element;
}) {
	const { set, values, choose, shows } = useControls(data);
	const { controls } = set;
	const frame = useFrame(data, controls, values);
	const unused = useReversible(controls, values, frame.disabled ?? []);
	// Its own controls follow this frame; a Controls' are off once no figure uses them.
	useUnused(shows ? undefined : set, unused);
	// Precomputed texts are HTML pack rendered; a frame function's are text or JSX.
	const content = (text: ComponentChildren) =>
		"frame" in data ? { children: text } : { dangerouslySetInnerHTML: { __html: String(text) } };
	const shown = frame.plot && picked(frame.plot, controls, values, unused, choose, shows);
	const option = shown?.plot ?? frame.chart;
	return (
		<figure class="fig" id={data.id} data-ref-states={declaration(data.stated, frame.states)}>
			{"use" in data && (
				<ControlsState
					use={data.use}
					controls={controls}
					values={values}
					unused={unused}
					off={data.off}
					under={data.under === true}
				/>
			)}
			{shows && (
				<ControlRow
					controls={controls}
					values={values}
					off={unused}
					set={choose}
					{...(shown?.pick?.strip && { elsewhere: axisOf(controls) })}
				/>
			)}
			{frame.stats && (
				<dl class="stats" aria-live="polite">
					{Object.entries(frame.stats).map(([term, value]) => (
						<div class="stat">
							<dt>{term}</dt>
							<dd {...content(value)} />
						</div>
					))}
				</dl>
			)}
			{frame.readout !== undefined &&
				("frame" in data ? (
					<Readout>{frame.readout}</Readout>
				) : (
					<Readout html={String(frame.readout)} />
				))}
			{figure && option !== undefined && figure(option, shown?.pick)}
			{frame.caption !== undefined && <figcaption {...content(frame.caption)} />}
		</figure>
	);
}
