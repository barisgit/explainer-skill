import { afterAll, expect, test } from "bun:test";
import { PAGE_JS, type PageReport } from "../skills/explainer/src/page-probes.ts";
import { DESKTOP, inPage, runCli, scratch, type Viewport } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const write = (body: string, direction = "ltr") =>
	dir.write(
		"wide.html",
		`<!doctype html><html dir="${direction}"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><h1>Wide</h1>${body}</body></html>`,
	);
const PHONE: Viewport = { width: 390, height: 844, mobile: true };
/** The culprits check names, at the phone width unless `viewport` says otherwise, for a page whose body is `body`. */
const culpritsOf = (body: string, { direction = "ltr", viewport = PHONE } = {}) =>
	inPage(
		write(body, direction),
		async (cdp) => (await cdp.evaluate<PageReport>(PAGE_JS(true))).culprits.join(", "),
		viewport,
	);
const wideTable = (id: string, width: number) =>
	`<table id="${id}"><tr><td><div style="width:${width}px">wide</div></td></tr></table>`;
const TOKEN = "k3y".repeat(40);

test("check names what makes the page too wide: outermost and furthest first, not what a panel clips, scrolls or folds away (#57)", async () => {
	const kept = [
		`<div style="overflow:hidden">${wideTable("clipped", 1400)}</div>`,
		`<div style="overflow-x:auto">${wideTable("scrolled", 1400)}</div>`,
		`<details><summary>More</summary>${wideTable("folded", 1400)}</details>`,
		`<div style="position:fixed;inset:0 auto auto 0">${wideTable("fixed", 1400)}</div>`,
	].join("");
	const some = `${wideTable("near", 500)}<ul id="list" style="width:600px"><li>one<li>two<li>three</ul>${wideTable("far", 900)}`;

	expect(await culpritsOf(kept + some)).toBe("table#far, ul#list, table#near");
	// An absolute box leaves a clipping parent it is not positioned in, and a child that reaches further than its parent is named too.
	expect(
		await culpritsOf(
			`<div style="overflow:hidden"><div id="loose" style="position:absolute;width:800px">wide</div></div><div id="outer" style="width:500px">${wideTable("inner", 700)}</div>`,
		),
	).toBe("div#loose, table#inner, div#outer");
}, 30_000);

test("check names the box whose own content makes the page too wide, not the boxes around it (#57)", async () => {
	const file = write(`<main><section><p class="src-ref">Source: ${TOKEN}</p></section></main>`);
	const { stdout } = await runCli(["check", file, "--quick", "--view", "none"]);
	expect(stdout).toContain(
		"page overflow at 390px; outside any scroll container: p.src-ref (its content runs past its box: let it wrap)\n",
	);
	expect(await culpritsOf(TOKEN)).toBe("body (its content runs past its box: let it wrap)");
	expect(
		await culpritsOf(
			`<p id="kept" style="overflow:hidden">${TOKEN}</p><p class="hint">In <b><code>${TOKEN}</code></b></p>`,
		),
	).toBe("b in p.hint");
}, 30_000);

test("check names the one wide child of a grid or flex row, not what it stretches or pushes out, and the row when none is (#57)", async () => {
	const row = (css: string, children: string) =>
		`<div id="row" style="display:${css}">${children}</div>`;
	const box = (id: string, width: number) =>
		`<div id="${id}" style="flex:none;width:${width}px">box</div>`;

	expect(
		await culpritsOf(
			row("grid;grid-template-columns:auto auto", `${box("wide", 600)}<p>pushed</p>`),
		),
	).toBe("div#wide");
	expect(await culpritsOf(row("flex", `${box("wide", 600)}<p>pushed</p>`))).toBe("div#wide");
	const tooMany = "div#row (its columns do not fit: let them wrap or shrink)";
	expect(await culpritsOf(row("flex", [1, 2, 3].map((n) => box(`b${n}`, 200)).join("")))).toBe(
		tooMany,
	);
	// A stack (a grid of one column) stretches its paragraphs to the table; a column of a fixed width is the row's own.
	const stack = `<p>${"stretched ".repeat(80)}</p>${wideTable("wide", 600)}<p>stretched</p>`;
	expect(await culpritsOf(row("grid", stack))).toBe("table#wide");
	expect(await culpritsOf(row("grid", `${stack}${wideTable("wider", 700)}`))).toBe("table#wider");
	expect(await culpritsOf(row("grid;grid-template-columns:auto auto", stack))).toBe("table#wide");
	expect(
		await culpritsOf(row("grid;grid-template-columns:600px", "<p>stretched</p><p>stretched</p>")),
	).toBe(tooMany);
}, 30_000);

