import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LIVE_CSS, liveCss } from "../build/live-css.ts";
import type { Cdp } from "../packages/core/src/cdp.ts";
import { withTestPage } from "./browser.ts";
import { DESKTOP, load, until } from "./support.ts";

test("live.css is what the theme's files make", () => {
	expect(readFileSync(LIVE_CSS, "utf8")).toBe(liveCss());
});

test("live.css registers only names of Fig's own, which its rules use", () => {
	const css = liveCss();
	const names = [...css.matchAll(/@property --([\w-]+)/g)].map(([, name]) => name ?? "");
	expect(names).toContain("fig-_pad");
	for (const name of names) {
		expect(name).toStartWith("fig-");
		expect(css).toContain(`var(--${name})`);
		expect(css).not.toMatch(new RegExp(`(?<![\\w-])--${name.slice("fig-".length)}(?![\\w-])`));
	}
});

/** A host with styles of its own, which the kit's must neither lose to inside a FigScope nor change outside it. */
const HOST = `<!doctype html><html lang="en"><title>Host</title><link rel="stylesheet" href="/app.css"><style>
body { margin: 7px; background: rgb(240, 240, 200); color: rgb(10, 20, 30); font: 20px serif; }
button { background: red; border-radius: 0; }
h1 { font-size: 99px; }
a { color: rgb(0, 128, 0); }
table { border: 5px solid blue; }
.btn { padding: 33px; }
</style>
<div id="host"><h1>Host</h1><button class="btn">Go</button><a href="#x">Link</a><table><tr><td>1</table></div>
<div id="app"></div>
<script>
window.Plot = { plot: () => "host" };
window.press = (selector) => document.querySelector(selector).click();
window.slide = (selector, value) => {
	const input = document.querySelector(selector);
	input.value = value;
	input.dispatchEvent(new Event("input", { bubbles: true }));
	input.dispatchEvent(new Event("change", { bubbles: true }));
};
window.hostLook = () => ["body", ...["h1", "button", "a", "table"].map((el) => "#host " + el), "#outside"].map((selector) => {
	const style = getComputedStyle(document.querySelector(selector));
	return Array.from(style).filter((name) => !name.startsWith("--")).map((name) => name + ":" + style.getPropertyValue(name)).join(";");
});
window.pixels = (selector) => {
	const canvas = document.querySelector(selector);
	const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
	let drawn = 0, light = 0;
	for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 128) { drawn++; light += data[i]; }
	return { drawn, light: drawn ? light / drawn : 0 };
};
</script>
<script type="module" src="/app.js"></script></html>`;

async function bundle(app: string) {
	const { outputs } = await Bun.build({
		entrypoints: [join(import.meta.dir, `fixtures/live/${app}.tsx`)],
		target: "browser",
		jsx: { runtime: "automatic", importSource: "preact" },
	});
	const text = (type: string) => outputs.find((file) => file.type.startsWith(type))?.text() ?? "";
	return { js: await text("text/javascript"), css: await text("text/css") };
}

/** Runs `fn` on the host page with the app mounted; fails on any uncaught error. */
async function inApp(fn: (cdp: Cdp) => Promise<void>, app = "app") {
	const { js, css } = await bundle(app);
	expect(js).not.toContain("node:fs");
	const bodies: Record<string, [string, string]> = {
		"/": [HOST, "text/html"],
		"/app.js": [js, "text/javascript"],
		"/app.css": [css, "text/css"],
	};
	const server = Bun.serve({
		port: 0,
		fetch(request) {
			const [body, type] = bodies[new URL(request.url).pathname] ?? ["", "text/plain"];
			return new Response(body, { headers: { "content-type": `${type}; charset=utf-8` } });
		},
	});
	try {
		await withTestPage(async (cdp) => {
			const errors: string[] = [];
			cdp.on("Runtime.exceptionThrown", ({ exceptionDetails: d }) =>
				errors.push(d.exception?.description ?? d.text),
			);
			await Promise.all(["Page", "Runtime"].map((domain) => cdp.send(`${domain}.enable`)));
			await cdp.send("Emulation.setDeviceMetricsOverride", { ...DESKTOP, deviceScaleFactor: 1 });
			await load(cdp, server.url.href);
			expect(errors).toEqual([]);
			await fn(cdp);
			expect(errors).toEqual([]);
		});
	} finally {
		await server.stop(true);
	}
}

