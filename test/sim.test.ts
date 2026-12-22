import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Cdp } from "../skills/explainer/src/cdp.ts";
import { runStep } from "../skills/explainer/src/steps.ts";
import { act, DESKTOP, inPage, load, packedMdx, packMdx, runCli, scratch } from "./support.ts";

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
export function dotDraw() {}
export function dotPointer(s, e) {
	if (e.kind === "down") { s.held = Math.abs(e.x - s.x) < 20; s.moved = false; }
	if (e.kind === "move" && s.held) { s.x = e.x; s.moved = true; }
	if (e.kind === "up" && s.held) { if (!s.moved) s.clicks += 1; s.held = false; }
	if (e.kind === "cancel") s.held = false;
	return true;
}
export const dotReadout = (s) => s.x + " " + s.clicks;
export const freeKnobs = (s) => [{ id: "dot", x: s.x, y: 50, label: "Dot" }];
export function freeDrag(s, id, to) { if (id === "dot") s.x = Math.round(to.x); }
export const railKnobs = () => [{ param: "k", rail: [20, 50, 420, 50] }];
export const railReadout = (s, p) => "k " + p.k;
export const stopKnobs = () => [{ param: "k", rail: [20, 50, 420, 50], stops: [0, 0.1, 0.2, 0.6, 1] }];
export const pickKnobs = (s, p) => [{ param: "k", x: 20 + p.k * 100, y: 50 }];
export const pickDrag = (s, id, to) => ({ k: (to.x - 20) / 100 });
export const waveAt = (t) => ({ t });
export const timeKnobs = () => [{ time: true, rail: [0, 20, 400, 20] }];
export const timeReadout = (s) => s.t.toFixed(2);
export function orbitDraw(v) { window.camera = v.camera; }
export function slowDraw() {}
// The pen's four parts, and the accent's pixel under the thick line read back.
export function penDraw(v) {
	v.line([[10, 10], [60, 10]], { color: "--accent", width: 6 });
	v.dot(30, 40, { r: 6, color: "--info" });
	v.arrow(10, 70, 60, 70);
	window.labelWidth = v.label("Pen", 30, 90);
	const d = devicePixelRatio || 1;
	window.penPixel = [...v.ctx.getImageData(Math.round(35 * d), Math.round(10 * d), 1, 1).data.slice(0, 3)];
	window.accent = v.theme.rgb("--accent");
}
// Two knobs on one param, each the 12 px part drawn there, on mirrored rails.
export const mirrorKnobs = () => [{ param: "k", rail: [240, 50, 440, 50], r: 12, label: "Right" }, { param: "k", id: "left", rail: [160, 50, 0, 50], r: 12, label: "Left" }];
export const toneKnobs = () => [{ param: "k", rail: [20, 50, 120, 50], tone: "info" }];
export const brokenKnobs = () => { throw new Error("no knobs today"); };
export const canvasKnobs = (s, p, v) => [{ param: "k", rail: [0, 0, 100 + v.ctx.measureText("k").width, 0] }];
`;

let output = "";
beforeAll(async () => {
	output = await packedMdx(
		dir,
		"sim",
		`import { Sim } from "kit";
import { clockInit, clockStep, clockDraw, clockReadout, dotInit, dotDraw, dotPointer, dotReadout, freeKnobs, freeDrag, railKnobs, railReadout, stopKnobs, pickKnobs, pickDrag, waveAt, timeKnobs, timeReadout, orbitDraw, slowDraw, penDraw, toneKnobs, mirrorKnobs } from "./clock.tsx";

# Sim

<Sim id="clock" label="A clock" init={clockInit} step={clockStep} draw={clockDraw} readout={clockReadout} still={2} speeds={[0.25, 1, 2]} />

<Sim id="slow" label="A clock offered no 1×" init={clockInit} step={clockStep} draw={slowDraw} readout={clockReadout} speeds={[0.5, 2]} />

<div style="height: 3000px"></div>

<Sim id="dot" label="A dot" init={dotInit} draw={dotDraw} readout={dotReadout} pointer={dotPointer} />

