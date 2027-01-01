import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isCssTokenName, isFigFrameEvent, isFigHostCommand } from "@fig/embed";
import type { Cdp } from "../packages/core/src/cdp.ts";
import { fixWindowHeights, readEmbedOptions } from "../packages/core/src/embed-mode.ts";
import { type PackOptions, pack, readSource } from "../packages/core/src/index.ts";
import { withTestPage } from "./browser.ts";
import { load, runCli, scratch, until } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const packed = async (name: string, source: string, options?: PackOptions) =>
	(await pack(dir.write(`${name}.mdx`, source), options)).html;

const DETAIL = {
	title: "Queue",
	page: "queue.html",
	markdown: "Reply",
	notes: [{ where: "page", quote: "noon", text: "Why?" }],
	answers: [{ label: "Which?", value: null, note: "", touched: false }],
};

test("the guards take each message with its fields and refuse the rest", () => {
	const answer = { type: "fig:answer", name: "q", label: "Which?", value: "a", touched: true };
	for (const event of [
		{ type: "fig:ready", height: 0, title: "Queue" },
		{ type: "fig:resize", height: 120.5 },
		answer,
		{ ...answer, correct: false, recommended: true },
		{ type: "fig:reply", detail: DETAIL },
		{ type: "fig:navigate", hash: "" },
	]) {
		expect(isFigFrameEvent(event)).toBe(true);
		expect(isFigHostCommand(event)).toBe(false);
	}
	for (const event of [
		null,
		"fig:ready",
		[],
		{},
		{ type: "toString" },
		{ type: "fig:ready", height: 10 },
		{ type: "fig:resize", height: Number.NaN },
		{ type: "fig:resize", height: -1 },
		{ ...answer, touched: "yes" },
		{ ...answer, correct: 1 },
		{ type: "fig:reply", detail: { ...DETAIL, notes: [{ text: "no place" }] } },
		{ type: "fig:reply", detail: { ...DETAIL, title: undefined } },
	]) {
		expect(isFigFrameEvent(event)).toBe(false);
	}
	for (const command of [
		{ type: "fig:scheme", scheme: "auto" },
		{ type: "fig:tokens", tokens: { "--accent": "red" } },
		{ type: "fig:chrome" },
		{ type: "fig:chrome", masthead: false, rail: true },
	]) {
		expect(isFigHostCommand(command)).toBe(true);
		expect(isFigFrameEvent(command)).toBe(false);
	}
	for (const command of [
		{ type: "fig:scheme", scheme: "sepia" },
		{ type: "fig:tokens", tokens: { "--accent": 1 } },
		{ type: "fig:tokens", tokens: ["red"] },
		{ type: "fig:chrome", rail: "hidden" },
	]) {
		expect(isFigHostCommand(command)).toBe(false);
	}
	expect(["--accent", "--c1", "--_x"].map(isCssTokenName)).toEqual([true, true, true]);
	expect(["accent", "--", "--a b", "--a;color", "color"].some(isCssTokenName)).toBe(false);
});

test("window heights become px of an 800 px window; urls, names and widths stay", () => {
	expect(fixWindowHeights("a{height:60svh;margin:-1.5vh .5dvh;width:50vw}")).toBe(
		"a{height:480px;margin:-12px 4px;width:50vw}",
	);
	const kept =
		'.h-60vh,.h-\\[60vh\\]{--60vh:1px}a{--x3vh:1px;color:#33vh;background:url("data:a/3vh") url(b/4vh.png)}';
	expect(fixWindowHeights(kept)).toBe(kept);
});

test("only a page packed with embed carries the bridge", async () => {
	const source = "# Queue\n\nOne barista.\n";
	const alone = await packed("plain", source);
	expect(alone).toBe(await packed("plain", source, { embed: false, chrome: "bare" }));
	expect(alone).not.toContain("data-embed");
	expect(alone).not.toContain("fig:ready");
	const full = await packed("plain", source, { embed: true });
	expect(full).toContain('<html lang="en" data-embed>');
	expect(full).toContain("fig:ready");
	expect(full).toContain("/* embed.css: ");
	const bare = await packed("plain", source, { embed: true, chrome: "bare" });
	expect(bare).toContain('<html lang="en" data-embed data-embed-chrome="bare">');
	expect(readEmbedOptions(alone)).toEqual({});
	expect(readEmbedOptions(full)).toEqual({ embed: true });
	expect(readEmbedOptions(bare)).toEqual({ embed: true, chrome: "bare" });
});