const PATH = (id: string) =>
	`[...document.querySelectorAll("#${id} .plot-area > svg:first-of-type path")].map((p) => p.getAttribute("d")).join()`;

/** Runs `action` and expects the marks of the plot in `id` to change. */
async function redraws(cdp: Cdp, id: string, action: string) {
	const before = await cdp.evaluate<string>(PATH(id));
	expect(before.length).toBeGreaterThan(10);
	await cdp.evaluate(`void ${action}`);
	expect(await until(cdp, `${PATH(id)} !== ${JSON.stringify(before)}`)).toBe(true);
}

test("plots, an Explore and a Sim draw in a host's page and follow their state", async () => {
	await inApp(async (cdp) => {
		await redraws(cdp, "orders", "setK(3)");
		await redraws(cdp, "env", `slide("#pace", 4)`);
		expect(await until(cdp, `document.querySelector("#env").textContent.includes("Pace 4")`)).toBe(
			true,
		);

		const SIM = `pixels("#dot canvas")`;
		const small = await cdp.evaluate<{ drawn: number; light: number }>(SIM);
		expect(small.drawn).toBeGreaterThan(200);
		expect(small.light).toBeGreaterThan(200); // the dark scheme's ink
		await cdp.evaluate(`slide("#dot input[type=range]", 40)`);
		expect(await until(cdp, `${SIM}.drawn > ${small.drawn * 8}`)).toBe(true);
		await cdp.evaluate(`setScheme("light")`);
		expect(await until(cdp, `${SIM}.light < 60`)).toBe(true);
		expect(await cdp.evaluate("document.documentElement.hasAttribute('style')")).toBe(false);

		expect(await cdp.evaluate("[Plot.plot(), typeof Plot.make]")).toEqual(["host", "function"]);
		expect(await cdp.evaluate(`document.querySelectorAll("#chart canvas").length`)).toBe(0);
		await cdp.evaluate("giveCharts()", true);
		expect(await until(cdp, `document.querySelector("#chart canvas") !== null`)).toBe(true);
		const label = `(() => { const { xAxis, textStyle } = echarts.getInstanceByDom(document.getElementById("chart")).getOption();
			return [xAxis[0].axisLabel.color, textStyle.fontFamily.split(",")[0]]; })()`;
		const light = await cdp.evaluate<string[]>(label);
		expect(light[1]).toMatch(/^"?Geist"?$/);
		await cdp.evaluate(`setScheme("dark")`);
		expect(await until(cdp, `${label}[0] !== ${JSON.stringify(light[0])}`)).toBe(true);
		await cdp.evaluate(`setScheme("light")`);
		expect(await until(cdp, `${label}[0] === ${JSON.stringify(light[0])}`)).toBe(true);
		expect(await cdp.evaluate("document.documentElement.hasAttribute('style')")).toBe(false);
		expect(
			await cdp.evaluate(`document.querySelectorAll("svg.control-loop, .tree-diagram svg").length`),
		).toBeGreaterThan(1);
	});
}, 30_000);

test("a stepper steps, links light and a reminder opens, inside its scope only", async () => {
	await inApp(async (cdp) => {
		const state = `["s1", "s2"].map((id) => {
			const el = document.getElementById(id);
			return [el.classList.contains("is-now"), el.dataset.state ?? ""];
		})`;
		expect(await until(cdp, "steps.length === 1")).toBe(true);
		expect(await cdp.evaluate(state)).toEqual([
			[true, "now"],
			[false, "not-yet"],
		]);
		await cdp.evaluate(`press('#walk [data-go="1"]')`);
		expect(await until(cdp, `document.getElementById("s2").dataset.state === "now"`)).toBe(true);
		expect(await cdp.evaluate(state)).toEqual([
			[false, ""],
			[true, "now"],
		]);
		expect(await cdp.evaluate("steps")).toEqual([
			[1, 3],
			[2, 3],
		]);

		await cdp.evaluate(`press("#word")`);
		const lit = `["s2", "word", "s1", "inner", "outside"].map((id) => document.getElementById(id).classList.contains("is-lit"))`;
		expect(await cdp.evaluate(lit)).toEqual([true, true, false, false, false]);

		const box = `document.querySelector(".recall[data-recall-text=load]")`;
		expect(await cdp.evaluate(`[${box}.innerHTML, ${box}.checkVisibility()]`)).toEqual([
			"Load is <b>orders</b> per hour, 1 now.",
			false,
		]);
		await cdp.evaluate(`press("button[data-recall=load]")`);
		expect(await cdp.evaluate(`${box}.checkVisibility()`)).toBe(true);
		await cdp.evaluate("setK(2)");
		expect(await until(cdp, `${box}.textContent.includes("2 now")`)).toBe(true);
	});
}, 30_000);