<Sim id="free" label="A free knob" init={dotInit} draw={dotDraw} readout={dotReadout} handles={freeKnobs} drag={freeDrag} />

<Sim id="rail" label="A rail knob" params={[{ id: "k", label: "K", values: [0, 1, 2, 3, 4], texts: ["a", "b", "c", "d", "e"] }]} draw={dotDraw} readout={railReadout} handles={railKnobs} />

<Sim id="stops" label="A rail with its own stops" params={[{ id: "k", label: "K", values: [0, 1, 2, 3, 4], control: true }]} draw={dotDraw} readout={railReadout} handles={stopKnobs} />

<Sim id="pick" label="A free knob that picks a param" params={[{ id: "k", label: "K", values: [0, 1, 2, 3, 4] }]} draw={dotDraw} readout={railReadout} handles={pickKnobs} drag={pickDrag} />

<Sim id="two" label="Two sliders" params={[{ id: "k", label: "K", values: [0, 1] }, { id: "j", label: "J", values: [0, 1] }]} draw={slowDraw} />

<Sim id="six" label="Sliders that wrap" params={["a", "b", "c", "d", "e", "f"].map((id) => ({ id, label: id, values: [0, 1] }))} draw={slowDraw} />

<Sim id="mixed" label="A slider and a choice" params={[{ id: "k", label: "K", values: [0, 1] }, { id: "j", label: "J", choice: ["on", "off"] }]} draw={slowDraw} />

<Sim id="many" label="Sliders that wrap and a wide choice" params={[...["a", "b", "c", "d", "e", "f"].map((id) => ({ id, label: id, values: [0, 1] })), { id: "j", label: "J", choice: ["the first of the kinds", "the second of the kinds", "the third of the kinds"] }]} draw={slowDraw} />

<Sim id="long" label="Four sliders and a long choice" params={[...["a", "b", "c", "d"].map((id) => ({ id, label: id, values: [0, 1] })), { id: "j", label: "J", choice: ["continuous conduction at a switching frequency of two hundred kilohertz", "off"] }]} draw={slowDraw} />

<Sim id="early" label="A choice before sliders that wrap" params={[{ id: "j", label: "J", choice: ["constant", "stepped", "sinusoidal"] }, ...["a", "b", "c", "d", "e"].map((id) => ({ id, label: id, values: [0, 1] }))]} draw={slowDraw} />

<Sim id="mirror" label="Two parts on one param" params={[{ id: "k", label: "K", values: [0, 1, 2, 3, 4] }]} draw={dotDraw} readout={railReadout} handles={mirrorKnobs} />

<Sim id="wave" label="A scrubbed wave" at={waveAt} duration={4} still={1} draw={dotDraw} readout={timeReadout} handles={timeKnobs} />

<Sim id="orbit" label="A turning view" draw={orbitDraw} orbit={{ yaw: 10, pitch: 20 }} />

<Sim id="pen" label="A tall drawing in the pen" params={[{ id: "k", label: "K", values: [0, 1] }, { id: "j", label: "J", values: [0, 1], control: false }, { id: "i", label: "I", values: [0, 1] }]} draw={penDraw} handles={toneKnobs} aspect={0.5}>A tall drawing.</Sim>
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
			`document.querySelector("#clock [data-play]").getAttribute("aria-label")`,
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

test("a Sim opens at its still time and Reset starts it there again, 2× runs its clock at twice the page's time, and without 1× it starts at the first speed", async () => {
	const seen = await moving(async (cdp) => {
		const opened = await cdp.evaluate<number>(TIME);
		const slow = await cdp.evaluate<number>(rateOf(timeOf("slow")), true);
		const before = await after(cdp, 1000);
		const reset = await act(cdp, `document.querySelector("#clock [data-reset]").click()`, TIME);
		await act(cdp, `document.getElementById("clock-speed-2").click()`, "0");
		const rate = await cdp.evaluate<number>(rateOf(TIME), true);
		return { opened, slow, before, reset, rate };
	});
	// still={2}: it opens there, not at 0. The settle after the click lets a few frames run; before it the clock passed a second.
	expect(seen.opened).toBeGreaterThanOrEqual(2);
	expect(seen.opened).toBeLessThan(2.5);
	expect(seen.before).toBeGreaterThan(2.9);
	expect(seen.reset).toBeGreaterThanOrEqual(2);
	expect(seen.reset).toBeLessThan(2.4);
	expect(seen.rate).toBeGreaterThan(1.5);
	expect(seen.rate).toBeLessThan(2.2);
	// Offered ½× and 2×, the clock starts at ½×, the speed its switch shows checked.
	expect(seen.slow).toBeGreaterThan(0.35);
	expect(seen.slow).toBeLessThan(0.6);
}, 30_000);