test("unpack preserves --embed and --chrome bare in readSource and its repack command", async () => {
	const page = dir.write("roundtrip/page.mdx", "# Lesson\n\nBody.\n");
	const out = dir.path("roundtrip/lesson.html");
	const unpacked = dir.path("roundtrip/out");
	expect((await runCli(["pack", page, "-o", out, "--embed", "--chrome", "bare"])).code).toBe(0);
	const original = readFileSync(out, "utf8");
	const source = await readSource(original);
	expect(source.options).toEqual({ embed: true, chrome: "bare" });
	const res = await runCli(["unpack", out, "-o", unpacked]);
	expect(res.code).toBe(0);
	expect(res.stdout).toContain(
		`pack ${join(unpacked, "page.mdx")} -o ${out} --embed --chrome bare`,
	);
	const repacked = dir.path("roundtrip/repacked.html");
	expect(
		(
			await runCli([
				"pack",
				join(unpacked, "page.mdx"),
				"-o",
				repacked,
				"--embed",
				"--chrome",
				"bare",
			])
		).code,
	).toBe(0);
	expect(readFileSync(repacked, "utf8")).toBe(original);
});

const { outputs } = await Bun.build({
	entrypoints: [join(import.meta.dir, "../packages/embed/src/index.ts")],
	target: "browser",
});
const sdk = (await outputs[0]?.text()) ?? "";

/** The host page: it mounts /fig.html as srcdoc or by URL and logs every callback as [name, value]. */
const HOST = `<!doctype html><title>Host</title><div id="box" style="width: 900px"></div><script type="module">
import { mountFig } from "/sdk.js";
window.calls = [];
const log = (name) => (value) => calls.push([name, value]);
window.mount = async ({ url, ...options } = {}) => {
	const source = url ? { url } : await (await fetch("/fig.html")).text();
	window.fig = mountFig(document.getElementById("box"), source, {
		...options, onReady: log("ready"), onResize: log("resize"), onAnswer: log("answer"), onReply: log("reply"), onNavigate: log("navigate"),
	});
	window.inside = () => fig.iframe.contentDocument;
};
</script>`;

/** Serves `html` beside a host page, mounts it there and runs `fn` once it is ready; fails on any uncaught error, in either page. */
async function inHost(html: string, options: string, fn: (cdp: Cdp) => Promise<void>) {
	const bodies: Record<string, [string, string]> = {
		"/": [HOST, "text/html"],
		"/sdk.js": [sdk, "text/javascript"],
		"/fig.html": [html, "text/html"],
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
			await load(cdp, server.url.href);
			await cdp.evaluate(`mount(${options})`, true);
			expect(await until(cdp, `calls.some(([name]) => name === "ready")`)).toBe(true);
			await steady(cdp);
			await fn(cdp);
			expect(errors).toEqual([]);
		});
	} finally {
		await server.stop(true);
	}
}

/** Waits until the iframe has kept one height for ten frames, and returns it; fails when it never does. */
async function steady(cdp: Cdp) {
	await cdp.evaluate("window.still = [0, 0]");
	expect(
		await until(
			cdp,
			`(() => { const h = fig.iframe.offsetHeight; still = [h, h === still[0] ? still[1] + 1 : 0]; return still[1] > 10; })()`,
		),
	).toBe(true);
	return cdp.evaluate<number>("fig.iframe.offsetHeight");
}

const last = (cdp: Cdp, name: string) =>
	cdp.evaluate(`calls.findLast(([called]) => called === "${name}")?.[1]`);

const QUESTIONS = `import { Question } from "kit";

# Queue at noon

Orders arrive faster than one barista serves them.

<Question name="first-fix" legend="Which fix would you try first?" options={{ second: "Second barista", steady: "Steadier orders" }} recommended="second" />

<Question name="unit" legend="Which one is energy?" options={["kW", "kWh"]} answer="kWh">A kWh is a kW for an hour.</Question>

<Question name="supply_v" legend="How much?" answer={7.83} tolerance={0.01} unit="V">Halve it.</Question>

<details id="fold"><summary>More</summary><div style="height: 300px">Room</div></details>
`;