test("a Question checks itself and tells the host, keeping the choice as the host renders again", async () => {
	await inApp(async (cdp) => {
		expect(
			await cdp.evaluate(`document.querySelector("#preview svg").getBoundingClientRect().width`),
		).toBe(16);
		const { x, y } = await cdp.evaluate<{ x: number; y: number }>(`(() => {
			const row = document.getElementById("unit-kWh").closest("label");
			row.scrollIntoView({ block: "center" });
			const box = row.getBoundingClientRect();
			return { x: box.x + 40, y: box.y + box.height / 2 };
		})()`);
		for (const type of ["mousePressed", "mouseReleased"]) {
			await cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
		}
		expect(await until(cdp, `document.getElementById("heard").textContent === "1 answered"`)).toBe(
			true,
		);
		expect(await cdp.evaluate("answers")).toEqual([
			{ name: "unit", label: "Which one is energy?", value: "kWh", correct: true, touched: true },
		]);
		expect(await cdp.evaluate(`document.getElementById("unit-kWh").checked`)).toBe(true);
		expect(
			await until(
				cdp,
				`document.getElementById("unit-kWh").closest("fieldset").querySelector(":scope > [role=status]").textContent !== ""`,
			),
		).toBe(true);

		await cdp.evaluate(
			`document.getElementById("volts").value = "9"; press(".numeric-entry button")`,
		);
		expect(await cdp.evaluate("answers.at(-1)")).toEqual({
			name: "volts",
			label: "How much?",
			value: "9",
			correct: false,
			touched: true,
		});
		expect(await until(cdp, `document.getElementById("heard").textContent === "2 answered"`)).toBe(
			true,
		);
		expect(
			await cdp.evaluate(
				`[document.getElementById("unit-kWh").checked, document.querySelector(".numeric").dataset.numericResult]`,
			),
		).toEqual([true, "wrong"]);
	});
}, 30_000);

test("the kit's look stays in its scope, and the host's stays out of it", async () => {
	await inApp(async (cdp) => {
		const styled = await cdp.evaluate(`(() => {
			const scope = getComputedStyle(document.querySelector(".study"));
			const next = getComputedStyle(document.querySelector('#walk [data-go="1"]'));
			const host = getComputedStyle(document.documentElement);
			return {
				scheme: scope.colorScheme, accent: scope.getPropertyValue("--accent"), color: scope.color,
				background: next.backgroundColor === "rgb(255, 0, 0)", radius: next.borderTopLeftRadius,
				inner: getComputedStyle(document.getElementById("inner")).color,
				outside: [host.getPropertyValue("--accent"), host.getPropertyValue("--ink"), host.colorScheme],
			};
		})()`);
		expect(styled).toEqual({
			scheme: "dark",
			accent: "rgb(255, 0, 85)",
			color: "rgb(245, 245, 245)",
			background: false,
			radius: "6px",
			inner: "rgb(23, 23, 23)",
			outside: ["", "", "normal"],
		});
		// The host's elements look as they do without the kit's stylesheet.
		const withKit = await cdp.evaluate<string[]>("hostLook()");
		await cdp.evaluate(`document.querySelector("link").disabled = true`);
		const alone = await cdp.evaluate<string[]>("hostLook()");
		const sizes = /(?:^|;)(?:height|block-size|perspective-origin|transform-origin):[^;]*/g;
		expect(withKit.map((look) => look.replace(sizes, ""))).toEqual(
			alone.map((look) => look.replace(sizes, "")),
		);
	});
}, 30_000);

