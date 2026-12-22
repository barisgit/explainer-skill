/*
 * The controls of Explore and Controls as the page writes them, checked and turned into what the islands get: each control's
 * texts and values, and the index of the value it starts on. Runs in pack (and in the browser for an Explore inside a client
 * component). Sim reads its ranges with rangeControl, so a slider writes its number the same way in both.
 */
import { packWarning } from "./drawn.ts";
import { type ExploreControl, valueAt, valueCount } from "./explore-view.tsx";
import { numberText } from "./format.ts";
import { afterRender } from "./place.ts";
import { inAll, withValue } from "./shared-controls.ts";

/** A choice's values in order: texts that are their own values, [value, text] pairs, or a map of value to text. */
export type ExploreChoices =
	| readonly string[]
	| readonly (readonly [value: string, text: string])[]
	| Readonly<Record<string, string>>;

/** One control as the page writes it. */
export type ExploreControlProps = { id: string; label: string } & (
	| { range: readonly [number, number, number]; value?: number; format?: NumberFormat }
	| {
			choice: ExploreChoices;
			value?: string;
			axis?: boolean;
	  }
	| { toggle: true; value?: boolean }
);

/** Decimals a number is written with: 2 for 0.05, 7 for 1e-7 (JavaScript writes small and large numbers with an exponent). */
function decimals(n: number): number {
	const [digits = "", exponent = "0"] = String(n).split("e");
	return Math.max(0, (digits.split(".")[1] ?? "").length - Number(exponent));
}

/**
 * A range [min, max, step] as a slider shows it: its values are min + i * step, i < texts.length, written with `digits`
 * decimals (the min's or step's, whichever has more) in `format` for the page's lang. Sim's ranges are these too. `fail` throws
 * the page's error for a message that does not name the control.
 */
export function rangeControl(
	fail: (message: string) => never,
	[min, max, step]: readonly number[],
	format?: NumberFormat,
): { min: number; step: number; digits: number; texts: string[] } {
	if (min === undefined || max === undefined || step === undefined || !(step > 0)) {
		return fail("range is [min, max, step] with a step above 0");
	}
	const count = Math.round((max - min) / step) + 1;
	if (count < 2 || Math.abs(min + (count - 1) * step - max) > step * 1e-6) {
		return fail(`range [${min}, ${max}, ${step}] needs max to be min plus whole steps`);
	}
	const digits = Math.max(decimals(min), decimals(step));
	const text = numberText({ digits, ...format });
	const texts = Array.from({ length: count }, (_, i) => text(+(min + i * step).toFixed(digits)));
	return { min, step, digits, texts };
}

/** A key JavaScript puts before an object's others, in ascending order, whatever order it was written in: a whole number. */
const isWhole = (key: string) => /^(0|[1-9]\d*)$/.test(key) && Number(key) < 2 ** 32 - 1;

/**
 * A choice's values and texts, in the order the page gives them. A map with whole-number keys among others has lost that order
 * before the kit sees it, so pack says how to keep it.
 */
function choiceOf(
	fail: (message: string) => never,
	id: string,
	choice: ExploreChoices,
): [string, string][] {
	const list = Array.isArray(choice) ? choice : Object.entries(choice);
	const isText = (part: unknown) => typeof part === "string";
	const bad = list.findIndex(
		(item) => !isText(item) && !(Array.isArray(item) && item.length === 2 && item.every(isText)),
	);
	if (bad >= 0) {
		fail(
			`control "${id}": choice has ${JSON.stringify(list[bad])}: write each as ["value", "Label"], or as a text ("1") that is both`,
		);
	}
	const pairs = list.map((item) => (Array.isArray(item) ? item : [item, item]) as [string, string]);
	if (!Array.isArray(choice)) {
		const [whole, others] = [true, false].map((is) =>
			pairs.filter(([key]) => isWhole(key) === is).map(([key]) => `"${key}"`),
		) as [string[], string[]];
		if (whole.length && others.length) {
			packWarning(
				`Explore control "${id}": choice puts ${whole.join(", ")} before ${others.join(", ")} whatever order you write them in, since JavaScript moves an object's whole-number keys to the front. Write pairs to set the order: choice: [["value", "Label"], ...]`,
			);
		}
	}
	const repeated = pairs.find(([value], i) => pairs.findIndex(([other]) => other === value) < i);
	if (repeated) {
		fail(`control "${id}": choice has the value ${JSON.stringify(repeated[0])} twice`);
	}
	return pairs;
}