test("a host sizes, restyles and hears an embedded page", async () => {
	const html = await packed("questions", QUESTIONS, { embed: true, chrome: "bare" });
	await inHost(
		html,
		`{ tokens: { "--bad name": "red", "--ink": "rgb(1, 2, 3)" } }`,
		async (cdp) => {
			const ready = await cdp.evaluate<{ height: number; title: string }>(`calls[0][1]`);
			expect(ready.title).toBe("Queue at noon");
			expect(ready.height).toBeGreaterThan(0);
			expect(
				await cdp.evaluate(
					`[...inside().querySelectorAll(".masthead, .reader-bar")].map((el) => el.checkVisibility())`,
				),
			).toEqual([false, false]);
			expect(await cdp.evaluate(`inside().documentElement.style.cssText`)).toBe(
				"--ink: rgb(1, 2, 3);",
			);

			// The iframe fits the page exactly, and follows it both ways.
			const closed = await steady(cdp);
			expect(await cdp.evaluate(`inside().documentElement.scrollHeight`)).toBe(closed);
			await cdp.evaluate(`inside().getElementById("fold").open = true`);
			expect(await until(cdp, `fig.iframe.offsetHeight >= ${closed + 300}`)).toBe(true);
			expect(await last(cdp, "resize")).toBe(await steady(cdp));
			await cdp.evaluate(`inside().getElementById("fold").open = false`);
			expect(await until(cdp, `fig.iframe.offsetHeight === ${closed}`)).toBe(true);
			expect(await last(cdp, "resize")).toBe(closed);

			await cdp.evaluate(`fig.setScheme("dark")`);
			expect(await until(cdp, `inside().documentElement.dataset.scheme === "dark"`)).toBe(true);
			expect(await cdp.evaluate(`inside().querySelector(".scheme-picker").value`)).toBe("dark");
			await cdp.evaluate(`fig.setScheme("auto")`);
			expect(await until(cdp, `!("scheme" in inside().documentElement.dataset)`)).toBe(true);
			await cdp.evaluate(`fig.setTokens({ "--accent": "rgb(255, 0, 85)" })`);
			const accent = `fig.iframe.contentWindow.getComputedStyle(inside().documentElement).getPropertyValue("--accent")`;
			expect(await until(cdp, `${accent} === "rgb(255, 0, 85)"`)).toBe(true);
			await cdp.evaluate(`fig.setChrome({ masthead: true })`);
			expect(await until(cdp, `inside().querySelector(".masthead").checkVisibility()`)).toBe(true);
			expect(await cdp.evaluate(`inside().querySelector(".reader-bar").checkVisibility()`)).toBe(
				false,
			);

			await cdp.evaluate(`fig.destroy()`);
			expect(await cdp.evaluate(`document.querySelectorAll("iframe").length`)).toBe(0);
		},
	);
}, 30_000);