test("each scope has its own controls, and parts that render on their own keep the kit's marks", async () => {
	await inApp(async (cdp) => {
		const text = (id: string) => `document.getElementById("${id}").textContent`;
		expect(await cdp.evaluate(`${text("out1")}.includes("V 1")`)).toBe(true);
		expect(await cdp.evaluate(`${text("out3")}.includes("V 3")`)).toBe(true);
		await cdp.evaluate("setFirst(false)");
		expect(await until(cdp, `document.getElementById("out1") === null`)).toBe(true);
		await cdp.evaluate(`slide("#v3", 2)`);
		expect(await until(cdp, `${text("out3")}.includes("V 2")`)).toBe(true);

		const classes = (id: string) =>
			`document.getElementById("${id}")?.className.split(" ").sort().join(" ")`;
		expect(await until(cdp, `${classes("early")} === "is-linked is-now is-on x"`)).toBe(true);
		await cdp.evaluate(`dress_early("y")`);
		expect(await until(cdp, `${classes("early")} === "is-linked is-now is-on y"`)).toBe(true);
		await cdp.evaluate("setLate(true)");
		expect(await until(cdp, `${classes("late")} === "is-linked is-now is-on x"`)).toBe(true);

		const field = `document.getElementById("way-Up").closest("fieldset").getAttribute("aria-label")`;
		expect(await cdp.evaluate(field)).toBe("Which way?");

		await cdp.evaluate(`window.play = document.querySelector("#parts [data-play]"); play.click()`);
		expect(await cdp.evaluate(`play.getAttribute("aria-pressed")`)).toBe("true");
		await cdp.evaluate("setShown(false)");
		expect(await until(cdp, `play.getAttribute("aria-pressed") === "false"`)).toBe(true);
	});
}, 30_000);

test("Records keep to themselves, and a scope that leaves takes its listeners along", async () => {
	await inApp(async (cdp) => {
		const rows = `[...document.querySelectorAll("#jobs tbody tr")].filter((row) => row.checkVisibility()).length`;
		expect(await cdp.evaluate(rows)).toBe(2);
		await cdp.evaluate(`slide("#jobs input[type=search]", "Brew")`);
		expect(await until(cdp, `${rows} === 1`)).toBe(true);
		expect(await cdp.evaluate("location.hash")).toBe("");

		await cdp.evaluate(`window.refs = 0; addEventListener("ref", () => refs++); press("#word")`);
		expect(await cdp.evaluate("refs")).toBe(1);
		await cdp.evaluate("setShown(false)");
		expect(await until(cdp, `document.getElementById("app").textContent === "Gone"`)).toBe(true);
		const after = await cdp.evaluate("refs");
		await cdp.evaluate(`press("#host button"); press("#app p")`);
		expect(await cdp.evaluate("refs")).toBe(after);
	});
}, 30_000);

const inNested = (fn: (cdp: Cdp) => Promise<void>) => inApp(fn, "nested");

/** Lets the renders, frames and timers an action starts finish. */
const FRAMES = `new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done))))`;

