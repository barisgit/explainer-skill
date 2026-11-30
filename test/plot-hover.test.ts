import { expect, test } from "bun:test";
import { runKitPart } from "../skills/explainer/src/kit.ts";
import { plotDraw, texts, width } from "./plot-draw.ts";

/** plot.js's hover part as pack runs it (kit/parts/plot/hover.ts). */
const hover = (
	runKitPart("plot/hover.ts", "PlotHover") as (env: { lang: () => string }) => {
		markup(
			option: object,
			frame: object,
			shown: boolean[],
			at: number,
			width: (s: unknown) => number,
			size: number,
		): string;
	}
)({ lang: () => "en" });

const DAY = {
	x: { min: 0, max: 24, step: 6 },
	y: { min: 0, max: 4 },
	series: [
		{
			name: "roof",
			data: [0, 6, 12, 18, 24].map((x) => [x, Math.max(0, 3 - Math.abs(x - 12) / 3)]),
		},
		{ name: "house", data: [0, 6, 12, 18, 24].map((x) => [x, 1]) },
	],
};

/** What the pointer at px `at` shows over a 600 by 300 drawing of `option`, its series shown as `shown` says. */
const under = (option: typeof DAY, at: number, shown = option.series.map(() => true)) => {
	const frame = plotDraw.points(option, 600, 300, width, shown);
	if (!frame) {
		throw new Error("no frame");
	}
	return {
		frame: frame as { L: number; R: number; xa: { at(v: number): number } },
		svg: hover.markup(option, frame, shown, at, width, 13),
	};
};

test("the hairline sits on the data x nearest the pointer, with one value per shown line and the x on a tag", () => {
	const { frame } = under(DAY, 0);
	const { svg } = under(DAY, frame.xa.at(12) + 20);
	const x = frame.xa.at(12);
	expect(svg).toContain(`<line class="hover-rule" x1="${+x.toFixed(1)}"`);
	expect(
		texts(svg, "hover-value")
			.map((t) => t.text)
			.sort(),
	).toEqual(["1", "3"]);
	expect(texts(svg, "hover-x").map((t) => t.text)).toEqual(["12"]);
	expect(svg.match(/class="hover-dot"/g)).toHaveLength(2);

	// A switched-off line has no dot or value.
	const one = under(DAY, x, [true, false]).svg;
	expect(texts(one, "hover-value").map((t) => t.text)).toEqual(["3"]);
	expect(one.match(/class="hover-dot"/g)).toHaveLength(1);
});

test("no x tag where the axis writes texts of its own or none; nothing off the plot", () => {
	const at = under(DAY, 0).frame.xa.at(6);
	for (const labels of [false, ["night", "dawn", "noon", "dusk", "night"]]) {
		const { svg } = under({ ...DAY, x: { ...DAY.x, labels } } as typeof DAY, at);
		expect(svg).toContain("hover-rule");
		expect(svg).not.toContain("hover-tag");
		expect(svg).not.toContain("hover-x");
	}
	const { frame } = under(DAY, 0);
	expect(under(DAY, frame.R + 40).svg).toBe("");
	expect(under(DAY, frame.L - 40).svg).toBe("");
});