test("answers, a copied reply and navigation reach the host", async () => {
	const html = await packed(
		"answers",
		`${QUESTIONS.replace("{ Question }", "{ Question, View }")}
<a id="open" href="#detail">The detail</a>

<View name="detail">

# Detail

</View>
`,
		{ embed: true },
	);
	await inHost(html, "{}", async (cdp) => {
		const click = async (id: string) => {
			await cdp.evaluate(`calls.length = 0, inside().getElementById("${id}").click()`);
			expect(await until(cdp, `calls.some(([name]) => name === "answer")`)).toBe(true);
			return last(cdp, "answer");
		};
		const fix = { type: "fig:answer", name: "first-fix", label: "Which fix would you try first?" };
		expect(await click("first-fix-steady")).toEqual({
			...fix,
			value: "steady",
			touched: true,
			recommended: false,
		});
		expect(await click("first-fix-second")).toEqual({
			...fix,
			value: "second",
			touched: true,
			recommended: true,
		});
		const unit = { type: "fig:answer", name: "unit", label: "Which one is energy?", touched: true };
		expect(await click("unit-kW")).toEqual({ ...unit, value: "kW", correct: false });
		expect(await click("unit-kWh")).toEqual({ ...unit, value: "kWh", correct: true });

		// A number is answered when it is checked, not while it is typed or left.
		await cdp.evaluate(`calls.length = 0, inside().getElementById("supply_5f_v").focus()`);
		await cdp.send("Input.insertText", { text: "7.83" });
		await cdp.evaluate(`inside().querySelector(".numeric-entry > button").click()`);
		expect(await until(cdp, `calls.some(([name]) => name === "answer")`)).toBe(true);
		expect(await cdp.evaluate(`calls.filter(([name]) => name === "answer")`)).toEqual([
			[
				"answer",
				{
					type: "fig:answer",
					name: "supply_v",
					label: "How much?",
					value: "7.83",
					touched: true,
					correct: true,
				},
			],
		]);

		await cdp.evaluate(`inside().querySelector(".reply-bar .btn.primary").click()`);
		await cdp.evaluate(`inside().querySelector(".reply-copy").click()`);
		expect(await until(cdp, `calls.some(([name]) => name === "reply")`)).toBe(true);
		expect(await last(cdp, "reply")).toMatchObject({
			title: "Queue at noon",
			answers: [{ value: "Second barista", touched: true, recommended: true }],
		});

		// Clearing takes each answer back, in events the reader did not make.
		await cdp.evaluate(`calls.length = 0, inside().querySelector("dialog").close()`);
		const clear = `[...inside().querySelectorAll(".reply-bar button")].find((b) => /^Clear/.test(b.textContent)).click()`;
		await cdp.evaluate(clear);
		await cdp.evaluate(clear);
		expect(await until(cdp, `calls.filter(([name]) => name === "answer").length === 3`)).toBe(true);
		expect(
			await cdp.evaluate(`calls.map(([, a]) => [a.name, a.value, a.touched, a.correct ?? null])`),
		).toEqual([
			["first-fix", "", false, null],
			["unit", "", false, null],
			["supply_v", "", false, null],
		]);

		// Through the link: a srcdoc page's own hash links must stay in it.
		await cdp.evaluate(`inside().getElementById("open").click()`);
		expect(await until(cdp, `calls.some(([name]) => name === "navigate")`)).toBe(true);
		expect(await last(cdp, "navigate")).toBe("#detail");
		expect(
			await cdp.evaluate(
				`inside().querySelector("[data-view=detail]").classList.contains("active")`,
			),
		).toBe(true);
	});
}, 30_000);

test("sizes taken from the window do not follow the iframe, and a pinned scrolly keeps its player", async () => {
	dir.write(
		"swing.tsx",
		`"use client";\nimport { Sim } from "kit";\nexport const Swing = () => <Sim label="Swing" aspect={1} draw={({ dot }) => dot(10, 10)} />;\n`,
	);
	const html = await packed(
		"heights",
		`import { Chart, Stepper } from "kit";
import { Swing } from "./swing.tsx";

# Heights

<Swing />

<div class="scrolly pinned">
<Stepper captions={["One.", "Two.", "Three.", "Four."]}>
<svg viewBox="0 0 100 50" role="img" aria-label="Box"><rect width="100" height="50" /></svg>
</Stepper>
</div>

<Chart label="Orders" height="40vh" option={{ xAxis: { type: "category", data: ["a", "b"] }, yAxis: {}, series: [{ type: "bar", data: [1, 2], itemStyle: { color: "var(--accent)" } }] }} />
`,
		{ embed: true },
	);
	await inHost(html, "{}", async (cdp) => {
		await steady(cdp);
		// A square Sim is held to 60svh, 480 px of the 800 the page is laid out for.
		expect(await cdp.evaluate(`inside().querySelector("canvas").offsetHeight`)).toBe(480);
		expect(await cdp.evaluate(`inside().querySelector(".chart").offsetHeight`)).toBe(320);
		expect(await cdp.evaluate(`inside().querySelector(".scrolly .player").checkVisibility()`)).toBe(
			true,
		);

		// A live chart's canvas takes a token the host sets, although only --ink makes charts.js draw again.
		const pixel = `(() => { const c = inside().querySelector(".chart canvas"); if (!c) return ""; const { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height); for (let i = 0; i < data.length; i += 4) if (data[i] === 255 && data[i + 1] === 0 && data[i + 2] === 85) return "pink"; return "none"; })()`;
		expect(await until(cdp, `${pixel} === "none"`)).toBe(true);
		await cdp.evaluate(`fig.setTokens({ "--accent": "rgb(255, 0, 85)" })`);
		expect(await until(cdp, `${pixel} === "pink"`)).toBe(true);
		expect(await cdp.evaluate(`inside().documentElement.style.getPropertyValue("--ink")`)).toBe("");
	});
}, 30_000);