test("a FigScope inside another keeps its own scheme, links, headings and stepper", async () => {
	await inNested(async (cdp) => {
		const shown = `["outer", "inner"].map((id) => ["light", "dark"].filter((copy) => document.querySelector("#" + id + "-images > img." + copy).checkVisibility()).join())`;
		expect(await cdp.evaluate(shown)).toEqual(["dark", "light"]);
		await cdp.evaluate("setFlip(true)");
		expect(await until(cdp, `${shown}.join() === "light,dark"`)).toBe(true);

		const lit = `document.getElementById("twin").classList.contains("is-lit")`;
		await cdp.evaluate(`press("#inner-word")`);
		expect(await cdp.evaluate(lit)).toBe(false);
		await cdp.evaluate(`press("#outer-word")`);
		expect(await cdp.evaluate(lit)).toBe(true);

		const named = `["top", "in-section", "bare", "inside"].map((name) => document.querySelector("input[name=" + name + "]").closest("fieldset").getAttribute("aria-label"))`;
		expect(await cdp.evaluate(named)).toEqual([
			"Outer heading",
			"Section heading",
			"",
			"Inner heading",
		]);

		const at = `["outer-steps", "inner-steps", "plain-steps"].map((id) => document.querySelector("#" + id + " > .player output").textContent + " " + document.querySelector("#" + id + " > ol > .is-now").textContent)`;
		expect(await cdp.evaluate(at)).toEqual(["1 / 3 One", "1 / 2 A", "1 / 2 X"]);
		// One step is too few to step: its part shows, though the stepper around it is live.
		const opacity = `getComputedStyle(document.getElementById("single-part")).opacity`;
		expect(await cdp.evaluate(opacity)).toBe("1");
		const key = (id: string) =>
			`document.getElementById("${id}").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))`;
		await cdp.evaluate(key("inner-steps"));
		await cdp.evaluate(key("plain-steps"));
		expect(await cdp.evaluate(at)).toEqual(["1 / 3 One", "2 / 2 B", "2 / 2 Y"]);
		await cdp.evaluate(`press("#outer-steps > .player [data-go='1']")`);
		expect(await cdp.evaluate(at)).toEqual(["2 / 3 Two", "2 / 2 B", "2 / 2 Y"]);
		expect(
			await cdp.evaluate(
				`["outer-part", "inner-part"].map((id) => document.getElementById(id).classList.contains("is-now"))`,
			),
		).toEqual([true, false]);
	});
}, 30_000);

test("what a Chart is given while it waits for ECharts lands as it does afterwards", async () => {
	await inNested(async (cdp) => {
		const make = (name: string) =>
			`window.${name} = Charts.make(document.getElementById("${name}"), { xAxis: {}, yAxis: { min: 0, max: 100 }, series: [{ id: "a", type: "line", data: [[0, 1]] }, { id: "b", type: "line", data: [[0, 2]] }] })`;
		const updates = (name: string) => `${name}.set({ yAxis: { min: 10 } });
			${name}.set({ series: [{ id: "c", type: "bar", data: [[0, 3]] }] }, ["series"]);
			${name}.set({ yAxis: { name: "Orders" } });`;
		const shown = (name: string) =>
			`(() => { const { yAxis: [y], series } = ${name}.chart.getOption(); return [y.min, y.max, y.name, series.map((s) => s.id + s.type)]; })()`;
		await cdp.evaluate(`{ ${make("early")}; ${updates("early")} }`);
		await cdp.evaluate("giveCharts()", true);
		expect(await until(cdp, "early.chart !== null")).toBe(true);
		expect(await cdp.evaluate(shown("early"))).toEqual([10, 100, "Orders", ["cbar"]]);
		await cdp.evaluate(`void (${make("later")})`);
		expect(await until(cdp, "later.chart !== null")).toBe(true);
		await cdp.evaluate(`{ ${updates("later")} }`);
		expect(await cdp.evaluate(shown("later"))).toEqual(await cdp.evaluate(shown("early")));
	});
}, 30_000);

test("a number's verdict lasts until its answer changes, and choices stay with their values", async () => {
	await inNested(async (cdp) => {
		const verdict = `(() => { const field = document.getElementById("volts").closest("fieldset");
			return [field.dataset.numericResult, field.querySelector(":scope > [role=status]").textContent]; })()`;
		const check = async (value: string) => {
			await cdp.evaluate(
				`document.getElementById("volts").value = "${value}"; press(".numeric-entry button")`,
			);
			await cdp.evaluate(FRAMES, true);
		};
		const change = async (action: string) => {
			await cdp.evaluate(action);
			await cdp.evaluate(FRAMES, true);
		};
		await check("5");
		expect(await cdp.evaluate(verdict)).toEqual(["right", "Right"]);
		await change("setTick(1)");
		expect(await cdp.evaluate(`document.getElementById("tick").textContent`)).toBe("1");
		expect(await cdp.evaluate(verdict)).toEqual(["right", "Right"]);
		await change("setVolts([7, 0])");
		expect(await cdp.evaluate(verdict)).toEqual(["", ""]);
		await check("5");
		expect(await cdp.evaluate(verdict)).toEqual(["wrong", "Wrong"]);
		await change("setVolts([7, 2])");
		expect(await cdp.evaluate(verdict)).toEqual(["", ""]);
		// The host moves on as it hears the answer, before the verdict is said.
		await cdp.evaluate("window.nextVolts = [9, 0]");
		await check("7");
		expect(await cdp.evaluate(verdict)).toEqual(["", ""]);

		const chosen = `[...document.querySelectorAll("input[name=size]")].map((input) => input.value + input.checked)`;
		await cdp.evaluate(`press("#size-M"); press("#size-S")`);
		expect(await cdp.evaluate(chosen)).toEqual(["Strue", "Mtrue", "Lfalse"]);
		await change(`setSizes(["L", "XL", "M", "S"])`);
		expect(await cdp.evaluate(chosen)).toEqual(["Lfalse", "XLfalse", "Mtrue", "Strue"]);
	});
}, 30_000);

