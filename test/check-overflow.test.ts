import { afterAll, expect, test } from "bun:test";
import { PAGE_JS, type PageReport } from "../skills/explainer/src/page-probes.ts";
import { inPage, runCli, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const write = (body: string) =>
	dir.write(
		"wide.html",
		`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><h1>Wide</h1>${body}</body></html>`,
	);
/** The culprits check names at the phone width for a page whose body is `body`. */
const culpritsOf = (body: string) =>
	inPage(
		write(body),
		async (cdp) => (await cdp.evaluate<PageReport>(PAGE_JS(true))).culprits.join(", "),
		{ width: 390, height: 844, mobile: true },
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
	expect(
		await culpritsOf(row("grid", `<p>stretched</p>${wideTable("wide", 600)}<p>stretched</p>`)),
	).toBe(tooMany);
	expect(await culpritsOf(row("flex", [1, 2, 3].map((n) => box(`b${n}`, 200)).join("")))).toBe(
		tooMany,
	);
}, 30_000);