/** The control as the island gets it, and the index of the value it starts on; `fail` throws the page's error for a message. */
function control(
	fail: (message: string) => never,
	spec: ExploreControlProps,
): { control: ExploreControl; start: number } {
	const { id, label } = spec;
	if (!id || !label) {
		return fail("every control needs an id, which keeps its value across reloads, and a label");
	}
	if ("range" in spec) {
		const range = rangeControl(
			(message) => fail(`control "${id}": ${message}`),
			spec.range,
			spec.format,
		);
		const { min, step, texts } = range;
		const at = Math.round(((spec.value ?? min) - min) / step);
		return {
			control: { id, label, range },
			start: Math.min(Math.max(at, 0), texts.length - 1),
		};
	}
	if ("choice" in spec) {
		const pairs = choiceOf(fail, id, spec.choice);
		const [values, texts] = [pairs.map(([value]) => value), pairs.map(([, text]) => text)];
		const start = spec.value === undefined ? 0 : values.indexOf(spec.value);
		if (values.length < 2 || start < 0) {
			return fail(`control "${id}": choice needs two or more values, and value one of them`);
		}
		return {
			control: { id, label, choice: texts, values, ...(spec.axis === true && { axis: true }) },
			start,
		};
	}
	if (spec.toggle !== true) {
		return fail(`control "${id}" needs range, choice or toggle: true`);
	}
	return { control: { id, label, toggle: true }, start: spec.value ? 1 : 0 };
}

/** The controls as the islands get them, and the index each starts on. */
export function parseControls(
	specs: readonly ExploreControlProps[],
	fail: (message: string) => never,
): { controls: ExploreControl[]; start: number[] } {
	const made = specs.map((spec) => control(fail, spec));
	const axes = made.filter((m) => "axis" in m.control);
	if (axes.length > 1) {
		fail(
			`controls ${axes.map((m) => `"${m.control.id}"`).join(" and ")} both have axis: true: one choice picks the plot's categories`,
		);
	}
	return { controls: made.map((m) => m.control), start: made.map((m) => m.start) };
}

/** A frame as the author would call it, for the controls' values at the indices `at`: frame(0.5, "AM"). */
export const callAt = (controls: ExploreControl[], at: number[]): string =>
	`frame(${controls.map((control, c) => JSON.stringify(valueAt(control, at[c] ?? 0))).join(", ")})`;

/** What a figure disables: the combinations of the controls' value indices pack looked at, and the ids off at any one. */
export interface Applying {
	combos: number[][];
	off: (at: number[]) => readonly string[];
}

/** The most frames looked at to find a control its own value switches off, for each control some frame disables. */
const LINE_LIMIT = 1024;

/** What the frame `call` disables, checked: a list of ids the Explore follows. */
export function disabledIds(
	controls: ExploreControl[],
	call: string,
	disabled: unknown = [],
	fail: (message: string) => never,
): readonly string[] {
	const ids = controls.map(({ id }) => id);
	if (!Array.isArray(disabled)) {
		return fail(`${call}.disabled is not a list of control ids: return disabled: ["${ids[0]}"]`);
	}
	const unknown = disabled.find((id) => !ids.includes(id));
	if (unknown !== undefined) {
		fail(
			`${call}.disabled names ${JSON.stringify(unknown)}, but the controls are ${ids.map((id) => `"${id}"`).join(", ")}`,
		);
	}
	return disabled;
}

/**
 * Fails for a control the reader could never use: every combination they can come to from `start`, moving only controls that
 * apply there, disables it, though another does not (two controls that switch each other off, both on at the start). `combos`
 * are all there are.
 */
