/* Made-up data for the Chart story. */

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
const wave = (h: number, peak: number, at: number) =>
	Math.round(peak * Math.exp(-(((h - at) / 4) ** 2)) + 40);

/** Two named lines (names at their ends), a marker, an axis tooltip. */
export const LINES = {
	grid: { top: 24, left: 8, right: 16, bottom: 8 },
	tooltip: { trigger: "axis" },
	xAxis: { type: "category", data: HOURS, boundaryGap: false },
	yAxis: { type: "value" },
	series: [
		{
			name: "Web",
			type: "line",
			color: "var(--accent)",
			data: HOURS.map((_, h) => wave(h, 260, 14)),
			markLine: { data: [{ xAxis: "18:00", name: "Release" }], label: { formatter: "{b}" } },
		},
		{ name: "API", type: "line", data: HOURS.map((_, h) => wave(h, 160, 10)) },
	],
};

/** Bars with a legend and an item tooltip. */
export const BARS = {
	grid: { top: 16, left: 8, right: 8, bottom: 8 },
	legend: {},
	tooltip: {},
	xAxis: { type: "category", data: ["Q1", "Q2", "Q3", "Q4"] },
	yAxis: { type: "value" },
	series: [
		{ name: "Last year", type: "bar", data: [12, 18, 15, 21] },
		{ name: "This year", type: "bar", color: "var(--accent)", data: [14, 22, 19, 26] },
	],
};

/** Scatter: latency against load. */
export const SCATTER = {
	grid: { top: 32, left: 8, right: 48, bottom: 8 },
	tooltip: {},
	xAxis: { type: "value", name: "req/s" },
	yAxis: { type: "value", name: "ms" },
	series: [
		{
			type: "scatter",
			color: "var(--accent)",
			data: Array.from({ length: 30 }, (_, i) => {
				const load = 20 + i * 10;
				return [load, Math.round(18 + (load / 120) ** 3 + ((i * 37) % 11))];
			}),
		},
	],
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SLOTS = ["00", "04", "08", "12", "16", "20"];

/** Heatmap with a continuous visual map from the tone to the accent. */
export const HEAT = {
	grid: { top: 8, left: 8, right: 8, bottom: 56 },
	tooltip: {},
	xAxis: { type: "category", data: SLOTS },
	yAxis: { type: "category", data: DAYS },
	visualMap: {
		min: 0,
		max: 100,
		orient: "horizontal",
		left: "center",
		bottom: 0,
		inRange: { color: ["var(--sunken)", "var(--accent)"] },
	},
	series: [
		{
			type: "heatmap",
			data: DAYS.flatMap((_, d) =>
				SLOTS.map((_, s) => [
					s,
					d,
					Math.round(d < 5 ? 20 + 70 * Math.sin((s / 5) * Math.PI) : 10 + 6 * s),
				]),
			),
		},
	],
};

/** Treemap: one item in the accent. */
export const TREE = {
	tooltip: {},
	series: [
		{
			type: "treemap",
			roam: false,
			nodeClick: false,
			breadcrumb: { show: false },
			data: [
				{ name: "node_modules", value: 620, itemStyle: { color: "var(--accent)" } },
				{ name: "dist", value: 140 },
				{ name: "src", value: 90 },
				{ name: ".git", value: 210 },
				{ name: "media", value: 70 },
			],
		},
	],
};