test("sizes, addresses and dialogs the page's code makes work in the frame", async () => {
	dir.write(
		"late.tsx",
		`"use client";
import { useState } from "preact/hooks";
export function Late() {
	const [open, setOpen] = useState(false);
	return <div><button id="late" onClick={() => setOpen(true)}>Show</button>{open && <div id="tall" style={{ minHeight: "100vh" }}>Tall</div>}</div>;
}
`,
	);
	const html = await packed(
		"late",
		`import { Late } from "./late.tsx";\n\n# Late\n\n<Late />\n\n<button id="opener">Open</button>\n\n<dialog style="height:90vh">Local dialog</dialog>\n`,
		{ embed: true, chrome: "bare" },
	);
	await inHost(html, "{}", async (cdp) => {
		await cdp.evaluate(
			`inside().getElementById("opener").click();inside().querySelector("dialog").showModal()`,
		);
		expect(await until(cdp, `inside().querySelector("dialog[open]")`)).toBeTruthy();
		const [top, bottom, height] = await cdp.evaluate<[number, number, number]>(
			`(() => { const r = inside().querySelector("dialog").getBoundingClientRect(); return [r.top, r.bottom, fig.iframe.offsetHeight]; })()`,
		);
		expect(top).toBeGreaterThanOrEqual(0);
		expect(bottom).toBeLessThanOrEqual(height);
		await cdp.evaluate(`inside().querySelector("dialog").close()`);

		// In a frame taller than the host's window a local dialog opens by its button, not in the frame's middle.
		await cdp.evaluate(`inside().body.style.paddingBottom = "4000px"`);
		await steady(cdp);
		await cdp.evaluate(
			`inside().getElementById("opener").click();inside().querySelector("dialog").showModal()`,
		);
		expect(
			await until(cdp, `inside().querySelector("dialog[open]")?.getBoundingClientRect().top < 100`),
		).toBe(true);
		await cdp.evaluate(`inside().querySelector("dialog").close()`);

		await cdp.evaluate(`inside().getElementById("late").click()`);
		expect(await until(cdp, `inside().getElementById("tall")?.offsetHeight === 800`)).toBe(true);
		await steady(cdp);

		// What a Records block does for a view of its own, then for its default one.
		await cdp.evaluate(
			`fig.iframe.contentWindow.eval('history.replaceState(null, "", "#plan?view=table")')`,
		);
		expect(await cdp.evaluate(`fig.iframe.contentWindow.location.hash`)).toBe("#plan?view=table");
		await cdp.evaluate(
			`fig.iframe.contentWindow.eval('history.replaceState(null, "", location.pathname + location.search)')`,
		);
		expect(await cdp.evaluate(`fig.iframe.contentWindow.location.href`)).toBe("about:srcdoc");
	});
}, 30_000);