/** Page expression: the centre of the first match of `css`, in viewport pixels, after scrolling it into view. */
const centre = (css: string) =>
	`(() => { const el = document.querySelector(${JSON.stringify(css)}); el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`;

/** Page expression: `expression` after `ms` of the page's time. */
const later = (expression: string, ms = 300) =>
	`new Promise((done) => setTimeout(() => done(${expression}), ${ms}))`;

/** A left-button press at `from`, moves by (dx, dy) viewport pixels in a few steps, and, unless `hold`, the release. */
async function drag(cdp: Cdp, from: { x: number; y: number }, dx: number, dy = 0, hold = false) {
	const mouse = (type: string, x: number, y: number) =>
		cdp.send("Input.dispatchMouseEvent", {
			...{ type, x, y, button: "left", clickCount: 1 },
			buttons: type === "mouseReleased" ? 0 : 1,
		});
	await mouse("mousePressed", from.x, from.y);
	for (const k of [0.25, 0.5, 0.75, 1]) {
		await mouse("mouseMoved", from.x + dx * k, from.y + dy * k);
	}
	if (!hold) {
		await mouse("mouseReleased", from.x + dx, from.y + dy);
	}
	return () => mouse("mouseReleased", from.x + dx, from.y + dy);
}

/** Focuses `css` and presses `key` on it. */
async function press(cdp: Cdp, css: string, key: string) {
	await cdp.evaluate(`document.querySelector(${JSON.stringify(css)}).focus()`);
	await runStep(cdp, `key:${key}`, () => "");
}

test("a free knob is a button over the canvas that a drag and the arrow keys move, and alone takes touch drags", async () => {
	const seen = await inPage(output, async (cdp) => {
		const readout = `document.querySelector("#free [data-readout]").textContent`;
		await press(cdp, "#free .knob", "ArrowRight");
		const keyed = await act(cdp, "", readout);
		await drag(cdp, await cdp.evaluate(centre("#free .knob")), 40);
		const dragged = await act(cdp, "", readout);
		const touch = await cdp.evaluate<string[]>(
			`["#free canvas", "#free .knob", "#dot canvas"].map((css) => getComputedStyle(document.querySelector(css)).touchAction)`,
		);
		const name = await cdp.evaluate<string>(
			`document.querySelector("#free .knob").getAttribute("aria-label")`,
		);
		return { keyed, dragged, touch, name };
	});
	expect(seen).toEqual({
		keyed: "108 0",
		dragged: "148 0",
		touch: ["auto", "none", "none"],
		name: "Dot",
	});
}, 30_000);

