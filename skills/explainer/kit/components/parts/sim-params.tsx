/* Sim's params: each as its control shows it (a Slider over a range or a list, or a Choice), checked while pack renders. */
import { Choice } from "../leaves/choice.tsx";
import { leafText } from "../leaves/labels.ts";
import { Slider } from "../leaves/slider.tsx";
import { speedText } from "../leaves/transport.tsx";
import { rangeControl } from "./explore-controls.ts";

/**
 * A parameter: a slider over a range or a list of numbers, or a switch between a few choices; `control: true` shows it under the
 * figure even when a knob drags it, `control: false` never (a knob's drag sets it); `group` names its heading in a lab's panel.
 */
export type SimParam = {
	id: string;
	label: string;
	value?: number;
	control?: boolean;
	group?: string;
} & (
	| { range: [number, number, number]; format?: NumberFormat }
	| { values: number[]; texts?: string[] }
	| { choice: string[]; values?: number[] }
);
/** The parameters' values by id, as step, draw and the other functions get them. */
export type SimValues = Record<string, number>;

/**
 * A param as its control shows it: the values p can get with their texts, and the index it starts at; a range keeps its
 * slider's own numbers, so its input holds the value itself (kit keep, check's set:).
 */
export interface ShownParam {
	param: SimParam;
	values: number[];
	texts: string[];
	start: number;
	range?: { min: number; step: number; digits: number };
}

export const simFail = (sim: string, message: string): never => {
	throw new Error(`<Sim id="${sim}"> ${message}`);
};

/** Whether a param's control stays hidden: `control: false`, or a knob drags it (`dragged`) and it does not ask for `control`. */
export const controlHidden = (s: ShownParam, dragged: Set<string>): boolean =>
	s.param.control === false || (dragged.has(s.param.id) && !s.param.control);

/** `param` as its control shows it, or pack's error saying what to write. */
export function shownParam(sim: string, param: SimParam): ShownParam {
	if (!(param.id && param.label)) {
		return simFail(
			sim,
			"every param needs an id, which keeps its value across reloads, and a label",
		);
	}
	const failed = (message: string) => simFail(sim, `param "${param.id}": ${message}`);
	if ("range" in param) {
		const range = rangeControl(failed, param.range, param.format);
		const { min, step, digits, texts } = range;
		const values = texts.map((_, i) => +(min + i * step).toFixed(digits));
		const at = Math.round(((param.value ?? min) - min) / step);
		return { param, values, texts, start: Math.min(Math.max(at, 0), texts.length - 1), range };
	}
	const choice = "choice" in param;
	// A list without texts writes its numbers as they are.
	const texts = choice ? param.choice : (param.texts ?? param.values.map(String));
	const values = param.values ?? texts.map((_, i) => i);
	if (texts.length < 2 || values.length !== texts.length) {
		return failed(
			choice
				? "choice needs two or more texts, and values, when given, one per text"
				: "values need two or more, and texts, when given, one per value",
		);
	}
	const start = param.value === undefined ? 0 : values.indexOf(param.value);
	if (start < 0) {
		return failed(
			`value ${param.value} is not one of the values p gets (${values.join(", ")}): start on one of them`,
		);
	}
	return { param, values, texts: [...texts], start };
}

/** The values params start at, by id. */
export const startValues = (shown: ShownParam[]): SimValues =>
	Object.fromEntries(shown.map((s) => [s.param.id, s.values[s.start] ?? 0]));

/** p with `param` set to its value at index `i` (clamped to its list), or p itself when that is the value it has. */
export function pickIndex(old: SimValues, shown: ShownParam, i: number): SimValues {
	const picked = shown.values[Math.min(Math.max(Math.round(i), 0), shown.values.length - 1)];
	return picked === undefined || old[shown.param.id] === picked
		? old
		: { ...old, [shown.param.id]: picked };
}

/** p with each param `asks` names set to the value its control offers nearest the one asked. */
export function nearestValues(
	old: SimValues,
	shown: Map<string, ShownParam>,
	asks: SimValues,
): SimValues {
	let p = old;
	for (const [id, want] of Object.entries(asks)) {
		const param = shown.get(id);
		if (param) {
			let best = 0;
			param.values.forEach((value, i) => {
				if (Math.abs(value - want) < Math.abs((param.values[best] ?? 0) - want)) {
					best = i;
				}
			});
			p = pickIndex(p, param, best);
		}
	}
	return p;
}

/** One param's control: a Slider over its range or list, or a Choice; `value` is p's value for it. */
export function ParamControl({
	sim,
	shown,
	value,
	set,
}: {
	sim: string;
	shown: ShownParam;
	value: number;
	set: (update: (old: SimValues) => SimValues) => void;
}) {
	const { param, values, texts, range } = shown;
	const id = `${sim}-${param.id}`;
	const index = Math.max(0, values.indexOf(value));
	const pick = (i: number) => set((old) => pickIndex(old, shown, i));
	if ("choice" in param) {
		return <Choice {...{ id, label: param.label, texts, value: index }} onChange={pick} />;
	}
	const text = texts[index] ?? "";
	if (range) {
		const { min, step, digits } = range;
		return (
			<Slider
				{...{ id, label: param.label, min, step, text }}
				max={(min + (texts.length - 1) * step).toFixed(digits)}
				value={(min + index * step).toFixed(digits)}
				onInput={(v) => pick((v - min) / step)}
			/>
		);
	}
	return (
		<Slider
			{...{ id, label: param.label, min: 0, max: values.length - 1, step: 1, value: index, text }}
			onInput={pick}
		/>
	);
}

/**
 * The params' controls under the figure, and the speed switch when the Sim offers speeds. A param a knob drags keeps its control
 * hidden (keep restores it, check's set: moves it, and the knob follows), unless it asks for `control`.
 */
export function SimControls({
	id,
	shown,
	knobbed,
	values,
	setValues,
	speeds,
	speed,
	setSpeed,
}: {
	id: string;
	shown: ShownParam[];
	knobbed: string;
	values: SimValues;
	setValues: (update: (old: SimValues) => SimValues) => void;
	speeds: number[] | undefined;
	speed: number;
	setSpeed: (speed: number) => void;
}) {
	const dragged = new Set(knobbed.split(" "));
	const hide = (s: ShownParam) => controlHidden(s, dragged);
	const control = (param: ShownParam) => (
		<ParamControl sim={id} shown={param} value={values[param.param.id] ?? 0} set={setValues} />
	);
	const open = shown.filter((s) => !hide(s));
	const kept = shown.filter(hide);
	return (
		<>
			{(open.length > 0 || speeds) && (
				<div class="controls" style={`--fields: ${open.length + (speeds ? 1 : 0)}`}>
					{open.map(control)}
					{speeds && (
						<Choice
							id={`${id}-speed`}
							label={leafText("speed")}
							texts={speeds.map(speedText)}
							value={Math.max(0, speeds.indexOf(speed))}
							onChange={(i) => setSpeed(speeds[i] ?? 1)}
						/>
					)}
				</div>
			)}
			{kept.length > 0 && <div hidden>{kept.map(control)}</div>}
		</>
	);
}
