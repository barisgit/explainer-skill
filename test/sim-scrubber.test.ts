import { afterAll, beforeAll, expect, test } from "bun:test";
import { runStep } from "../skills/explainer/src/steps.ts";
import { act, inPage, packedMdx, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

let page = "";
beforeAll(async () => {
	page = await packedMdx(
		dir,
		"seek",
		`import { Sim } from "kit";
import { at, step, draw, read, handles, trace } from "./run.tsx";

# Seeking

<Sim id="run" label="A growing bar" aspect={5} at={at} duration={4.25} still={1.5} draw={draw} readout={read} />
<Sim lab id="lab" label="A lab clock" aspect={5} at={at} duration={4.25} still={1.5} draw={draw} readout={read} trace={trace} traceWindow={4.24} />
<Sim id="custom" label="A time knob" at={at} duration={4} draw={draw} handles={handles} />
<Sim id="steps" label="By steps" step={step} duration={4} draw={draw} />
<Sim id="forever" label="No end" at={at} draw={draw} />
<Sim id="static" label="No clock" draw={draw} />
`,
		{
			"run.tsx": `"use client";
export const at = t => t;
export const step = (s = 0, dt) => s + dt;
export const read = t => t.toFixed(3);
export const handles = (_, p, view) => view.w < 600 ? [] : [{ time: true, rail: [0, 40, 200, 40] }];
export const trace = t => Math.sin(2 * Math.PI * t / 4.25);
export function draw(v, t = 0) { v.ctx.fillRect(0, 0, 100 * t, 10); }`,
		},
	);
}, 30_000);

test("only bounded at Sims without a time knob get a Time range, starting at still", async () => {
	const controls = await inPage(page, (cdp) =>
		cdp.evaluate(`Array.from(document.querySelectorAll(".sim .player input[type=range]"), r =>
			[r.closest("figure").id, r.getAttribute("aria-label"), r.dataset.keep, r.min, r.max, r.value])`),
	);
	expect(controls).toEqual([
		["run", "Time", "off", "0", "4.25", "1.5"],
		["lab", "Time", "off", "0", "4.25", "1.5"],
	]);
}, 30_000);

test("a time knob that disappears at phone width leaves the Time slider", async () => {
	await inPage(
		page,
		async (cdp) => {
			expect(
				await cdp.evaluate(`document.querySelectorAll('#custom .player input[type=range]').length`),
			).toBe(1);
		},
		{ width: 390, height: 844, mobile: false },
	);
});

const state = (id: string) => `(() => {
	const fig = document.getElementById("${id}");
	const range = fig.querySelector(".player input[type=range]");
	return [Number(range.valueAsNumber.toFixed(3)),
		Number(fig.querySelector("[data-readout]").textContent),
		fig.querySelector("[data-play]").getAttribute("aria-pressed")];
})()`;

test("End while playing pauses on the complete drawing, Play wraps and Reset restores still", async () => {
	await inPage(page, async (cdp) => {
		const play = 'document.querySelector("#run [data-play]").click()';
		await act(cdp, play, "0");
		await runStep(cdp, "focus:#run .player input", () => "");
		await runStep(cdp, "key:End", () => "");
		expect(await act(cdp, "", state("run"))).toEqual([4.25, 4.25, "false"]);
		expect(
			await cdp.evaluate(`document.querySelector("#run canvas").getContext("2d")
			.getImageData(420 * devicePixelRatio, 5, 1, 1).data[3]`),
		).toBe(255);
		const [position, time, pressed] = await act<[number, number, string]>(cdp, play, state("run"));
		expect(position).toBeGreaterThan(0);
		expect(position).toBeLessThan(1);
		expect(time).toBeCloseTo(position, 2);
		expect(pressed).toBe("true");
		await act(cdp, play, "0");
		expect(
			await act(cdp, 'document.querySelector("#run [data-reset]").click()', state("run")),
		).toEqual([1.5, 1.5, "false"]);
		await runStep(cdp, "focus:#run .player input", () => "");
		await runStep(cdp, "key:Home", () => "");
		expect(await act(cdp, "", state("run"))).toEqual([0, 0, "false"]);
		await runStep(cdp, "key:ArrowRight", () => "");
		const [advanced, drawn] = await act<[number, number]>(cdp, "", state("run"));
		expect(advanced).toBeGreaterThan(0);
		expect(drawn).toBeCloseTo(advanced, 2);
	});
}, 30_000);

test("seeking in a lab fills the trace through the endpoint and Step advances from the selected time", async () => {
	await inPage(page, async (cdp) => {
		await runStep(cdp, "set:#lab .player input[type=range]=4.25", () => "");
		expect(await act(cdp, "", state("lab"))).toEqual([4.25, 4.25, "false"]);
		// The sine's trough is in the lower right, away from the zero axis and labels.
		expect(
			await cdp.evaluate(`(() => {
			const c = document.querySelector("#lab .sim-trace canvas");
			return c.getContext("2d").getImageData(.55*c.width, .7*c.height, .2*c.width, .25*c.height)
				.data.some((v,i) => i%4 === 3 && v);
		})()`),
		).toBe(true);
		await runStep(cdp, "set:#lab .player input[type=range]=2.125", () => "");
		expect(await act(cdp, "", state("lab"))).toEqual([2.125, 2.125, "false"]);
		expect(
			await act(cdp, 'document.querySelector("#lab [data-frame]").click()', state("lab")),
		).toEqual([2.142, 2.142, "false"]);
	});
}, 30_000);