test("sliders under a wide Sim stand centred on its canvas, at most 24rem each; ones that wrap keep equal columns and edges", async () => {
	const { two, six, mixed, many } = await inPage(output, (cdp) =>
		cdp.evaluate<
			Record<"two" | "six" | "mixed" | "many", { off: number; boxes: [number, number][] }>
		>(`(() => {
			const box = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; };
			const read = (id) => {
				const canvas = document.querySelector("#" + id + " canvas").getBoundingClientRect();
				const boxes = [...document.querySelectorAll("#" + id + " > .controls > .field")].map(box);
				const [first, last] = [Math.min(...boxes.map(([x]) => x)), Math.max(...boxes.map(([x, w]) => x + w))];
				return { off: Math.abs((first + last) / 2 - (canvas.left + canvas.right) / 2), boxes };
			};
			return { two: read("two"), six: read("six"), mixed: read("mixed"), many: read("many") };
		})()`),
	);
	expect(two.off).toBeLessThanOrEqual(1);
	expect(two.boxes.map(([, width]) => width)).toEqual([384, 384]);
	expect(six.off).toBeLessThanOrEqual(1);
	expect(new Set(six.boxes.map(([, width]) => width)).size).toBe(1);
	expect(six.boxes[4]?.[0]).toBe(six.boxes[0]?.[0] as number);
	// The choice keeps its own width, so the row is centred by what shows.
	expect(mixed.off).toBeLessThanOrEqual(1);
	expect(mixed.boxes[0]?.[1]).toBe(384);
	expect(mixed.boxes[1]?.[1]).toBeLessThan(200);
	// A wide choice after sliders that wrap leaves theirs alike, and runs on over the columns beside it.
	const [sliders, choice] = [many.boxes.slice(0, 6), many.boxes[6]];
	expect(new Set(sliders.map(([, width]) => width)).size).toBe(1);
	expect(sliders[5]?.[0]).toBe(sliders[0]?.[0] as number);
	expect(choice?.[0]).toBe(sliders[1]?.[0] as number);
	expect(choice?.[1]).toBeGreaterThan(1.5 * (sliders[0]?.[1] as number));
}, 30_000);

test("a Sim's choice too long for its row stands under the sliders, and one before sliders that wrap keeps its cells on one line and their columns", async () => {
	const read = (id: string) => `(({ children, scrollWidth, clientWidth }) => ({
		past: scrollWidth - clientWidth,
		boxes: [...children].map((el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width]; }),
		lines: new Set([...document.querySelectorAll("#${id} > .controls .seg label")].map((el) => el.getBoundingClientRect().top)).size,
	}))(document.querySelector("#${id} > .controls"))`;
	type Row = { past: number; boxes: [number, number, number][]; lines: number };
	const [long, early] = await inPage(output, (cdp) =>
		cdp.evaluate<[Row, Row]>(`[${read("long")}, ${read("early")}]`),
	);
	const tops = long.boxes.map(([, top]) => top);
	expect([long.past, new Set(tops.slice(0, 4)).size]).toEqual([0, 1]);
	expect(tops[4]).toBeGreaterThan(tops[0] as number);
	expect(early.lines).toBe(1);
	// The choice stands over two of the five columns: three sliders beside it, two under it.
	const [start = 0, a = 0, b = 0, , d, e] = early.boxes.map(([left]) => left);
	expect([d, e]).toEqual([start, expect.closeTo(start + b - a, 1)]);
	expect(a - start).toBeCloseTo(2 * (b - a), 1);
}, 30_000);

test("a param's knob replaces its control under the figure, from the packed file on, unless the param asks for its control", async () => {
	const html = await Bun.file(output).text();
	// The control stays in the page, hidden: keep restores it and check's set: moves it (the tests below).
	const hiddenIn = (sim: string, param = "k") =>
		new RegExp(
			`<div hidden>(?:<label class="field">(?:(?!</label>).)*</label>)*<label class="field">(?:(?!</label>).)*id="${sim}-${param}"`,
		).test(html);
	expect({
		rail: hiddenIn("rail"),
		pick: hiddenIn("pick"),
		stops: hiddenIn("stops"),
		// control: false hides a param no knob names: a drag sets it.
		unasked: hiddenIn("pen", "j"),
	}).toEqual({
		rail: true,
		pick: true,
		stops: false,
		unasked: true,
	});
	expect(html).toContain('id="stops-k"');
});

