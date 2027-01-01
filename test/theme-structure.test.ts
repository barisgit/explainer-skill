import { afterAll, beforeAll, expect, test } from "bun:test";
import {
	DESKTOP,
	inPage,
	packAndRun,
	packHtml,
	pageContract,
	runCli,
	scratch,
	WIDTHS,
} from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);
const HEAD = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="kit:theme.css"></head><body><main class="page">`;

test("unbroken prose wraps within its column without changing code or hyphenation", async () => {
	const word = `https://example.org/${"unbroken".repeat(24)}`;
	const page = `${HEAD}<p data-wrap><a href="https://example.org">${word}</a></p><p data-wrap>${word}</p><ul><li data-wrap>${word}</li></ul><table style="width:100%;table-layout:fixed"><tr><td data-wrap>${word}</td></tr></table><figure><figcaption data-wrap>${word}</figcaption></figure><aside class="note" data-wrap>${word}</aside><pre><code>${word}</code></pre></main><script>
${pageContract({
	"prose stays inside each box": `[...document.querySelectorAll("[data-wrap]")].every(el => { const range = document.createRange(); range.selectNodeContents(el); const box = el.getBoundingClientRect(); return [...range.getClientRects()].every(r => r.left >= box.left - 1 && r.right <= box.right + 1); })`,
	"the viewport does not scroll sideways": `document.documentElement.scrollWidth <= innerWidth`,
	"normal hyphenation stays manual": `getComputedStyle(document.querySelector("p")).hyphens === "manual"`,
	"desktop code still scrolls": `innerWidth <= 640 || (getComputedStyle(document.querySelector("pre")).whiteSpace === "pre" && document.querySelector("pre").scrollWidth > document.querySelector("pre").clientWidth)`,
})}</script></body></html>`;
	expect(
		await packAndRun(dir, "prose-wrap", page, {
			widths: [390, 700, 1000, 1440].map((width) => ({ width, height: 900, mobile: false })),
		}),
	).toEqual([]);
}, 30_000);

const figureLayout = dir.path("figure-layout.html");
beforeAll(async () => {
	const result = await runCli([
		"pack",
		`${import.meta.dir}/fixtures/figure-layout/page.mdx`,
		"-o",
		figureLayout,
	]);
	expect(result.stderr).toBe("");
	expect(result.code).toBe(0);
});

test("figure images fit their columns without stretching (#317)", async () => {
	for (const viewport of WIDTHS) {
		const { images, overflow, position } = await inPage(
			figureLayout,
			(cdp) =>
				cdp.evaluate<{
					images: { id: string; width: number; height: number; column: number }[];
					overflow: number;
					position: string;
				}>(`(() => ({
			images: [...document.querySelectorAll("#single, #sized, #prose-figure, #beside-figure")].map(figure => {
				const { width, height } = figure.querySelector("img").getBoundingClientRect();
				return { id: figure.id, width, height, column: figure.getBoundingClientRect().width };
			}),
			overflow: document.documentElement.scrollWidth - innerWidth,
			position: getComputedStyle(document.querySelector("#beside-figure")).position,
		}))()`),
			viewport,
		);
		expect(images).toHaveLength(4);
		for (const { id, width, height, column } of images) {
			expect(Math.abs(width - Math.min(540, column)), id).toBeLessThan(1);
			expect(width / height, id).toBeCloseTo(3);
		}
		expect(overflow).toBe(0);
		expect(position).toBe(viewport.mobile ? "static" : "sticky");
	}
}, 30_000);

test("plain figures leave only hairlines in a split and keep prose spacing (#320)", async () => {
	for (const viewport of WIDTHS) {
		const spacing = await inPage(
			figureLayout,
			(cdp) =>
				cdp.evaluate(`(() => {
			const split = document.querySelector("#pair");
			const style = getComputedStyle(split);
			const blockMargins = (el) => {
				const { marginBlockStart, marginBlockEnd } = getComputedStyle(el);
				return [marginBlockStart, marginBlockEnd];
			};
			return {
				columns: Array.from(split.children, blockMargins),
				hairlines: [style.borderBlockStartWidth, style.gap, style.borderBlockEndWidth],
				prose: blockMargins(document.querySelector("#prose-figure")),
			};
		})()`),
			viewport,
		);
		expect(spacing).toEqual({
			columns: [
				["0px", "0px"],
				["0px", "0px"],
			],
			hairlines: ["1px", "1px", "1px"],
			prose: ["32px", "32px"],
		});
	}
}, 30_000);

const seg = (id: string, texts: string[]) =>
	`<div class="seg" role="radiogroup" id="${id}">${texts.map((text, i) => `<label><input type="radio" name="${id}"${i === 0 ? " checked" : ""}><span>${text}</span></label>`).join("")}</div>`;
const tabs = (id: string, texts: string[], style = "") =>
	`<div role="tablist" id="${id}">${texts.map((text, i) => `<button type="button" role="tab" aria-selected="${i === 0}"${style && ` style="${style}"`}>${text}</button>`).join("")}</div>`;
const BOX = `const box = (css) => { const r = document.querySelector(css).getBoundingClientRect(); return { left: Math.round(r.left * 10) / 10, right: Math.round(r.right * 10) / 10, height: r.height }; };`;

