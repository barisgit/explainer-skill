import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Cdp } from "../skills/explainer/src/cdp.ts";
import { runStep } from "../skills/explainer/src/steps.ts";
import { act, DESKTOP, inPage, load, packedMdx, packMdx, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

/**
 * A clock whose readout is its simulation time and whose draw notes whether it was asked for the still frame; a dot the pointer
 * drags by its handle, its readout where it is and how often it was clicked.
 */
const CLOCK = `"use client";
export const clockInit = () => ({ t: 0 });
export function clockStep(s, dt) { s.t += dt; }
export function clockDraw(v, s) { window.stills = (window.stills || []).concat(v.still); v.ctx.fillStyle = v.theme.color("--ink"); v.ctx.fillRect(0, 0, 10 + 10 * s.t, 10); }
export const clockReadout = (s) => s.t.toFixed(3);
export const dotInit = () => ({ x: 100, clicks: 0, held: false, moved: false });
export function dotStep() {}
export function dotDraw() {}
export function dotPointer(s, e) {
	if (e.kind === "down") { s.held = Math.abs(e.x - s.x) < 20; s.moved = false; }
	if (e.kind === "move" && s.held) { s.x = e.x; s.moved = true; }
	if (e.kind === "up" && s.held) { if (!s.moved) s.clicks += 1; s.held = false; }
	if (e.kind === "cancel") s.held = false;
	return true;
}
export const dotHandles = (s) => [{ x: s.x, y: 50, label: "Dot" }];
export const dotReadout = (s) => s.x + " " + s.clicks;
export function slowDraw() {}
`;

let output = "";
beforeAll(async () => {
	output = await packedMdx(
		dir,
		"sim",
		`import { Sim } from "kit";
import { clockInit, clockStep, clockDraw, clockReadout, dotInit, dotStep, dotDraw, dotPointer, dotHandles, dotReadout, slowDraw } from "./clock.tsx";

# Sim

<Sim id="clock" label="A clock" init={clockInit} step={clockStep} draw={clockDraw} readout={clockReadout} still={2} />

<Sim id="slow" label="A clock offered no 1×" init={clockInit} step={clockStep} draw={slowDraw} readout={clockReadout} speeds={[0.5, 2]} />

<div style="height: 3000px"></div>

<Sim id="dot" label="A dot" init={dotInit} step={dotStep} draw={dotDraw} readout={dotReadout} pointer={dotPointer} handles={dotHandles} />
`,
		{ "clock.tsx": CLOCK },
	);
}, 30_000);

/** The simulation time of the Sim with id `sim`, read in the page. */
const timeOf = (sim: string) =>
	`Number(document.querySelector("#${sim} [data-readout]").textContent)`;
const TIME = timeOf("clock");
/** The clock's simulation time after `ms` of the page's time, read in the page. */
const after = (cdp: Cdp, ms: number) =>
	cdp.evaluate<number>(`new Promise((done) => setTimeout(() => done(${TIME}), ${ms}))`, true);

/** Runs `fn` on the page as a reader who has not asked for reduced motion sees it. */
const moving = <T>(fn: (cdp: Cdp) => Promise<T>) =>
	inPage(output, async (cdp) => {
		await cdp.send("Emulation.setEmulatedMedia", {
			features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
		});
		await load(cdp);
		return fn(cdp);
	});

test("under reduced motion a Sim waits, paused, on its still frame until Play", async () => {
	const seen = await inPage(output, async (cdp) => {
		const held = await after(cdp, 300);
		const button = await cdp.evaluate<string>(
			`document.querySelector("#clock [data-play]").textContent`,
		);
		const still = await cdp.evaluate<boolean>("window.stills.at(-1)");
		await act(cdp, `document.querySelector("#clock [data-play]").click()`, "0");
		const played = await after(cdp, 300);
		return { held, button, still, played };
	});
	expect(seen).toEqual({
		held: 2,
		button: "Play",
		still: true,
		played: expect.any(Number) as unknown as number,
	});
	expect(seen.played).toBeGreaterThan(2);
}, 30_000);

test("in print a running Sim draws its still frame, and goes on after", async () => {
	const seen = await moving(async (cdp) => {
		await after(cdp, 200);
		const printed = await cdp.evaluate<[number, boolean]>(
			`dispatchEvent(new Event("beforeprint")), [${TIME}, window.stills.at(-1)]`,
		);
		const back = await cdp.evaluate<boolean>(
			`dispatchEvent(new Event("afterprint")), window.stills.at(-1)`,
		);
		return { printed, back, running: (await after(cdp, 200)) !== 2 };
	});
	expect(seen).toEqual({ printed: [2, true], back: false, running: true });
}, 30_000);

test("a Sim's clock stops off screen and in a hidden tab, and resumes where it stopped", async () => {
	const steps = await moving(async (cdp) => {
		const hide = (hidden: boolean) =>
			`Object.defineProperty(document, "hidden", { configurable: true, get: () => ${hidden} }); document.dispatchEvent(new Event("visibilitychange"));`;
		const gap = async (action: string, restore: string) => {
			await cdp.evaluate(`(() => { ${action} })()`);
			const from = await after(cdp, 150);
			const away = (await after(cdp, 500)) - from;
			await cdp.evaluate(`(() => { ${restore} })()`);
			const before = await after(cdp, 50);
			return { away, back: (await after(cdp, 300)) - before };
		};
		return {
			hidden: await gap(hide(true), hide(false)),
			offScreen: await gap("scrollTo(0, 2500)", "scrollTo(0, 0)"),
		};
	});
	for (const { away, back } of Object.values(steps)) {
		expect(away).toBe(0);
		expect(back).toBeGreaterThan(0.1);
		expect(back).toBeLessThan(0.5);
	}
}, 30_000);

/** Page expression: the simulation time `time` passes per second of the page's, over 600 ms. */
const rateOf = (time: string) => `new Promise((done) => {
	const t0 = ${time}, w0 = performance.now();
	setTimeout(() => done((${time} - t0) / ((performance.now() - w0) / 1000)), 600);
})`;

test("Reset starts a Sim again, 2× runs its clock at twice the page's time, and without 1× it starts at the first speed", async () => {
	const seen = await moving(async (cdp) => {
		const slow = await cdp.evaluate<number>(rateOf(timeOf("slow")), true);
		const before = await after(cdp, 1000);
		const reset = await act(cdp, `document.querySelector("#clock [data-reset]").click()`, TIME);
		await act(cdp, `document.getElementById("clock-speed-2").click()`, "0");
		const rate = await cdp.evaluate<number>(rateOf(TIME), true);
		return { slow, before, reset, rate };
	});
	// The settle after the click lets a few frames run; before the click the clock had passed a second.
	expect(seen.before).toBeGreaterThan(0.9);
	expect(seen.reset).toBeLessThan(0.4);
	expect(seen.rate).toBeGreaterThan(1.5);
	expect(seen.rate).toBeLessThan(2.2);
	// Offered ½× and 2×, the clock starts at ½×, the speed its switch shows checked.
	expect(seen.slow).toBeGreaterThan(0.35);
	expect(seen.slow).toBeLessThan(0.6);
}, 30_000);

test("a pointer Sim's handles move by the arrow keys and click with Enter, and only its canvas takes touch drags", async () => {
	const seen = await inPage(output, async (cdp) => {
		const readout = `document.querySelector("#dot [data-readout]").textContent`;
		await cdp.evaluate(`document.querySelector("#dot .sim-handle").focus()`);
		const key = (name: string) => runStep(cdp, `key:${name}`, () => "");
		await key("ArrowRight");
		const moved = await act(cdp, "", readout);
		await key("Enter");
		const clicked = await act(cdp, "", readout);
		const touch = await cdp.evaluate<string[]>(
			`["clock", "dot"].map((id) => getComputedStyle(document.querySelector("#" + id + " canvas")).touchAction)`,
		);
		const name = await cdp.evaluate<string>(
			`document.querySelector("#dot .sim-handle").getAttribute("aria-label")`,
		);
		return { moved, clicked, touch, name };
	});
	expect(seen).toEqual({ moved: "108 0", clicked: "108 1", touch: ["auto", "none"], name: "Dot" });
}, 30_000);

test("a press the browser cancels reaches a Sim's pointer as cancel, not as an up that clicks", async () => {
	const seen = await inPage(output, async (cdp) => {
		const readout = `document.querySelector("#dot [data-readout]").textContent`;
		await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
		await cdp.evaluate(`document.querySelector("#dot canvas").scrollIntoView({ block: "center" })`);
		const at = await cdp.evaluate<{ x: number; y: number }>(
			`(() => { const r = document.querySelector("#dot canvas").getBoundingClientRect(); return { x: r.left + 100, y: r.top + 50 }; })()`,
		);
		const touch = async (end: "touchEnd" | "touchCancel") => {
			await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
			await cdp.send("Input.dispatchTouchEvent", { type: end, touchPoints: [] });
			return act(cdp, "", readout);
		};
		return { cancelled: await touch("touchCancel"), tapped: await touch("touchEnd") };
	});
	expect(seen).toEqual({ cancelled: "100 0", tapped: "100 1" });
}, 30_000);

test("pack fails on a Sim whose maxDt is not a positive number, which would never finish a step", async () => {
	for (const [name, maxDt] of [
		["zero", "0"],
		["negative", "-0.01"],
	] as const) {
		const page = paramsPage("[]").replace("params={[]}", `maxDt={${maxDt}} still={1}`);
		const { result } = await packMdx(dir, `dt-${name}`, page, { "clock.tsx": CLOCK });
		expect(result.code).not.toBe(0);
		expect(result.stderr).toContain(`<Sim id="p"> maxDt is ${maxDt}`);
	}
}, 30_000);

/** A Sim page whose params are `params`, as the page writes them, in `lang`. */
const paramsPage = (params: string, lang = "en") => `---
title: Params
lang: ${lang}
---
import { Sim } from "kit";
import { clockInit, clockStep, slowDraw } from "./clock.tsx";

# Params

<Sim id="p" label="Params" init={clockInit} step={clockStep} draw={slowDraw} params={${params}} />
`;

test("a Sim's range slider writes its value as Explore's does: digits from the step, the page's language, a word unit apart", async () => {
	const output = await packedMdx(
		dir,
		"ranges",
		paramsPage(
			`[{ id: "r", label: "R", range: [0.5, 4, 0.5], value: 2, format: { unit: "kΩ" } }, { id: "k", label: "k", range: [0, 1, 0.25], value: 0.75 }, { id: "n", label: "n", range: [0, 20000, 500], value: 12000 }]`,
			"de",
		),
		{ "clock.tsx": CLOCK },
	);
	const outputs = [
		...(await Bun.file(output).text()).matchAll(/<output for="p-(\w+)">([^<]*)<\/output>/g),
	];
	expect(outputs.map(([, param, text]) => [param, text])).toEqual([
		["r", "2,0\u00a0kΩ"],
		["k", "0,75"],
		["n", "12.000"],
	]);
}, 30_000);

test("pack fails on a Sim param that starts on a value not in its list, naming the Sim, the param and the values", async () => {
	const lists = [
		[
			`{ id: "load", label: "Load", values: [0, 50], texts: ["Short", "Matched"], value: 3 }`,
			"load",
			"0, 50",
		],
		[`{ id: "mode", label: "Mode", choice: ["Pulse", "Step"], value: 2 }`, "mode", "0, 1"],
	] as const;
	for (const [param, id, values] of lists) {
		const { result } = await packMdx(dir, `bad-${id}`, paramsPage(`[${param}]`), {
			"clock.tsx": CLOCK,
		});
		expect(result.code).not.toBe(0);
		expect(result.stderr).toContain(`<Sim id="p"> param "${id}": value`);
		expect(result.stderr).toContain(`(${values})`);
	}
}, 30_000);

test("a running Sim's Stage sizes its bitmap again when the pixel density changes without a resize", async () => {
	const density = `(() => { const c = document.querySelector("#clock canvas"); return c.width / c.clientWidth; })()`;
	const seen = await moving(async (cdp) => {
		const before = await cdp.evaluate<number>(density);
		await cdp.send("Emulation.setDeviceMetricsOverride", { ...DESKTOP, deviceScaleFactor: 2 });
		await after(cdp, 200);
		return { before, after: await cdp.evaluate<number>(density) };
	});
	expect(seen).toEqual({ before: 1, after: 2 });
}, 30_000);