test("a knob on a param's rail is a slider sharing the param's value with its range both ways, kept across a reload", async () => {
	const seen = await inPage(output, async (cdp) => {
		const knob = `document.querySelector("#rail .knob")`;
		const state = `[document.getElementById("rail-k").value, ${knob}.getAttribute("aria-valuenow"), ${knob}.getAttribute("aria-valuetext"), Math.round(parseFloat(${knob}.style.left))]`;
		const role = await cdp.evaluate<string>(`${knob}.getAttribute("role")`);
		await press(cdp, "#rail .knob", "ArrowRight");
		const keyed = await act(cdp, "", state);
		await runStep(cdp, "set:#rail-k=3", () => "");
		const set = await act(cdp, "", state);
		await drag(cdp, await cdp.evaluate(centre("#rail .knob")), -200);
		const dragged = await act(cdp, "", state);
		await runStep(cdp, "reload", () => "");
		const kept = await act(cdp, "", state);
		return { role, keyed, set, dragged, kept };
	});
	expect(seen).toEqual({
		role: "slider",
		keyed: ["1", "1", "b", 120],
		set: ["3", "3", "d", 320],
		dragged: ["1", "1", "b", 120],
		kept: ["1", "1", "b", 120],
	});
}, 30_000);

test("a Sim without time shows Reset, not Play, once the reader changes something, and Reset puts back its state and params", async () => {
	const seen = await inPage(output, async (cdp) => {
		const shown = (sim: string) =>
			`[document.querySelector("#${sim} [data-readout]").textContent, !!document.querySelector("#${sim} [data-reset]"), !!document.querySelector("#${sim} [data-play]")]`;
		const opened = await cdp.evaluate(`[${shown("free")}, ${shown("rail")}]`);
		await press(cdp, "#free .knob", "ArrowRight");
		await press(cdp, "#rail .knob", "ArrowRight");
		const changed = await act(cdp, "", `[${shown("free")}, ${shown("rail")}]`);
		const reset = await act(
			cdp,
			`document.querySelector("#free [data-reset]").click(); document.querySelector("#rail [data-reset]").click();`,
			`[${shown("free")}, ${shown("rail")}, document.getElementById("rail-k").value]`,
		);
		return { opened, changed, reset };
	});
	expect(seen).toEqual({
		opened: [
			["100 0", false, false],
			["k 0", false, false],
		],
		changed: [
			["108 0", true, false],
			["k 1", true, false],
		],
		reset: [["100 0", false, false], ["k 0", false, false], "0"],
	});
}, 30_000);

test("a knob with r is the drawn part, a ring round it; two knobs share one param on mirrored rails; the rail shows in the reader's hands; a lone Reset sits beside the readout", async () => {
	const html = await Bun.file(output).text();
	const seen = await inPage(output, async (cdp) => {
		const knobs = `[...document.querySelectorAll("#mirror .knob")]`;
		const parts = await cdp.evaluate(
			`${knobs}.map((k) => [k.hasAttribute("data-part"), k.style.getPropertyValue("--knob-r"), k.getAttribute("role"), k.getAttribute("aria-label")])`,
		);
		// The rail's middle, read back from the canvas: dotDraw draws nothing, so only the kit's rail can paint it.
		const railInk = `(() => { const c = document.querySelector("#mirror canvas"); const d = devicePixelRatio || 1; return c.getContext("2d").getImageData(Math.round(340 * d), Math.round(50 * d), 1, 1).data[3]; })()`;
		const idle = await cdp.evaluate<number>(railInk);
		const at = await cdp.evaluate<{ x: number; y: number }>(centre("#mirror .knob"));
		await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y });
		const pointed = await act(cdp, "", railInk);
		await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y + 200 });
		const left = await act(cdp, "", railInk);
		await drag(cdp, await cdp.evaluate(centre("#mirror .knob:nth-of-type(2)")), -80);
		const state = `[document.getElementById("mirror-k").value, ${knobs}.map((k) => Math.round(parseFloat(k.style.left)))]`;
		const dragged = await act(cdp, "", state);
		const corner = await cdp.evaluate(
			`[...document.querySelector("#mirror .sim-corner").children].map((el) => el.matches("[data-readout]") ? "readout" : el.querySelector("[data-reset]") ? "reset" : el.tagName)`,
		);
		return { parts, idle, pointed: Number(pointed) > 0, left, dragged, corner };
	});
	expect(html.match(/id="mirror-k"/g)?.length).toBe(1);
	expect(seen).toEqual({
		parts: [
			[true, "12px", "slider", "Right"],
			[true, "12px", "slider", "Left"],
		],
		idle: 0,
		pointed: true,
		left: 0,
		// The left knob dragged 80 px out along its rail (40 px a value) asks for 2; the right one (50 px a value) follows.
		dragged: ["2", [340, 80]],
		corner: ["readout", "reset"],
	});
}, 30_000);