test("tabs stand on both edges of their place, in a figure's inset and a filled tray too, and scroll only when they do not fit", async () => {
	const file = dir.path("tabs.html");
	const { error } = await packHtml(
		dir.write(
			"tabs.src.html",
			`${HEAD}<figure class="fig"><div class="controls">${tabs("row", ["One", "Two"])}<button class="btn" id="next">Next</button></div><div id="line" style="display:flex;justify-content:flex-end">${tabs("end", ["One", "Two"])}</div><div id="place" style="inline-size:300px;overflow:auto">${tabs("fits", ["One", "Two"], "flex:none;inline-size:148px")}${tabs("wide", ["One", "Two"], "flex:none;inline-size:200px")}</div><div style="display:inline-block">${tabs("shrunk", ["One", "Two"])}</div></figure><figure class="fig panel" style="--pad:1rem"><p id="text">Text</p>${tabs("inset", ["One", "Two"])}<br>${seg("cells", ["One", "Two"])}</figure><figure class="fig" style="--control-tray:var(--sunken);--control-tray-inset:8px">${tabs("tray", ["One", "Two"])}<br>${seg("filled", ["One", "Two"])}</figure><figure class="fig" id="none" style="--pad:0">${tabs("bare", ["One", "Two"], "flex:none;inline-size:900px")}</figure></main></body></html>`,
		),
		file,
	);
	expect(error).toBe("");
	const read = await inPage(
		file,
		(cdp) =>
			cdp.evaluate(`(() => { ${BOX}
			const past = (id) => { const el = document.getElementById(id); return el.scrollWidth - el.clientWidth; };
			const text = box("#text").left + parseFloat(getComputedStyle(document.querySelector("#text")).paddingInlineStart);
			return {
				gap: box("#next").left - box("#row > :last-child").right,
				end: box("#line").right - box("#end > :last-child").right,
				scrolls: { fits: past("fits"), shrunk: past("shrunk"), wide: past("wide") > 0, place: past("place") },
				inset: [box("#inset > *").left - text, box("#cells span").left - text],
				bare: { scrolls: past("bare") > 0, past: box("#bare").right - box("#none").right },
				trays: [box("#tray").left - box("#filled").left, box("#tray > *").left - box("#filled span").left],
			};
		})()`),
		DESKTOP,
	);
	expect(read).toEqual({
		gap: 24,
		end: 0,
		scrolls: { fits: 0, shrunk: 0, wide: true, place: 0 },
		inset: [0, 0],
		bare: { scrolls: true, past: 0 },
		trays: [0, 0],
	});
}, 30_000);

test("a question's answers fill the column on a phone, each on its own line", async () => {
	const file = dir.path("answers.html");
	const { error } = await packHtml(
		dir.write(
			"answers.src.html",
			`${HEAD}<fieldset data-reply="plan"><legend>Which plan?</legend>${seg("answers", ["One", "Two, with more words"])}</fieldset></main></body></html>`,
		),
		file,
	);
	expect(error).toBe("");
	const { cells, column } = await inPage(
		file,
		(cdp) =>
			cdp.evaluate<{ cells: number[]; column: number }>(`(() => { ${BOX}
			const width = (css) => box(css).right - box(css).left;
			return { cells: [1, 2].map((n) => width("#answers label:nth-child(" + n + ") > span")), column: width("fieldset") };
		})()`),
		WIDTHS[1],
	);
	expect(cells).toEqual([column, column]);
}, 30_000);

test("a choice's cells on one line are as tall as the tallest, and keep their height in a row that stretches them", async () => {
	const file = dir.path("cells.html");
	const { error } = await packHtml(
		dir.write(
			"cells.src.html",
			`${HEAD}<div class="toolbar">${seg("line", ["Grouped tree overview", "Table", "Board"])}</div><div style="display:flex">${seg("beside", ["One", "Two"])}<p>${"Words beside the choice. ".repeat(20)}</p></div></main></body></html>`,
		),
		file,
	);
	expect(error).toBe("");
	const { line, beside } = await inPage(
		file,
		(cdp) =>
			cdp.evaluate<{ line: number[]; beside: number[] }>(`(() => {
			const heights = (id) => [...document.querySelectorAll("#" + id + " span")].map((cell) => cell.getBoundingClientRect().height);
			return { line: heights("line"), beside: heights("beside") };
		})()`),
		WIDTHS[1],
	);
	expect(line[0]).toBeGreaterThan(40);
	expect(line).toEqual(Array(3).fill(line[0]));
	expect(beside).toEqual([32, 32]);
}, 30_000);

test("a link and a button in a stage's readout take a click, and its text leaves the drawing the pointer", async () => {
	const at = (selector: string) =>
		`(() => { const r = document.querySelector("${selector}").getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); })()`;
	const page = `${HEAD}<div data-stage style="height:100px"><canvas height="100"></canvas><div data-readout><span id="text">Load 40</span> <a href="#payload">More</a> <button type="button">Reset</button></div></div></main><script>
${pageContract({
	"the link is hit": `${at("[data-readout] a")}.tagName === "A"`,
	"the button is hit": `${at("[data-readout] button")}.tagName === "BUTTON"`,
	"the text is not": `${at("#text")}.tagName === "CANVAS"`,
})}</script></body></html>`;
	expect(await packAndRun(dir, "readout-link", page)).toEqual([]);
}, 30_000);
