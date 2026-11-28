/*
 * The controls of Explore and Controls as the page writes them, checked and turned into what the islands get: each control's
 * texts and values, and the index of the value it starts on. Runs in pack (and in the browser for an Explore inside a client
 * component). Sim reads its ranges with rangeControl, so a slider writes its number the same way in both.
 */
import type { ExploreControl } from "./explore-view.tsx";
import { numberText } from "./format.ts";

/** One control as the page writes it. */
export type ExploreControlProps = { id: string; label: string } & (
	| { range: readonly [number, number, number]; value?: number; format?: NumberFormat }
	| {
			choice: readonly string[] | Readonly<Record<string, string>>;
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
		const [values, texts] = Array.isArray(spec.choice)
			? [[...spec.choice], [...spec.choice]]
			: [Object.keys(spec.choice), Object.values(spec.choice)];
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