test("a rail's stops place its values, and a param's knob off a rail is dragged through drag, snapped to the nearest value offered", async () => {
	const seen = await inPage(output, async (cdp) => {
		const left = (sim: string) =>
			`[document.getElementById("${sim}-k").value, Math.round(parseFloat(document.querySelector("#${sim} .knob").style.left))]`;
		await runStep(cdp, "set:#stops-k=3", () => "");
		const set = await act(cdp, "", left("stops"));
		await drag(cdp, await cdp.evaluate(centre("#stops .knob")), -140);
		const dragged = await act(cdp, "", left("stops"));
		await drag(cdp, await cdp.evaluate(centre("#pick .knob")), 230);
		const picked = await act(cdp, "", left("pick"));
		await press(cdp, "#pick .knob", "ArrowRight");
		const keyed = await act(cdp, "", left("pick"));
		const role = await cdp.evaluate<string>(
			`document.querySelector("#pick .knob").getAttribute("role")`,
		);
		return { set, dragged, picked, keyed, role };
	});
	// 3 sits at 0.6 of the rail (260 px); dragged to 120 px (0.25) it takes the nearest stop, 0.2: value 2. The pick knob
	// dragged from 20 to 250 px asks for k 2.3, and gets 2; to the keys it is the param's slider, one value a step.
	expect(seen).toEqual({
		set: ["3", 260],
		dragged: ["2", 100],
		picked: ["2", 220],
		keyed: ["3", 320],
		role: "slider",
	});
}, 30_000);

test("a time knob scrubs the loop: the clock waits while it is held, and the keys step it", async () => {
	const seen = await moving(async (cdp) => {
		const readout = `document.querySelector("#wave [data-readout]").textContent`;
		const from = await cdp.evaluate<{ x: number; y: number }>(centre("#wave .knob"));
		const left = await cdp.evaluate<number>(
			`document.querySelector("#wave canvas").getBoundingClientRect().left`,
		);
		const release = await drag(cdp, from, left + 200 - from.x, 0, true);
		const held = [await act(cdp, "", readout), await cdp.evaluate<string>(later(readout), true)];
		await release();
		const released = await cdp.evaluate<string>(later(readout), true);
		await cdp.evaluate(`document.querySelector("#wave [data-play]").click()`);
		await press(cdp, "#wave .knob", "Home");
		const home = await act(cdp, "", readout);
		await runStep(cdp, "key:ArrowRight", () => "");
		const stepped = await act(cdp, "", readout);
		return { held, released, home, stepped };
	});
	expect(seen.held).toEqual(["2.00", "2.00"]);
	expect(Number(seen.released)).toBeGreaterThan(2.1);
	// Paused, Home goes to the loop's start and an arrow a fiftieth of it on.
	expect([seen.home, seen.stepped]).toEqual(["0.00", "0.08"]);
}, 30_000);

test("an orbit turns its camera from the authored one with a drag on the canvas and the arrow keys, Home turns it back, with no spin under reduced motion", async () => {
	const seen = await inPage(output, async (cdp) => {
		const camera = "[window.camera.yaw, window.camera.pitch]";
		const authored = await cdp.evaluate<number[]>(camera);
		await drag(cdp, await cdp.evaluate(centre("#orbit canvas")), 100, -50);
		const dragged = await act(cdp, "", camera);
		const after = await cdp.evaluate<number[]>(later(camera), true);
		await press(cdp, "#orbit .sim-orbit", "ArrowLeft");
		const keyed = await act(cdp, "", camera);
		// Print shows the authored camera however the reader turned it, and the turned one comes back after.
		const printed = await cdp.evaluate<number[]>(
			`(dispatchEvent(new Event("beforeprint")), ${camera})`,
		);
		const unprinted = await cdp.evaluate<number[]>(
			`(dispatchEvent(new Event("afterprint")), ${camera})`,
		);
		await press(cdp, "#orbit .sim-orbit", "Home");
		const home = await act(cdp, "", camera);
		const touch = await cdp.evaluate<string>(
			`getComputedStyle(document.querySelector("#orbit canvas")).touchAction`,
		);
		const play = await cdp.evaluate<boolean>(
			`!!document.querySelector("#orbit [data-play], #rail [data-play]")`,
		);
		return { authored, dragged, after, keyed, printed, unprinted, home, touch, play };
	});
	expect(seen).toEqual({
		authored: [10, 20],
		dragged: [-30, 0],
		after: [-30, 0],
		keyed: [-24, 0],
		printed: [10, 20],
		unprinted: [-24, 0],
		home: [10, 20],
		touch: "pan-y",
		play: false,
	});
}, 30_000);

