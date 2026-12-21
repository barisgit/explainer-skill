/* The page's one figure form: a place's yearly change in generation as a muted column, the wind-and-solar part of it an
   accent column in front. Overlaid rather than stacked, so a year that shrank while wind and solar grew (2009, 2020)
   still draws both true. Plot cannot overlay or stack mixed signs, hence Chart. The columns cover the last twenty years,
   so a label every fifth year, or every tenth on a phone, falls on the last one. */
import { fmt, type Place, steps, Y1 } from "./model.ts";

const tenth = (v: number) => Math.round(v * 10) / 10;
/** Years shown before the last, and the years between two axis labels: a multiple, so the last year carries one. */
const SPAN = 20;
const EVERY = 5;
/** The widest chart whose years are too close for that: every tenth is labelled there. It is the phone drawing's, kit Chart. */
const NARROW = 440;
/** The share of the values' range under which the last two ends stand less than a line of text apart. */
const TOUCHING = 0.1;
/** The room a character of a label takes, in px, a little over Geist's average. */
const CHAR = 6.7;

/** The year axis with one label in `every`. */
const years = (every: number) => ({ axisLabel: { interval: every - 1 } });

/** The Chart option for a place; the last year's two values are printed beside the ends of its columns. */
export function addedOption(place: Place) {
	const rows = steps(place).filter((r) => r.year >= Y1 - SPAN);
	const last = rows.length - 1;
	const { total = 0, windSolar = 0 } = rows.at(-1) ?? {};
	const texts = { total: `${fmt(total)} total`, windSolar: `${fmt(windSolar)} wind and solar` };
	const values = rows.flatMap((r) => [r.total, r.windSolar, 0]);
	// Ends less than about a line apart share one label, the higher value's line first.
	const together =
		Math.abs(total - windSolar) < TOUCHING * (Math.max(...values) - Math.min(...values));
	const both = total < windSolar ? [texts.windSolar, texts.total] : [texts.total, texts.windSolar];
	// At the column's end (a value under 0 ends at the bottom): beside its middle, the total would stand by the wind and solar
	// in front of it.
	const label = (value: number, text: string) => ({
		show: text !== "",
		position: ["100%", value < 0 ? "100%" : 0],
		padding: [0, 0, 0, 6],
		align: "left",
		verticalAlign: "middle",
		formatter: text,
	});
	const column = (
		name: string,
		color: string,
		value: (r: (typeof rows)[number]) => number,
		mark: ReturnType<typeof label>,
	) => ({
		name,
		type: "bar",
		barGap: "-100%",
		itemStyle: { color },
		data: rows.map((r, i) =>
			i === last ? { value: tenth(value(r)), label: mark } : tenth(value(r)),
		),
	});
	return {
		// Room on the right for the longer label.
		grid: { top: 12, left: 8, right: texts.windSolar.length * CHAR, bottom: 8 },
		xAxis: { type: "category", data: rows.map((r) => String(r.year)) },
		yAxis: { type: "value" },
		series: [
			column(
				"Generation added",
				"var(--rule-strong)",
				(r) => r.total,
				label(total, together ? both.join("\n") : texts.total),
			),
			column(
				"Wind and solar",
				"var(--accent)",
				(r) => r.windSolar,
				label(windSolar, together ? "" : texts.windSolar),
			),
		],
		media: [
			{ query: { maxWidth: NARROW }, option: { xAxis: years(2 * EVERY) } },
			{ option: { xAxis: years(EVERY) } },
		],
	};
}