test("a host's own properties keep how they inherit and their priority", async () => {
	await inNested(async (cdp) => {
		expect(
			await cdp.evaluate(`(() => { document.body.style.setProperty("--_pad", "5px");
				return getComputedStyle(document.querySelector("#host a")).getPropertyValue("--_pad"); })()`),
		).toBe("5px");
		const ink = `(() => { const { style } = document.documentElement; return [style.getPropertyValue("--ink"), style.getPropertyPriority("--ink")]; })()`;
		await cdp.evaluate(`window.inks = 0;
			new MutationObserver((records) => { inks += records.length; }).observe(document.documentElement, { attributeFilter: ["style"] });
			document.documentElement.style.setProperty("--ink", "red", "important")`);
		await cdp.evaluate("setFlip(true)");
		expect(await until(cdp, "inks > 1")).toBe(true); // the repaint wrote its own ink
		await cdp.evaluate(FRAMES, true);
		expect(await cdp.evaluate(ink)).toEqual(["red", "important"]);
	});
}, 30_000);

test("a stepper goes with its scope, and starts over with one player when it comes back", async () => {
	await inNested(async (cdp) => {
		const state = `[written.querySelectorAll(".player").length, written.querySelector("output")?.textContent, "live" in written.dataset, written.tabIndex]`;
		const right = `written.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }))`;
		await cdp.evaluate(`document.getElementById("late").innerHTML = '<figure id="written" data-stepper data-start="1" data-controls="play"><b data-step="1">1</b><ol data-captions><li>A<li>B<li>C</ol></figure>';
			window.written = document.getElementById("written"); window.stop = wireSteppers(document.getElementById("late"))`);
		for (let round = 0; round < 2; round++) {
			expect(await cdp.evaluate(state)).toEqual([1, "1 / 3", true, 0]);
			await cdp.evaluate(right);
			expect(await cdp.evaluate(state)).toEqual([1, "2 / 3", true, 0]);
			await cdp.evaluate("stop()");
			await cdp.evaluate(right);
			expect(await cdp.evaluate(state)).toEqual([0, null, false, -1]);
			await cdp.evaluate(`window.stop = wireSteppers(document.getElementById("late"))`);
		}

		const player = `outer.querySelectorAll(":scope > .player").length`;
		await cdp.evaluate(`window.outer = document.getElementById("outer-steps"); setShown(false)`);
		expect(await until(cdp, `document.getElementById("outer-steps") === null`)).toBe(true);
		expect(
			await cdp.evaluate(
				`["live" in outer.dataset, outer.querySelector(":scope > .player").hidden]`,
			),
		).toEqual([false, true]);
		await cdp.evaluate("setShown(true)");
		expect(await until(cdp, `document.getElementById("outer-steps") !== null`)).toBe(true);
		await cdp.evaluate(`window.outer = document.getElementById("outer-steps")`);
		expect(await cdp.evaluate(player)).toBe(1);
		await cdp.evaluate(`press("#outer-steps > .player [data-go='1']")`);
		expect(await cdp.evaluate(`outer.querySelector(":scope > .player output").textContent`)).toBe(
			"2 / 3",
		);
	});
}, 30_000);