test("a press the browser cancels reaches a Sim's pointer as cancel, not as an up that clicks", async () => {
	const seen = await inPage(output, async (cdp) => {
		const readout = `document.querySelector("#dot [data-readout]").textContent`;
		await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
		await cdp.evaluate(`document.querySelector("#dot canvas").scrollIntoView({ block: "center" })`);
		const at = await cdp.evaluate<{ x: number; y: number }>(
			`(() => { const r = document.querySelector("#dot canvas").getBoundingClientRect(); return { x: r.left + 100, y: r.top + 120 }; })()`,
		);
		// Below the corner, where Reset shows once the first press changed something.
		const touch = async (end: "touchEnd" | "touchCancel") => {
			await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
			await cdp.send("Input.dispatchTouchEvent", { type: end, touchPoints: [] });
			return act(cdp, "", readout);
		};
		return { cancelled: await touch("touchCancel"), tapped: await touch("touchEnd") };
	});
	expect(seen).toEqual({ cancelled: "100 0", tapped: "100 1" });
}, 30_000);

test("pack fails on a Sim whose maxDt or duration is not a positive number, or that gives both at and step", async () => {
	for (const [name, maxDt] of [
		["zero", "0"],
		["negative", "-0.01"],
	] as const) {
		const page = paramsPage("[]").replace("params={[]}", `maxDt={${maxDt}} still={1}`);
		const { result } = await packMdx(dir, `dt-${name}`, page, { "clock.tsx": CLOCK });
		expect(result.code).not.toBe(0);
		expect(result.stderr).toContain(`<Sim id="p"> maxDt is ${maxDt}`);
	}
	for (const [name, props, message] of [
		["both", "at={clockInit}", "give at (the state at time t) or step"],
		["loop", "duration={0}", "duration is 0"],
	] as const) {
		const page = paramsPage("[]").replace("params={[]}", props);
		const { result } = await packMdx(dir, `time-${name}`, page, { "clock.tsx": CLOCK });
		expect(result.code).not.toBe(0);
		expect(result.stderr).toContain(message);
	}
}, 30_000);

test("pack fails on a Sim inset that is negative, or that has no lab, naming the Sim", async () => {
	for (const [name, props, message] of [
		["negative", "lab inset={{ left: -4 }}", "inset.left is -4"],
		[
			"no-lab",
			"inset={{ left: 8 }}",
			"inset lines up a lab's row, caption, readout and panel: add lab, or drop inset",
		],
	] as const) {
		const page = paramsPage("[]").replace("params={[]}", props);
		const { result } = await packMdx(dir, `inset-${name}`, page, { "clock.tsx": CLOCK });
		expect(result.code).not.toBe(0);
		expect(result.stderr).toContain(`<Sim id="p"> ${message}`);
	}
}, 30_000);

/** A Sim page with param k whose knobs come from `props` (Sim props naming exports of clock.tsx). */
const knobPage = (props: string) => `import { Sim } from "kit";
import * as c from "./clock.tsx";

# Knobs

<Sim id="k" label="Knobs" params={[{ id: "k", label: "K", values: [0, 1, 2] }]} init={c.dotInit} draw={c.slowDraw} ${props} />
`;