test("check leaves the grids it measures as they were (#57)", async () => {
	const file = write(
		`<style>div { display: grid }</style><div style="gap: 4px"><p>stretched</p>${wideTable("a", 600)}</div><div><p>stretched</p>${wideTable("b", 500)}</div>`,
	);
	const seen = await inPage(
		file,
		async (cdp) => {
			const { culprits } = await cdp.evaluate<PageReport>(PAGE_JS(true));
			return [
				culprits,
				await cdp.evaluate(
					`[...document.querySelectorAll("div")].map((el) => el.getAttribute("style"))`,
				),
			];
		},
		PHONE,
	);
	expect(seen).toEqual([
		["table#a", "table#b"],
		["gap: 4px", "width:600px", null, "width:500px"],
	]);
}, 30_000);

test("on a right-to-left page check names what reaches too far to the left", async () => {
	const direction = "rtl";
	const wide = '<div id="wide" style="width:1800px">wide</div>';
	expect(await culpritsOf(wide, { direction })).toBe("div#wide");
	expect(await culpritsOf(wide, { direction, viewport: DESKTOP })).toBe("div#wide");
	expect(await culpritsOf(`<p>text</p>${wideTable("table", 900)}`, { direction })).toBe(
		"table#table",
	);
	expect(await culpritsOf(`<p id="token">${TOKEN}</p>`, { direction })).toBe(
		"p#token (its content runs past its box: let it wrap)",
	);
	// What runs off the side a page starts on makes no page wider.
	const off = (flow: string) => `<p id="off" dir="${flow}">${TOKEN}</p>`;
	expect(await culpritsOf(`${off("ltr")}${wide}`, { direction })).toBe("div#wide");
	expect(await culpritsOf(`${off("rtl")}${wideTable("near", 500)}`)).toBe("table#near");
	// What is not drawn reaches nowhere, also once a step has scrolled the page sideways.
	const scrolled = await inPage(
		write(`<p id="hidden" hidden>hidden</p>${wide}`, direction),
		async (cdp) => {
			await cdp.evaluate("scrollBy(-300, 0)");
			return (await cdp.evaluate<PageReport>(PAGE_JS(true))).culprits;
		},
		PHONE,
	);
	expect(scrolled).toEqual(["div#wide"]);
}, 30_000);

test("naming what widens a page of 20,000 elements, all too wide, takes a moment, not check's 20 s for an answer", async () => {
	const file = write(
		`${'<p style="width:500px;margin:0">x</p>'.repeat(14_000)}${'<div style="display:grid"><p>x</p><p style="width:500px;margin:0">x</p></div>'.repeat(2000)}`,
	);
	const [culprits, ms] = await inPage(
		file,
		(cdp) =>
			cdp.evaluate<[string[], number]>(
				`(() => { const start = performance.now(); const { culprits } = ${PAGE_JS(true)}; return [culprits, performance.now() - start]; })()`,
			),
		PHONE,
	);
	expect(culprits).toEqual(["p"]);
	// About 0.1 s; it was 5 s when each element was compared with every other found.
	expect(ms).toBeLessThan(2000);
}, 60_000);