for (const source of ["url", "srcdoc"]) {
	test(`expanding a figure in a long ${source} lesson fits the reader's window, not the iframe`, async () => {
		const html = await packed(
			"long-lesson",
			`# Weather

\`\`\`mermaid
flowchart LR
  a[Cloud] --> b[Rain]
\`\`\`
`,
			{ embed: true, chrome: "bare" },
		);
		await inHost(
			html,
			source === "url" ? '{ url: "/fig.html", minHeight: 800 }' : "{minHeight:800}",
			async (cdp) => {
				await cdp.send("Emulation.setDeviceMetricsOverride", {
					width: 1200,
					height: 600,
					deviceScaleFactor: 1,
					mobile: false,
				});
				await cdp.evaluate(`
			document.getElementById("box").style.width = "600px";
			inside().body.style.paddingBlock = "1800px";
		`);
				await steady(cdp);
				const point = await cdp.evaluate<{ x: number; y: number }>(`(() => {
			const trigger = inside().querySelector(".figure-zoom");
			const r = trigger.getBoundingClientRect();
			scrollBy(0, fig.iframe.getBoundingClientRect().top + r.top - 80);
			const frame = fig.iframe.getBoundingClientRect();
			return { x: frame.left + r.left + r.width / 2, y: frame.top + r.top + r.height / 2 };
		})()`);
				await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
				await steady(cdp);
				for (const type of ["mousePressed", "mouseReleased"]) {
					await cdp.send("Input.dispatchMouseEvent", {
						type,
						...point,
						button: "left",
						clickCount: 1,
					});
				}
				const viewer = `document.querySelector("[data-fig-viewer]")?.shadowRoot.querySelector("dialog[open]")`;
				expect(await until(cdp, viewer)).toBe(true);
				const bounds = await cdp.evaluate<{ top: number; bottom: number; width: number }>(
					`(${viewer}).getBoundingClientRect().toJSON()`,
				);
				expect(bounds.top).toBeGreaterThanOrEqual(0);
				expect(bounds.bottom).toBeLessThanOrEqual(600);
				expect(bounds.width).toBeGreaterThan(600);
				await cdp.evaluate(`(${viewer}).querySelector('[aria-label="Zoom in"]').click()`);
				expect(await cdp.evaluate(`(${viewer}).querySelector('.viewer-art').style.width`)).toBe(
					"150%",
				);
				await cdp.evaluate(`(${viewer}).close()`);
				expect(
					await until(
						cdp,
						`!document.querySelector("[data-fig-viewer]") && inside().activeElement.matches('.figure-zoom')`,
					),
				).toBe(true);
				await cdp.evaluate(`inside().querySelector('.figure-zoom').click();fig.destroy()`);
				expect(await until(cdp, `!document.querySelector("[data-fig-viewer]")`)).toBe(true);
			},
		);
	}, 30_000);
}

test("several inline figs mounted with distinct ids keep their saved answers apart", async () => {
	const html = await packed("keep-ids", QUESTIONS, { embed: true, chrome: "bare" });
	await inHost(html, '{ id: "lesson-a" }', async (cdp) => {
		const mountExtra = `(async (slot, id) => {
			const raw = await (await fetch("/fig.html")).text();
			const box = document.createElement("div");
			box.style.width = "900px";
			document.body.append(box);
			const { mountFig } = await import("/sdk.js");
			window[slot] = await new Promise((resolve) => {
				const m = mountFig(box, raw, { id, onReady: () => resolve(m) });
			});
		})`;
		// Pick one answer in lesson-a, then mount lesson-b from the same HTML and pick another.
		await cdp.evaluate(`inside().getElementById("first-fix-steady").click()`);
		await cdp.evaluate(`${mountExtra}("figB", "lesson-b")`, true);
		await cdp.evaluate(`figB.iframe.contentDocument.getElementById("first-fix-second").click()`);

		// Remount both with the same ids and verify each kept its own answer.
		await cdp.evaluate(`fig.destroy(); figB.destroy(); calls.length = 0;`);
		await cdp.evaluate(`mount({ id: "lesson-a" })`, true);
		expect(await until(cdp, `calls.some(([name]) => name === "ready")`)).toBe(true);
		await cdp.evaluate(`${mountExtra}("figB2", "lesson-b")`, true);
		expect(await cdp.evaluate(`inside().getElementById("first-fix-steady").checked`)).toBe(true);
		expect(await cdp.evaluate(`inside().getElementById("first-fix-second").checked`)).toBe(false);
		expect(
			await cdp.evaluate(`figB2.iframe.contentDocument.getElementById("first-fix-second").checked`),
		).toBe(true);
		expect(
			await cdp.evaluate(`figB2.iframe.contentDocument.getElementById("first-fix-steady").checked`),
		).toBe(false);
	});
}, 30_000);