test("pack fails on a knob at { x, y } with no drag to move it, saying what to write", async () => {
	for (const [name, handles, knob] of [
		["free", "c.freeKnobs", '"dot" knob'],
		["placed", "c.pickKnobs", '"k" knob'],
	] as const) {
		const { result } = await packMdx(dir, `undragged-${name}`, knobPage(`handles={${handles}}`), {
			"clock.tsx": CLOCK,
		});
		expect(result.code).not.toBe(0);
		expect(result.stderr).toContain(
			`<Sim id="k"> the ${knob} at { x, y } moves only through drag: give the Sim drag={...}`,
		);
	}
}, 30_000);

test("pack fails on handles that throw, naming the Sim and the error, but leaves to the first paint handles that need the canvas", async () => {
	const broken = await packMdx(dir, "broken-knobs", knobPage("handles={c.brokenKnobs}"), {
		"clock.tsx": CLOCK,
	});
	expect(broken.result.code).not.toBe(0);
	expect(broken.result.stderr).toContain('<Sim id="k"> handles threw no knobs today');
	const canvas = await packMdx(dir, "canvas-knobs", knobPage("handles={c.canvasKnobs}"), {
		"clock.tsx": CLOCK,
	});
	expect(canvas.result.code).toBe(0);
	// Not known at pack, the param's control shows until the first paint finds its knob.
	expect(await Bun.file(canvas.output).text()).not.toContain("<div hidden>");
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

test("the view's pen draws in tokens, a knob takes its tone, and a tall ratio narrows the whole figure to fit the screen", async () => {
	const seen = await inPage(output, async (cdp) => {
		await cdp.evaluate(`document.getElementById("pen").scrollIntoView()`);
		await cdp.evaluate(later("0", 200), true);
		return cdp.evaluate<{
			pixel: number[];
			accent: number[];
			labelWidth: number;
			tint: string;
			box: { w: number; h: number; left: number; column: number; screen: number };
			under: [number, number][];
		}>(`(() => {
			const stage = document.querySelector("#pen [data-stage]");
			const r = stage.getBoundingClientRect();
			const column = document.querySelector("main").getBoundingClientRect();
			return {
				pixel: window.penPixel, accent: window.accent, labelWidth: window.labelWidth,
				tint: document.querySelector("#pen .knob").style.getPropertyValue("--knob-tint"),
				box: { w: r.width, h: r.height, left: r.left - column.left, column: column.width, screen: innerHeight },
				under: [...document.querySelectorAll("#pen > .controls, #pen > figcaption")].map((el) => {
					const u = el.getBoundingClientRect();
					return [u.left - r.left, u.right - r.right];
				}),
			};
		})()`);
	});
	expect(seen.pixel).toEqual(seen.accent);
	expect(seen.labelWidth).toBeGreaterThan(10);
	expect(seen.tint).toBe("var(--info)");
	// aspect 0.5 would be twice the column's width tall: the box is 60% of the screen, half as wide, centred.
	expect(Math.abs(seen.box.h - seen.box.screen * 0.6)).toBeLessThan(2);
	expect(Math.abs(seen.box.w - seen.box.h * 0.5)).toBeLessThan(2);
	expect(Math.abs(seen.box.left - (seen.box.column - seen.box.w) / 2)).toBeLessThan(2);
	// What stands under it keeps to its edges.
	expect(seen.under).toEqual([
		[0, 0],
		[0, 0],
	]);
}, 30_000);

test("a colour token the page does not define warns once, by name, and check reports it", async () => {
	const output = await packedMdx(
		dir,
		"unknown-token",
		`import { Sim } from "kit";
import { guessDraw } from "./guess.tsx";

# Guess

<Sim id="guess" label="A guessed token" draw={guessDraw} />
`,
		{
			"guess.tsx": `"use client";
export function guessDraw(v) { v.line([[0, 0], [9, 9]], { color: "--ink-3" }); v.theme.color("--ink-3"); }
`,
		},
	);
	const checked = await runCli(["check", output, "--quick", "--out", dir.path("unknown-token")]);
	const lines = checked.stdout.split("\n").filter((line) => line.includes("--ink-3"));
	expect(lines).toEqual([expect.stringContaining("kit theme lists the tokens")]);
}, 60_000);
