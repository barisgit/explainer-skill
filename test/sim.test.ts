import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Cdp } from "../skills/explainer/src/cdp.ts";
import { runStep } from "../skills/explainer/src/steps.ts";
import { act, inPage, load, packedMdx, scratch } from "./support.ts";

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
	return true;
}
export const dotHandles = (s) => [{ x: s.x, y: 50, label: "Dot" }];
export const dotReadout = (s) => s.x + " " + s.clicks;
`;

let output = "";
beforeAll(async () => {
	output = await packedMdx(
		dir,
		"sim",
		`import { Sim } from "kit";
import { clockInit, clockStep, clockDraw, clockReadout, dotInit, dotStep, dotDraw, dotPointer, dotHandles, dotReadout } from "./clock.tsx";

# Sim

<Sim id="clock" label="A clock" init={clockInit} step={clockStep} draw={clockDraw} readout={clockReadout} still={2} />

<div style="height: 3000px"></div>

<Sim id="dot" label="A dot" init={dotInit} step={dotStep} draw={dotDraw} readout={dotReadout} pointer={dotPointer} handles={dotHandles} />
`,
		{ "clock.tsx": CLOCK },
	);
}, 30_000);

const TIME = `Number(document.querySelector("#clock [data-readout]").textContent)`;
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

test("Reset starts a Sim again, and 2× runs its clock at twice the page's time", async () => {
	const seen = await moving(async (cdp) => {
		const before = await after(cdp, 1000);
		const reset = await act(cdp, `document.querySelector("#clock [data-reset]").click()`, TIME);
		await act(cdp, `document.getElementById("clock-speed-2").click()`, "0");
		const rate = await cdp.evaluate<number>(
			`new Promise((done) => {
			const t0 = ${TIME}, w0 = performance.now();
			setTimeout(() => done((${TIME} - t0) / ((performance.now() - w0) / 1000)), 600);
		})`,
			true,
		);
		return { before, reset, rate };
	});
	// The settle after the click lets a few frames run; before the click the clock had passed a second.
	expect(seen.before).toBeGreaterThan(0.9);
	expect(seen.reset).toBeLessThan(0.4);
	expect(seen.rate).toBeGreaterThan(1.5);
	expect(seen.rate).toBeLessThan(2.2);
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
