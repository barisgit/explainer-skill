import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runStep } from "../skills/explainer/src/steps.ts";
import { act, inPage, load, packedMdx, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

/** A clock whose named readouts are its time and its params, and whose trace is its time and twice it. */
const LAB = `"use client";
export const labInit = () => ({ t: 0 });
export function labStep(s, dt) { s.t += dt; }
export function labDraw() {}
export const labReadout = (s, p) => ({ Time: s.t.toFixed(3), K: String(p.k), A: String(p.a) });
export const labTrace = (s) => ({ Time: s.t, Double: 2 * s.t });
export const plainReadout = (s) => s.t.toFixed(3);
export function midTrace(s) { (globalThis.midTimes ??= []).push(s.t); return s.t; }
export const sumInit = (p) => ({ sum: p.a + p.b });
export function sumDraw(_v, s) { globalThis.drawnSum = s.sum; }
export const sumReadout = (s) => ({ Sum: String(s.sum) });
`;

let lab = "";
let plain = "";
beforeAll(async () => {
	lab = await packedMdx(
		dir,
		"lab",
		`import { Sim } from "kit";
import { labInit, labStep, labDraw, labReadout, labTrace, midTrace, sumInit, sumDraw, sumReadout } from "./lab.tsx";

# Lab

<Sim lab id="lab" label="A lab clock" init={labInit} step={labStep} draw={labDraw} readout={labReadout} trace={labTrace}
	restartOn={["k"]}
	presets={[{ label: "One", values: { k: 1 } }, { label: "Zero", values: { k: 0 } }]}
	params={[
		{ id: "k", label: "K", values: [0, 1, 2] },
		{ id: "a", label: "A", group: "First", range: [0, 10, 1], value: 3 },
		{ id: "b", label: "B", group: "Second", range: [0, 10, 1], value: 7 },
	]} />

<Sim lab id="mid" label="A lab clock that opens at 2" init={labInit} step={labStep} draw={labDraw} trace={midTrace} still={2} aspect={1}>A square lab.</Sim>

<Sim lab id="sum" label="A sum without time" init={sumInit} draw={sumDraw} readout={sumReadout}
	presets={[{ label: "Ten", values: { a: 6 } }]}
	params={[{ id: "a", label: "A", range: [0, 10, 1], value: 3 }, { id: "b", label: "B", range: [0, 10, 1], value: 4 }]} />
`,
		{ "lab.tsx": LAB },
	);
	plain = await packedMdx(
		dir,
		"plain",
		`import { Sim } from "kit";
import { labInit, labStep, labDraw, plainReadout, labTrace } from "./lab.tsx";

# Plain

<Sim id="plain" label="A clock" init={labInit} step={labStep} draw={labDraw} readout={plainReadout} trace={labTrace} />
`,
		{ "lab.tsx": LAB },
	);
}, 30_000);

test("changing gain after seeking to the end redraws the entire paused trace at the new gain", async () => {
	const file = await packedMdx(
		dir,
		"gain",
		`import { Sim } from "kit";
import { at, draw, trace, read } from "./gain.tsx";

# Gain

<Sim lab id="motor" label="Output" at={at} duration={150} draw={draw} readout={read}
  trace={trace} traceWindow={150} params={[{ id: "gain", label: "Gain", range: [1, 2, 1], value: 1 }]} />`,
		{
			"gain.tsx": `"use client";
export const at = (t, p) => t * p.gain;
export function draw() {}
export const read = y => String(y);
export function trace(y) { (globalThis.samples ??= []).push(y); return y; }`,
		},
	);
	await inPage(file, async (cdp) => {
		const drag = await cdp.evaluate<string>(`(() => {
			const slider = document.querySelector('#motor .player input[type=range]');
			slider.scrollIntoView({block: 'center'});
			const r = slider.getBoundingClientRect();
			const y = Math.round(r.top + r.height / 2);
			return 'drag:' + Math.round(r.left + 10) + ',' + y + '-' + Math.round(r.right - 1) + ',' + y;
		})()`);
		await runStep(cdp, drag, () => "");
		expect(await act(cdp, "", 'document.querySelector("#motor [data-readout]").textContent')).toBe(
			"150",
		);
		await cdp.evaluate("globalThis.samples = []");
		await runStep(cdp, "set:#motor-gain=2", () => "");
		expect(
			await act(
				cdp,
				"",
				`[
			document.querySelector("#motor [data-readout]").textContent,
			globalThis.samples[0], globalThis.samples.at(-1)
		]`,
			),
		).toEqual(["300", 0, 300]);
	});
}, 30_000);

test("lab.css comes only with a lab Sim, and a Sim without lab draws no panel", () => {
	const labFile = readFileSync(lab, "utf8");
	const plainFile = readFileSync(plain, "utf8");
	expect(labFile).toContain(".sim-panel");
	expect(plainFile).not.toContain(".sim-panel");
	expect(plainFile).not.toContain('class="sim-panel"');
	expect(plainFile).not.toContain('data-frame=""');
});

/** The panel as a reader sees it: readouts, presets pressed, folds open, the time. */
const PANEL = `({
	readouts: [...document.querySelectorAll("#lab .sim-readouts > div")].map((d) => d.textContent),
	pressed: [...document.querySelectorAll("#lab .sim-presets .btn")].map((b) => b.getAttribute("aria-pressed")),
	folds: [...document.querySelectorAll("#lab .sim-fold")].map((f) => [f.textContent, f.getAttribute("aria-expanded"), f.nextElementSibling.checkVisibility()]),
	corner: !!document.querySelector("#lab [data-readout]:not(:empty)"),
	trace: [...document.querySelectorAll("#lab .sim-trace label")].map((l) => l.textContent),
})`;

test("a lab lists its named readouts, marks the preset its params match, and folds later groups with their values", async () => {
	const seen = await inPage(lab, (cdp) => act(cdp, "", PANEL));
	expect(seen).toEqual({
		readouts: ["Time0.000", "K0", "A3"],
		pressed: ["false", "true"],
		folds: [
			["First3", "true", true],
			["Second7", "false", false],
		],
		corner: false,
		trace: ["Time", "Double"],
	});
});

test("Step moves a paused lab one frame on; a preset sets its params, starts again and is marked; a fold opens", async () => {
	const seen = await inPage(lab, async (cdp) => {
		const time = `document.querySelector("#lab .sim-readouts dd").textContent`;
		const step = `document.querySelector("#lab [data-frame]")`;
		const label = await cdp.evaluate<string>(`${step}.getAttribute("aria-label")`);
		const stepped = await act(cdp, `${step}.click(); ${step}.click();`, time);
		const playing = await cdp.evaluate<string>(
			`document.querySelector("#lab [data-play]").getAttribute("aria-pressed")`,
		);
		const preset = await act(
			cdp,
			`document.querySelectorAll("#lab .sim-presets .btn")[0].click()`,
			`[${time}, document.getElementById("lab-k").value, ${PANEL}.pressed]`,
		);
		const opened = await act(
			cdp,
			`document.querySelectorAll("#lab .sim-fold")[1].click()`,
			`${PANEL}.folds[1]`,
		);
		return { label, stepped, playing, preset, opened };
	});
	expect(seen).toEqual({
		label: "Step forward",
		stepped: "0.033",
		playing: "false",
		preset: ["0.000", "1", ["true", "false"]],
		opened: ["Second7", "true", true],
	});
});

test("a lab that opens mid-run traces the run that led to its still frame, once", async () => {
	const seen = await inPage(lab, (cdp) =>
		act(
			cdp,
			"",
			"({ times: globalThis.midTimes.length, lo: Math.min(...globalThis.midTimes), hi: Math.round(Math.max(...globalThis.midTimes) * 1e6) / 1e6 })",
		),
	);
	expect(seen).toMatchObject({ lo: 0, hi: 2 });
	// About one sample per window / 512 up to the still frame, and the still frame read once more for itself.
	expect((seen as { times: number }).times).toBeGreaterThan(90);
	expect((seen as { times: number }).times).toBeLessThan(120);
});

test("a lab the screen's height narrows keeps its row and caption to the canvas's edges, beside the panel or over it", async () => {
	for (const width of [1440, 800]) {
		const edges = await inPage(
			lab,
			(cdp) =>
				cdp.evaluate<number[][]>(
					`["canvas", ".player", "figcaption"].map((part) => {
						const r = document.querySelector("#mid " + part).getBoundingClientRect();
						return [r.left, r.right];
					})`,
				),
			{ width, height: 600, mobile: false },
		);
		const [left = Number.NaN, right = Number.NaN] = edges[0] ?? [];
		expect(edges).toEqual(Array.from({ length: 3 }, () => [left, right]));
		expect(right - left).toBeCloseTo(304, 0);
	}
}, 30_000);

test("a lab without time redraws and re-reads as a param or preset changes, with no Reset or restart", async () => {
	const sum = `[document.querySelector("#sum .sim-readouts dd").textContent, globalThis.drawnSum]`;
	const seen = await inPage(lab, async (cdp) => {
		// Reduced motion draws the still frame, made from the params anyway: the moving view is the one that kept init's first state.
		await cdp.send("Emulation.setEmulatedMedia", {
			features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
		});
		await load(cdp);
		const set = (id: string, value: number) =>
			`const input = document.getElementById("${id}"); input.value = "${value}"; input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true }));`;
		const opened = await act(cdp, "", sum);
		const slid = await act(cdp, set("sum-b", 9), sum);
		const preset = await act(cdp, `document.querySelector("#sum .sim-presets .btn").click()`, sum);
		return { opened, slid, preset };
	});
	expect(seen).toEqual({ opened: ["7", 7], slid: ["12", 12], preset: ["15", 15] });
});

test("a Sim's choice breaks the text of a cell wider than its place, with a one-line cell's room around it", async () => {
	const page = await packedMdx(
		dir,
		"cells",
		`import { Sim } from "kit";
import { labDraw } from "./lab.tsx";

# Cells

<Sim id="pair" label="Two long cells before sliders that wrap" params={[{ id: "j", label: "J", choice: ["continuous conduction at 200 kHz", "discontinuous conduction at 50 kHz"] }, ...["a", "b", "c", "d", "e"].map((id) => ({ id, label: id, values: [0, 1] }))]} draw={labDraw} />

<Sim id="tall" label="A cell longer than its figure" aspect={0.5} params={[{ id: "j", label: "J", choice: ["continuous conduction at a switching frequency of two hundred kilohertz", "off"] }]} draw={labDraw} />
`,
		{ "lab.tsx": LAB },
	);
	type Cell = { past: number; over: number; lines: number; room: number[] };
	const read = (
		id: string,
		place: string,
	) => `[...document.querySelectorAll("#${id} .seg span")].map((cell) => {
		const box = cell.getBoundingClientRect();
		const text = document.createRange();
		text.selectNodeContents(cell);
		const words = text.getBoundingClientRect();
		return { past: box.right - cell.closest("${place}").getBoundingClientRect().right, over: words.right - box.right, lines: Math.round(words.height / 16), room: [words.top - box.top, box.bottom - words.bottom] };
	})`;
	const [pair, tall] = await inPage(page, (cdp) =>
		cdp.evaluate<[Cell[], Cell[]]>(`[${read("pair", ".field")}, ${read("tall", ".sim")}]`),
	);
	const cells = [...pair, ...tall];
	expect(cells.filter(({ past, over }) => past > 0.5 || over >= 0)).toEqual([]);
	expect(pair.map(({ lines }) => lines)).toEqual([2, 2]);
	const [broken, off] = tall;
	expect(broken?.lines).toBeGreaterThan(1);
	expect(off?.lines).toBe(1);
	expect(broken?.room).toEqual(off?.room as number[]);
}, 30_000);