function checkWayBack(
	controls: ExploreControl[],
	{ combos, off }: Applying,
	start: number[],
	fail: (message: string) => never,
) {
	const offAt = new Map(combos.map((at) => [at.join(), off(at)]));
	const reached = new Map([[start.join(), start]]);
	for (const [key, at] of reached) {
		for (const [c, control] of controls.entries()) {
			const moves = offAt.get(key)?.includes(control.id) ? 0 : valueCount(control);
			for (let v = 0; v < moves; v++) {
				const next = withValue(at, c, v);
				reached.set(next.join(), next);
			}
		}
	}
	const offIn = (keys: Iterable<string>, id: string) =>
		[...keys].every((key) => offAt.get(key)?.includes(id));
	const lost = controls.find(({ id }) => offIn(reached.keys(), id) && !offIn(offAt.keys(), id));
	if (lost) {
		fail(
			`starts with "${lost.id}" disabled and no control that brings it back: start the others on values whose frame has it on`,
		);
	}
}

/**
 * Fails when control `c` is switched off by its own value, or the reader could not switch it back: along each line of
 * combinations that differ in it alone, all disable it or none does. Where `combos` are a sample, more of a line is looked at, up
 * to evenly spaced values with both ends (LINE_LIMIT).
 */
function checkOwnValue(
	controls: ExploreControl[],
	c: number,
	{ combos, off }: Applying,
	fail: (message: string) => never,
) {
	const control = controls[c] as ExploreControl;
	const lines = Map.groupBy(combos, (at) => withValue(at, c, 0).join());
	const last = valueCount(control) - 1;
	const steps = Math.min(last, Math.max(2, Math.floor(LINE_LIMIT / lines.size)));
	const values = Array.from({ length: steps + 1 }, (_, i) => Math.round((i * last) / steps));
	for (const line of lines.values()) {
		const [at] = line as [number[]];
		const along = line.length > last ? line : [...line, ...values.map((v) => withValue(at, c, v))];
		const has = (at: number[]) => off(at).includes(control.id);
		const [shut, open] = [along.find(has), along.find((at) => !has(at))];
		if (shut && open) {
			fail(
				`${callAt(controls, shut)} disables "${control.id}" but ${callAt(controls, open)} does not, so its own value would switch it off with no way back: disable a control by another one's value`,
			);
		}
	}
}

/** Checks that a reader is never stuck: some control applies in every frame, none is switched off by its own value, and one off at the start can come back. */
export function checkApplying(
	controls: ExploreControl[],
	start: number[],
	{ combos, off }: Applying,
	fail: (message: string) => never,
) {
	const applying: Applying = {
		combos,
		off(at) {
			const ids = off(at);
			return controls.every(({ id }) => ids.includes(id))
				? fail(
						`${callAt(controls, at)} disables every control, so the reader could not leave it: keep the one that brings the others back`,
					)
				: ids;
		},
	};
	const named = new Set(combos.flatMap(applying.off));
	for (const [c, { id }] of controls.entries()) {
		if (named.has(id)) {
			checkOwnValue(controls, c, applying, fail);
		}
	}
	const every = controls.reduce((n, control) => n * valueCount(control), 1) === combos.length;
	if (named.size && every) {
		checkWayBack(controls, applying, start, fail);
	}
}

/** What the figures rendered so far that follow a Controls disable, by the set's controls. */
const followers = new WeakMap<ExploreControl[], Applying[]>();

/**
 * Checks the controls of the Controls `use` with this `figure` and every other one that follows them, once all have rendered: a
 * shared control is off only where every figure disables it.
 */
export function checkShared(
	use: string,
	controls: ExploreControl[],
	start: number[],
	figure: Applying,
) {
	const known = followers.get(controls);
	if (known) {
		known.push(figure);
		return;
	}
	const figures = [figure];
	followers.set(controls, figures);
	afterRender(() => {
		// A figure pack sampled looked at the fewest; the others know what they disable there.
		const { combos } = figures.reduce((a, b) => (b.combos.length < a.combos.length ? b : a));
		const off = (at: number[]) => inAll(figures.map((each) => each.off(at)));
		checkApplying(controls, start, { combos, off }, (message) => {
			throw new Error(`<Controls id="${use}">, by what all its figures disable: ${message}`);
		});
	});
}
