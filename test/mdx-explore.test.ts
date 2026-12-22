import { afterAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { Cdp } from "../skills/explainer/src/cdp.ts";
import {
	act,
	FRAMES,
	inPage,
	load,
	packedMdx,
	packMdx,
	runCli,
	scratch,
	WIDTHS,
} from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

/**
 * Model code as an author writes it: the envelope frame for a modulation index, `points` points per line, its readout JSX and
 * its tick labels a function. As a "use client" module it runs in the browser; without the line, pack computes every frame.
 */
const model = (points: number, client: boolean) => `${client ? '"use client";\n' : ""}
const ts = Array.from({ length: ${points} }, (_, i) => (2 * i) / ${points - 1});
export function envelope(m: number) {
	const g = (t: number) => 1 + m * Math.cos(2 * Math.PI * t);
	return {
		plot: { y: { format: ${client ? '(v: number) => v.toFixed(1) + " V"' : '{ digits: 1, unit: "V" }'} }, series: [
			{ name: "g(t)", type: "line", data: ts.map((t) => [t, g(t)]) },
			{ name: "|g(t)|", type: "line", dash: true, data: ts.map((t) => [t, Math.abs(g(t))]) },
		] },
		readout: <>Follows g(t): <strong>{m <= 1 ? "yes" : "no"}</strong></>,
	};
}
`;

/** A slider over the envelope from `module`, its controls kept across reloads by keep.js with annotations disabled. */
const slider = (module: string) => `---
reply: false
---
import { Explore } from "kit";
import { envelope } from "./${module}";

# Envelope

<Explore id="env" label="Envelope" controls={[{ id: "m", label: "Modulation index m", range: [0, 1.5, 0.05], value: 0.5 }]}
  base={{ plot: { y: { min: -1, max: 2.6 } }, caption: "Two periods of the tone." }} frame={envelope} />
`;

/** Two charts of hours by phase or person, with the reserve shown or hidden, and a stats row that toggles add to. */
const CHOICES = `import { Explore } from "kit";

export const bars = (names, reserve) => ({ xAxis: { type: "category", data: names }, yAxis: {},
  series: [{ type: "bar", data: names.map(() => 2) }, ...(reserve ? [{ type: "bar", data: names.map(() => 1) }] : [])] });

# Plan

<Explore id="plan" label="Hours" controls={[{ id: "by", label: "By", choice: { phase: "Phase", person: "Person" }, value: "person" }, { id: "hide", label: "Hide the reserve", toggle: true }]}
  frame={(by, hide) => ({ chart: bars(by === "phase" ? ["a", "b"] : ["x", "y", "z"], !hide) })} />

<Explore id="sum" controls={[{ id: "a", label: "Option A", toggle: true }, { id: "b", label: "Option B", toggle: true, value: true }]}
  base={{ stats: { "Fits": "yes" } }}
  frame={(a, b) => ({ stats: { "Total": \`\${100 + 20 * a + 35 * b} h\`, ...(a && b ? { "Fits": "no" } : {}) } })} />
`;

/** Writes the models: client.tsx runs in the browser, packed.tsx and dense.tsx (1001 points a line) in pack. */
function writeModels() {
	dir.write("client.tsx", model(201, true));
	dir.write("packed.tsx", model(201, false));
	dir.write("dense.tsx", model(1001, false));
}

/** Packs `source` as `<name>.mdx` beside the models; returns the output path and its HTML. */
async function pack(name: string, source: string) {
	writeModels();
	const output = await packedMdx(dir, name, source);
	return { output, html: readFileSync(output, "utf8") };
}

/** The pack's exit code and message for a page with `body`. */
async function failure(name: string, body: string) {
	writeModels();
	const source = `import { Explore, Plot } from "kit";\n\n# Fails\n\n${body}\n`;
	const { result } = await packMdx(dir, name, source);
	return [result.code, result.stderr.trim()];
}

/** Presses a key on the focused element, as a reader does. */
async function press(cdp: Cdp, key: string, keyCode: number) {
	for (const type of ["rawKeyDown", "keyUp"]) {
		await cdp.send("Input.dispatchKeyEvent", {
			type,
			key,
			code: key,
			windowsVirtualKeyCode: keyCode,
		});
	}
	await cdp.evaluate(`${FRAMES}.then(() => ${FRAMES})`, true);
}

/** The slider page as the reader sees it: the slider, its output, the readout, the plot's first line and the caption. */
const SLIDER_STATE = `[document.getElementById("m").value, document.querySelector("output[for=m]").textContent,
	document.querySelector("#env > [data-readout]").textContent, document.querySelector("#env svg path.line")?.getAttribute("d").length > 100,
	document.querySelector("#env svg path.line")?.getAttribute("d") === window.firstLine, document.querySelector("#env figcaption").textContent]`;

describe("Explore client validation", () => {
	test("large client-frame products validate at most 256 combinations without enumerating the product", async () => {
		dir.write(
			"bounded.ts",
			`"use client";
let calls = 0;
export function bounded(...values: number[]) {
	// Validation gets 256 calls, then the island renders the starting frame once.
	if (typeof document === "undefined" && ++calls > 257) throw new Error("validation exceeded 256 frames");
	return { readout: values.join(",") };
}
`,
		);
		// Large enough to expose exhaustive traversal, small enough for a regression to fail without exhausting memory.
		const controls = Array.from(
			{ length: 3 },
			(_, i) => `{ id: "bounded-${i}", label: "Value ${i}", range: [0, 20, 1], value: 7 }`,
		).join(",");
		const { result, output } = await packMdx(
			dir,
			"bounded",
			`import { Explore } from "kit";
import { bounded } from "./bounded.ts";

# Bounded

<Explore id="bounded" controls={[${controls}]} frame={bounded} />
`,
		);
		expect([result.code, result.stderr.trim()]).toEqual([0, ""]);
		const readout = await inPage(output, (cdp) =>
			act(
				cdp,
				`const v = document.getElementById("bounded-2"); v.value = "8"; v.dispatchEvent(new Event("input", { bubbles: true }))`,
				`document.querySelector("#bounded > [data-readout]").textContent`,
			),
		);
		expect(readout).toBe("7,7,8");
	});

	test("client validation includes defaults, endpoints and a deterministic stride, and checks small products exhaustively", async () => {
		for (const [max, target] of [
			[20, [7, 7, 7]],
			[20, [0, 0, 0]],
			[20, [20, 20, 20]],
			[20, [0, 1, 15]], // First interior stride point in the 21^3 product.
			[2, [1, 1, 1]], // Neither an endpoint nor a default, in a small product.
		] as const) {
			dir.write(
				"sampled.ts",
				`"use client";
export function sampled(...values: number[]) {
	if (values.join(",") === "${target.join(",")}") throw new Error("checked sample");
	return { readout: values.join(",") };
}
`,
			);
			const controls = ["a", "b", "c"]
				.map(
					(id) =>
						`{ id: "${id}", label: "${id}", range: [0, ${max}, 1], value: ${max === 20 ? 7 : 0} }`,
				)
				.join(",");
			const { result } = await packMdx(
				dir,
				"sampled",
				`import { Explore } from "kit";
import { sampled } from "./sampled.ts";

# Sampled

<Explore controls={[${controls}]} frame={sampled} />
`,
			);
			expect([result.code, result.stderr]).toEqual([
				1,
				expect.stringContaining(`frame(${target.join(", ")}) threw: checked sample`),
			]);
		}
	});
});

describe("Explore", () => {
	test("a slider whose frame a client module exports computes it in the browser: keyboard, input events, a phone, kept across a reload", async () => {
		const { output, html } = await pack("slider", slider("client.tsx"));
		expect(html).toContain("plot: small line, stem and bar plots");
		expect(html).not.toContain("Apache ECharts");
		expect(html).toContain("keep: ");
		expect(html).not.toContain("reply: reader notes");
		const islands =
			/<script type="application\/json" id="explainer-islands">(.*?)<\/script>/s.exec(html)?.[1] ??
			"";
		// The page carries the controls and a reference to envelope, not 31 frames of points.
		expect(islands.length).toBeLessThan(2_000);
		for (const viewport of WIDTHS) {
			const state = await inPage(
				output,
				async (cdp) => {
					const first = await act(
						cdp,
						`window.firstLine = document.querySelector("#env svg path.line").getAttribute("d")`,
						`[...${SLIDER_STATE}, [...document.querySelectorAll("#env svg text")].some((t) => t.textContent === "1.0 V")]`,
					);
					await cdp.evaluate(`document.getElementById("m").focus()`);
					await press(cdp, "ArrowRight", 39);
					const keyed = await cdp.evaluate(SLIDER_STATE);
					const dragged = await act(
						cdp,
						`const m = document.getElementById("m"); m.value = "1.5"; m.dispatchEvent(new Event("input", { bubbles: true }))`,
						SLIDER_STATE,
					);
					await load(cdp);
					return { first, keyed, dragged, reloaded: await cdp.evaluate(SLIDER_STATE) };
				},
				viewport,
			);
			const caption = "Two periods of the tone.";
			expect(state).toEqual({
				first: ["0.5", "0.50", "Follows g(t): yes", true, true, caption, true],
				keyed: ["0.55", "0.55", "Follows g(t): yes", true, false, caption],
				dragged: ["1.5", "1.50", "Follows g(t): no", true, false, caption],
				reloaded: ["1.5", "1.50", "Follows g(t): no", true, false, caption],
			});
		}
	}, 60_000);

	test("a choice and a toggle switch a chart between frames computed in pack, and toggles alone switch a stats row", async () => {
		const { output, html } = await pack("choices", CHOICES);
		expect(html).toContain("Apache ECharts");
		expect(html).not.toContain("plot: small line, stem and bar plots");
		const chart = `(() => { const o = echarts.getInstanceByDom(document.querySelector("#plan .chart")).getOption(); return o.xAxis[0].data.join("") + " " + o.series.length; })()`;
		const stats = `[...document.querySelectorAll("#sum .stat")].map((s) => s.textContent).join()`;
		const state = await inPage(output, async (cdp) => ({
			start: [await cdp.evaluate(chart), await cdp.evaluate(stats)],
			chosen: await act(cdp, `document.getElementById("by-0").click()`, chart),
			hidden: await act(cdp, `document.getElementById("hide").click()`, chart),
			both: await act(cdp, `document.getElementById("a").click()`, stats),
		}));
		expect(state).toEqual({
			start: ["xyz 2", "Fitsyes,Total135 h"],
			chosen: "ab 2",
			hidden: "ab 1",
			both: "Fitsno,Total155 h",
		});
	}, 30_000);

	test("frames pack computes are JSON and at most 100 KB, and a frame it cannot draw fails the pack, each saying what to change", async () => {
		const controls = `controls={[{ id: "m", label: "m", range: [0, 1.5, 0.05] }]}`;
		const explore = (module: string, frame: string) =>
			`import { envelope } from "./${module}";\n\n<Explore label="E" ${controls} frame={${frame}} />`;
		// 31 frames of two 201-point lines: rounded and kept as differences from the first, they fit.
		expect(await failure("fits", explore("packed.tsx", "envelope"))).toEqual([0, ""]);
		expect(await failure("dense", explore("dense.tsx", "envelope"))).toEqual([
			1,
			expect.stringMatching(
				/<Explore> frames would take \d+ KB of the page: export frame from a module whose first line is "use client"/,
			),
		]);
		const formatted = `(m) => ({ plot: { ...envelope(m).plot, y: { format: (v) => v + " V" } } })`;
		expect(await failure("function", explore("packed.tsx", formatted))).toEqual([
			1,
			expect.stringContaining("<Explore> frame(0).plot.y.format is not JSON"),
		]);
		const throws = `(m) => { if (m > 1) throw new Error("no envelope"); return envelope(m); }`;
		expect(await failure("throws", explore("packed.tsx", throws))).toEqual([
			1,
			expect.stringContaining("<Explore> frame(1.05) threw: no envelope"),
		]);
		expect(
			await failure(
				"steps",
				`<Explore controls={[{ id: "m", label: "m", range: [0, 1, 0.3] }]} frame={() => ({})} />`,
			),
		).toEqual([1, expect.stringContaining("needs max to be min plus whole steps")]);
	}, 30_000);
});

/** A range written in steps of 1e-7, as `String` writes them: its frame from a client module (#client), then computed in pack (#packed). */
const TINY = `import { Explore } from "kit";
import { tiny } from "./tiny.tsx";

# Tiny

<Explore id="client" label="Tiny" controls={[{ id: "client-v", label: "v", range: [0, 0.0000003, 0.0000001] }]} frame={tiny} />

<Explore id="packed" label="Tiny" controls={[{ id: "packed-v", label: "v", range: [0, 0.0000003, 0.0000001] }]}
  frame={(v) => ({ readout: \`Value \${v}\` })} />
`;

describe("Explore ranges", () => {
	test("a range in steps too small for plain decimals moves through its values, in frames the browser or pack computes", async () => {
		dir.write(
			"tiny.tsx",
			`"use client";\nexport const tiny = (v: number) => ({ readout: "Value " + v });\n`,
		);
		const { output } = await pack("tiny", TINY);
		const seen = (id: string) =>
			`[document.querySelector("output[for=${id}-v]").textContent, document.querySelector("#${id} > [data-readout]").textContent]`;
		const moved = (id: string) =>
			`const v = document.getElementById("${id}-v"); v.value = "0.0000002"; v.dispatchEvent(new Event("input", { bubbles: true }))`;
		const state = await inPage(output, async (cdp) => ({
			client: [await cdp.evaluate(seen("client")), await act(cdp, moved("client"), seen("client"))],
			packed: [await cdp.evaluate(seen("packed")), await act(cdp, moved("packed"), seen("packed"))],
		}));
		const expected = [
			["0.0000000", "Value 0"],
			["0.0000002", "Value 2e-7"],
		];
		expect(state).toEqual({ client: expected, packed: expected });
	}, 30_000);
});

describe("client exports as props", () => {
	test("a function a client module exports reaches a client component from the page; one from another module fails the pack", async () => {
		const volts = 'export const volts = (v: number) => v + " V";\n';
		dir.write("volts.ts", `"use client";\n${volts}`);
		dir.write("plain.ts", volts);
		const plot = (module: string) =>
			`import { Plot } from "kit";\nimport { volts } from "./${module}";\n\n# Volts\n\n<Plot id="v" label="Volts" option={{ y: { format: volts }, series: [{ type: "line", data: [[0, 1], [1, 2]] }] }} />\n`;
		const { output } = await pack("volts", plot("volts.ts"));
		const ticks = await inPage(output, (cdp) =>
			cdp.evaluate(
				`[...document.querySelectorAll("#v svg text")].some((t) => t.textContent === "1.5 V")`,
			),
		);
		expect(ticks).toBe(true);
		const failed = await runCli([
			"pack",
			dir.write("plain.mdx", plot("plain.ts")),
			"-o",
			dir.path("plain.out.html"),
		]);
		expect([failed.code, failed.stderr]).toEqual([
			1,
			expect.stringContaining(
				'<Plot option.y.format> is a function, but props from the page to a client component must be JSON or functions a "use client" module exports',
			),
		]);
	}, 30_000);

	test("a client export inside an object with no prototype reaches the client component, as JSON in one does", async () => {
		dir.write("volts-bare.ts", '"use client";\nexport const volts = (v: number) => v + " V";\n');
		const { output } = await pack(
			"volts-bare",
			`import { Plot } from "kit";\nimport { volts } from "./volts-bare.ts";\n\nexport const y = Object.assign(Object.create(null), { format: volts });\n\n# Volts\n\n<Plot id="v" label="Volts" option={{ y, series: [{ type: "line", data: [[0, 1], [1, 2]] }] }} />\n`,
		);
		const ticks = await inPage(output, (cdp) =>
			cdp.evaluate(
				`[...document.querySelectorAll("#v svg text")].some((t) => t.textContent === "1.5 V")`,
			),
		);
		expect(ticks).toBe(true);
	}, 30_000);
});

describe("Explore readout", () => {
	test("block content in a readout stays inside it, in a frame pack computes and in one the browser runs", async () => {
		dir.write(
			"block.tsx",
			`"use client";\nexport const block = (v: number) => ({ readout: <div class="big">Value {v}</div>, plot: { series: [{ type: "line", data: [[0, 1], [1, v]] }] } });\n`,
		);
		const page = (id: string, frame: string) =>
			`<Explore id="${id}" label="Block" controls={[{ id: "${id}-v", label: "v", range: [1, 3, 1] }]} frame={${frame}} />`;
		const { output } = await pack(
			"block",
			`import { Explore } from "kit";\nimport { block } from "./block.tsx";\n\n# Block\n\n${page("client", "block")}\n\n${page("packed", '(v) => ({ readout: <div class="big">Value {v}</div>, plot: { series: [{ type: "line", data: [[0, 1], [1, v]] }] } })')}\n`,
		);
		const state = await inPage(output, (cdp) =>
			cdp.evaluate(
				`["client", "packed"].map((id) => { const big = document.querySelector("#" + id + " [data-readout] > .big"); return [big?.textContent, !!document.querySelector("#" + id + " svg"), big?.closest("p") === null]; })`,
			),
		);
		expect(state).toEqual([
			["Value 1", true, true],
			["Value 1", true, true],
		]);
	}, 30_000);
});

describe("Explore layout", () => {
	test("the controls, readout, figure, stats and caption share one start edge, in the column, wide, and in a figure centred by its id (#182)", async () => {
		const figure = (id: string) =>
			`<Explore id="${id}" label="Bars" controls={[{ id: "c-${id}", label: "Set", choice: ["a", "b"] }]} base={{ caption: "Two sets." }} frame={(c) => ({ readout: "Set " + c, stats: { Total: "3" }, plot: { categories: ["x", "y"], series: [{ name: "Count", type: "bar", data: [1, 2] }] } })} />`;
		dir.write("centred.css", "#centred { max-inline-size: 20rem; margin-inline: auto; }\n");
		const { output } = await pack(
			"edges",
			`import { Explore } from "kit";
import "./centred.css";

# Edges

${figure("column")}

<div class="wide">

${figure("stage")}

</div>

${figure("centred")}
`,
		);
		const edges = `["column", "stage", "centred"].map((id) => {
			const fig = document.getElementById(id);
			const start = (el) => el.getBoundingClientRect().left;
			const parts = [".controls", "[data-readout]", ".chart", ".stats", "figcaption"].map((part) => start(fig.querySelector(part)));
			const box = fig.getBoundingClientRect();
			const around = fig.parentElement.getBoundingClientRect();
			return { off: parts.map((x) => Math.round(Math.abs(x - box.left))), aside: Math.round(Math.abs(box.left + box.width / 2 - around.left - around.width / 2)) };
		})`;
		for (const viewport of WIDTHS) {
			const found = await inPage(output, (cdp) => cdp.evaluate<object[]>(edges), viewport);
			expect(found).toEqual([
				expect.objectContaining({ off: [0, 0, 0, 0, 0] }),
				expect.objectContaining({ off: [0, 0, 0, 0, 0] }),
				{ off: [0, 0, 0, 0, 0], aside: 0 },
			]);
		}
	}, 30_000);
});

describe("Explore control rows", () => {
	test("four short toggles stay in one row, in order, on a phone", async () => {
		const bits = [3, 2, 1, 0]
			.map((n) => `{ id: "a${n}", label: "A(${n})", toggle: true }`)
			.join(", ");
		const { output } = await pack(
			"bits",
			`import { Explore } from "kit";\n\n# Bits\n\n<Explore id="bits" label="Bits" controls={[${bits}]} frame={() => ({ readout: "x" })} />\n`,
		);
		const phone = WIDTHS[1];
		if (!phone) {
			throw new Error("no phone width");
		}
		const tops = await inPage(
			output,
			(cdp) =>
				cdp.evaluate<number[]>(
					`[...document.querySelectorAll("#bits .toggle")].map((t) => Math.round(t.getBoundingClientRect().top))`,
				),
			phone,
		);
		expect(new Set(tops).size).toBe(1);
	}, 30_000);

	test("a toggle that fills its row on a phone stays inside the figure wherever it stands, focused too", async () => {
		const long = (id: string) =>
			`{ id: "${id}", label: "Show the output measured over the whole of the year beside it", toggle: true }`;
		const { output } = await pack(
			"filled",
			`import { Explore } from "kit";\n\n# Filled\n\n<Explore id="filled" label="Output" controls={[${long("first")}, { id: "kw", label: "Panels", range: [1, 9, 1], value: 4 }, ${long("last")}]} frame={() => ({ readout: "x" })} />\n`,
		);
		const phone = WIDTHS[1] as (typeof WIDTHS)[number];
		const past = `(() => {
			const row = document.querySelector("#filled .controls");
			return { row: row.scrollWidth - row.clientWidth, page: document.documentElement.scrollWidth - innerWidth };
		})()`;
		const seen = await inPage(
			output,
			async (cdp) => [
				await cdp.evaluate(past),
				await act(cdp, `document.getElementById("first").focus({ focusVisible: true })`, past),
				await act(cdp, `document.getElementById("last").focus({ focusVisible: true })`, past),
			],
			phone,
		);
		expect(seen).toEqual(Array(3).fill({ row: 0, page: 0 }));
	}, 30_000);
});

/** A choice of program that sets a state on each package of a list by its ref, written beside the Explore. */
const STATES = (frame: string, inside = "") => `import { Explore } from "kit";

# Packages

<Explore id="pick" controls={[{ id: "program", label: "Program", choice: { cli: "The CLI", gpu: "The GPU trainer" } }]}
  frame={${frame}}>${inside}</Explore>

<ul>
<li data-ref="numpy">numpy</li>
<li data-ref="torch">torch</li>
</ul>
`;

describe("Explore choices", () => {
	const choice = (value: string) =>
		`<Explore controls={[{ id: "o", label: "Scale", choice: ${value}, value: "0.5" }]} frame={(o) => ({ readout: o })} />`;

	test("pairs of value and text keep their order, in an Explore and in Controls (#280)", async () => {
		const { html } = await pack(
			"pairs",
			`import { Controls, Explore } from "kit";

# Pairs

<Explore controls={[{ id: "own", label: "Scale", choice: [["0.5", "Half"], ["1", "Full"], ["10", "Ten"]], value: "1" }]} frame={(v) => ({ readout: v + " times" })} />

<Controls id="set" controls={[{ id: "shared", label: "Scale", choice: [["b", "Second"], ["2", "Two"], ["1", "One"]] }]} />

<Explore use="set" frame={(v) => ({ readout: "shared " + v })} />
`,
		);
		const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
		const radios = (name: string) =>
			[
				...main.matchAll(
					new RegExp(`name="${name}"[^>]* value="([^"]*)"[^>]*>\\s*<span[^>]*>([^<]*)`, "g"),
				),
			].map(([, value, text]) => [value, text]);
		expect(radios("own")).toEqual([
			["0.5", "Half"],
			["1", "Full"],
			["10", "Ten"],
		]);
		expect(radios("shared")).toEqual([
			["b", "Second"],
			["2", "Two"],
			["1", "One"],
		]);
		expect(main).toContain("1 times");
		expect(main).toContain("shared b");
	}, 30_000);

	test("a map with whole-number keys among others warns with the pairs to write, and no other map does (#280)", async () => {
		const warned = async (name: string, value: string) => {
			const { result } = await packMdx(
				dir,
				name,
				`import { Explore } from "kit";\n\n# Map\n\n${choice(value)}\n`,
			);
			expect(result.code).toBe(0);
			return result.stdout;
		};
		expect(await warned("mixed", `{ "0.5": "Half", "1": "Full", "2": "Double" }`)).toContain(
			'Explore control "o": choice puts "1", "2" before "0.5" whatever order you write them in',
		);
		expect(await warned("texts", `{ "0.5": "Half", one: "Full", "01": "Double" }`)).not.toContain(
			"warning",
		);
	}, 30_000);

	test("a pair of another shape and a value written twice fail the pack", async () => {
		expect(await failure("one", choice(`[["0.5"], ["1", "Full"]]`))).toEqual([
			1,
			expect.stringContaining('control "o": choice has ["0.5"]: write each as ["value", "Label"]'),
		]);
		expect(await failure("number", choice(`[["0.5", "Half"], [1, "Full"]]`))).toEqual([
			1,
			expect.stringContaining('choice has [1,"Full"]: write each as ["value", "Label"]'),
		]);
		expect(await failure("numbers", choice("[1, 2, 3]"))).toEqual([
			1,
			expect.stringContaining(
				'control "o": choice has 1: write each as ["value", "Label"], or as a text ("1") that is both',
			),
		]);
		expect(await failure("labels", choice("{ half: 0.5, full: 1 }"))).toEqual([
			1,
			expect.stringContaining('choice has ["half",0.5]: write each as ["value", "Label"]'),
		]);
		expect(await failure("twice", choice(`[["0.5", "Half"], ["0.5", "Full"]]`))).toEqual([
			1,
			expect.stringContaining('control "o": choice has the value "0.5" twice'),
		]);
	}, 30_000);
});

describe("Explore states", () => {
	test("a frame's states reach the page's own parts by ref, written into the file for the starting choice", async () => {
		const frame = `(p) => ({ states: { numpy: "imports", torch: p === "gpu" ? "imports" : undefined } })`;
		const { output, html } = await pack("states", STATES(frame));
		expect(html).toContain('<li data-ref="numpy" data-state="imports" data-kit-state="">');
		expect(html).toContain('<li data-ref="torch">');
		const states = `["numpy", "torch"].map((ref) => document.querySelector('li[data-ref="' + ref + '"]').getAttribute("data-state")).join()`;
		const state = await inPage(output, async (cdp) => ({
			start: await cdp.evaluate(states),
			gpu: await act(cdp, `document.getElementById("program-1").click()`, states),
			cli: await act(cdp, `document.getElementById("program-0").click()`, states),
		}));
		expect(state).toEqual({ start: "imports,", gpu: "imports,imports", cli: "imports," });
	}, 30_000);

	test("a state for a ref no element has, a state that is no word and markup written inside fail the pack", async () => {
		const missing = `(p) => ({ states: p === "gpu" ? { cuda: "imports" } : {} })`;
		expect(await failure("missing-state", STATES(missing).split("\n").slice(3).join("\n"))).toEqual(
			[
				1,
				expect.stringContaining(
					'the Explore under "Fails" sets a state on "cuda", but no element has data-ref="cuda"',
				),
			],
		);
		const spaced = `() => ({ states: { numpy: "two words" } })`;
		expect(await failure("spaced-state", STATES(spaced).split("\n").slice(3).join("\n"))).toEqual([
			1,
			expect.stringContaining(
				'<Explore> frame("cli").states.numpy is "two words": a state is one word',
			),
		]);
		const inside = "\n\n- numpy\n- torch\n\n";
		expect(
			await failure(
				"inside",
				STATES(`() => ({ readout: "x" })`, inside).split("\n").slice(3).join("\n"),
			),
		).toEqual([1, expect.stringContaining("<Explore> shows nothing written inside it")]);
	}, 30_000);
});
