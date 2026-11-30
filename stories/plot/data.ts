/* Made-up data for the Plot story: a day of solar output and use, a spectrum, and a few small bar sets. */

const HOURS = Array.from({ length: 49 }, (_, i) => 6 + i / 2);
const sun = (t: number) => Math.max(0, 4.2 * Math.sin(((t - 6) / 14) * Math.PI));
const use = (t: number) =>
	0.6 + 1.4 * Math.exp(-(((t - 19) / 2) ** 2)) + 0.5 * Math.exp(-(((t - 8) / 1.2) ** 2));
const round = (v: number) => Math.round(v * 100) / 100;

/** Two named lines, the page's in the accent, with a marker and a note. */
export const DAY = {
	series: [
		{
			name: "Roof",
			type: "line",
			color: "var(--accent)",
			data: HOURS.map((t) => [t, round(sun(t))]),
		},
		{ name: "House", type: "line", data: HOURS.map((t) => [t, round(use(t))]) },
	],
	x: { min: 6, max: 30, step: 6, labels: ["06:00", "12:00", "18:00", "00:00", "06:00"] },
	y: { min: 0, name: "kW", format: { digits: 1 } },
	marks: [
		{ x: 20, label: "sunset" },
		{ at: [13, round(sun(13))], label: "peak 4.2 kW" },
	],
};

/** The region between two lines, filled, and a span on top. */
export const REGION = {
	series: DAY.series,
	x: DAY.x,
	y: DAY.y,
	marks: [
		{ x: [9, 17], between: ["Roof", "House"], fill: "accent", label: "to the battery" },
		{ x: [20, 30], label: "night" },
	],
};

/** A spectrum: odd harmonics falling off as 1/n, values on the stems. */
export const STEMS = {
	series: [
		{
			name: "Amplitude",
			type: "stem",
			data: [1, 3, 5, 7, 9].map((n) => [n, round(1 / n)]),
			label: { digits: 2 },
		},
	],
	x: { min: 0, max: 10, name: "harmonic" },
	y: { min: 0, max: 1.2 },
};

/** An arrow from one point to another: a peak that moves. */
export const ARROW = {
	series: [
		{ name: "Before", type: "line", data: HOURS.map((t) => [t, round(sun(t) * 0.7)]) },
		{
			name: "After",
			type: "line",
			color: "var(--accent)",
			data: HOURS.map((t) => [t, round(sun(t - 2))]),
		},
	],
	x: DAY.x,
	y: DAY.y,
	marks: [{ from: [13, 2.94], to: [15, 4.2], label: "two hours later" }],
};

export const QUARTERS = ["Q1", "Q2", "Q3", "Q4"];

/** Bars side by side, values printed. */
export const BARS = {
	categories: QUARTERS,
	series: [
		{ name: "Last year", type: "bar", data: [12, 18, 15, 21], label: true },
		{ name: "This year", type: "bar", color: "var(--accent)", data: [14, 22, 19, 26], label: true },
	],
	y: { min: 0 },
};

/** Horizontal bars in the accent's states, with a marker. */
export const STATES = {
	categories: [
		{ name: "Heat pump", note: "4,200 EUR" },
		{ name: "Battery", note: "6,800 EUR" },
		{ name: "Insulation", note: "3,100 EUR" },
	],
	horizontal: true,
	series: [
		{
			name: "Payback",
			type: "bar",
			data: [9, 14, 6],
			fill: ["accent", "hollow", "hatch"],
			label: { unit: " y" },
		},
	],
	marks: [{ x: 12, label: "warranty" }],
	x: { min: 0, max: 16, name: "years" },
};

/** Stacked bars, one category picked: its bars framed, the legend its key. */
export const PICKED = {
	categories: QUARTERS,
	stack: true,
	pick: 2,
	series: [
		{ name: "Roof", type: "bar", color: "var(--accent)", data: [3, 7, 8, 2] },
		{ name: "Grid", type: "bar", data: [9, 4, 3, 10] },
	],
	y: { min: 0, name: "MWh" },
};

/** The legend in place of the names, its entries switching the series. */
export const LEGEND = { ...DAY, marks: [], legend: true };
