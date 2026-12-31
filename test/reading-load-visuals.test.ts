import { afterAll, expect, test } from "bun:test";
import {
	FOLD_HEAVY_LIMIT,
	type ReadingLoad,
	readingWarnings,
	ZERO_VISUAL_FOLDS,
	ZERO_VISUAL_SECTIONS,
	ZERO_VISUAL_WORDS,
} from "../packages/core/src/reading-load.ts";
import { packedMdx, runCli, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
const repeat = <T>(n: number, of: (i: number) => T) => Array.from({ length: n }, (_, i) => of(i));
const folds = (n: number) =>
	repeat(n, (i) => `<details>\n<summary>Fold ${i}</summary>\n\n${words(60)}\n\n</details>`).join(
		"\n\n",
	);
const SVG = `<svg width="200" height="100" viewBox="0 0 200 100" role="img" aria-label="A box"><rect width="200" height="100" /></svg>`;

const parts = (n: number, held: number) =>
	repeat(n, (i) => ({ place: `section ${i + 1}`, words: held, visual: false, unseen: held }));

const load = (over: Partial<ReadingLoad>): ReadingLoad => ({
	firstScreenWords: 0,
	loadWords: 0,
	sections: 1,
	visuals: 0,
	folds: 0,
	bare: [],
	...over,
});

/** What `check` measured on the page, and its warnings about the overview as a whole. */
async function checked(name: string, source: string) {
	const page = await packedMdx(dir, name, source);
	const args = ["check", page, "--view", "none", "--quick", "--json", "--out", dir.path(name)];
	const { code, stdout } = await runCli(args);
	expect(code).toBe(0);
	const { reading, warnings } = JSON.parse(stdout).shots[0] as {
		reading: ReadingLoad;
		warnings: string[];
	};
	return { reading, overview: warnings.filter((w) => w.includes("overview has ")) };
}

test("a page without figures warns from each threshold on, and not below them", () => {
	const below = {
		loadWords: ZERO_VISUAL_WORDS - 1,
		sections: ZERO_VISUAL_SECTIONS - 1,
		folds: ZERO_VISUAL_FOLDS - 1,
		bare: parts(ZERO_VISUAL_SECTIONS, 20),
	};
	expect(readingWarnings(load(below))).toEqual([]);
	for (const at of [
		{ loadWords: ZERO_VISUAL_WORDS },
		{ sections: ZERO_VISUAL_SECTIONS },
		{ folds: ZERO_VISUAL_FOLDS },
	]) {
		expect(readingWarnings(load({ ...below, ...at }))).toHaveLength(1);
		expect(readingWarnings(load({ ...below, ...at, visuals: 1 }))).toEqual([]);
	}
	expect(readingWarnings(load({ loadWords: 300, folds: 1 }))).toEqual([
		"overview has no figure, diagram, chart, table or code in sight (300 words, 1 fold): draw the main points as figures instead of prose and folds",
	]);
});

test("sections without prose, and the topics of one section, are not sections of prose", () => {
	expect(readingWarnings(load({ sections: 5, bare: parts(5, 0) }))).toEqual([]);
	expect(readingWarnings(load({ sections: 1, bare: parts(5, 20) }))).toEqual([]);
});

test("a page with figures warns only when its folds are many and far outnumber them", () => {
	expect(readingWarnings(load({ visuals: 1, folds: FOLD_HEAVY_LIMIT - 1 }))).toEqual([]);
	expect(readingWarnings(load({ visuals: 4, folds: 12 }))).toEqual([]);
	expect(readingWarnings(load({ visuals: 3, folds: FOLD_HEAVY_LIMIT }))).toEqual([
		"overview has 10 <details> folds and only 3 figures in sight: bring the main points out of the folds into figures or a table",
	]);
});

test("check warns about a page of prose alone, though no section is a wall", async () => {
	const { reading, overview } = await checked(
		"prose",
		`# Prose\n\n${repeat(3, (i) => `## Part ${i}\n\n${words(100)}`).join("\n\n")}\n`,
	);
	expect(reading).toMatchObject({ sections: 3, visuals: 0, folds: 0 });
	expect(overview).toEqual([
		expect.stringContaining(
			"has no figure, diagram, chart, table or code in sight (307 words, 0 folds)",
		),
	]);
}, 90_000);

test("check warns about a page of folds alone, and a figure in a closed fold does not count", async () => {
	const { reading, overview } = await checked(
		"folds",
		`# Folds\n\n## Walkthrough\n\n${words(65)}\n\n${folds(5)}\n\n<details>\n<summary>Drawn</summary>\n\n${SVG}\n\n<details>\n<summary>Inner</summary>\n\nMore.\n\n</details>\n\n</details>\n`,
	);
	expect(reading).toMatchObject({ sections: 1, visuals: 0, folds: 6 });
	expect(reading.loadWords).toBeLessThan(100);
	expect(overview).toEqual([expect.stringContaining("words, 6 folds)")]);
}, 90_000);

test("check warns about many folds around one figure", async () => {
	const { reading, overview } = await checked(
		"heavy",
		`# Folds\n\n## Walkthrough\n\n${SVG}\n\n${folds(12)}\n`,
	);
	expect(reading).toMatchObject({ visuals: 1, folds: 12 });
	expect(overview).toEqual([
		expect.stringContaining("overview has 12 <details> folds and only 1 figure in sight"),
	]);
}, 90_000);

test("check leaves a short card with one Question alone", async () => {
	const { reading, overview } = await checked(
		"card",
		`import { Question } from "kit";\n\n# Card\n\n## Which one\n\n${words(100)}\n\n<Question name="q" legend="Which one?" options={["a", "b"]} />\n`,
	);
	expect(reading).toMatchObject({ sections: 1, visuals: 0, folds: 0 });
	expect(overview).toEqual([]);
}, 90_000);

test("check counts a chart, a diagram and a table once each, and leaves a page with figures and some folds alone", async () => {
	const chart = (id: string) =>
		`<Chart id="${id}" label="Costs" option={{ xAxis: { type: "category", data: ["a", "b"] }, yAxis: {}, series: [{ type: "bar", data: [1, 2] }] }} />`;
	const { reading, overview } = await checked(
		"figures",
		`import { Chart } from "kit";\n\n# Figures\n\n## Costs\n\n${chart("one")}\n\n${chart("two")}\n\n\`\`\`mermaid\nflowchart LR\n  a[First] --> b[Second]\n\`\`\`\n\n| Part | Use |\n|---|---|\n| A | 3 |\n\n${folds(4)}\n`,
	);
	expect(reading).toMatchObject({ visuals: 4, folds: 4 });
	expect(overview).toEqual([]);
}, 90_000);

test("check counts no fold in a tree, a ranking or a self-check's answer", async () => {
	const row = (i: number) =>
		`<details><summary><span>Row ${i}</span></summary><p>Detail</p></details>`;
	const { reading, overview } = await checked(
		"rows",
		`import { Question } from "kit";\n\n# Rows\n\n## Tree\n\n<div class="tree">${repeat(15, row).join("")}</div>\n\n## Ranking\n\n<ol class="rank">${repeat(12, (i) => `<li>${row(i)}</li>`).join("")}</ol>\n\n<Question name="q" legend="Why?">Because it is so.</Question>\n`,
	);
	expect(reading).toMatchObject({ visuals: 1, folds: 0 });
	expect(overview).toEqual([]);
}, 90_000);

test("check counts no fold in Records shown as a tree", async () => {
	const { reading, overview } = await checked(
		"records",
		`import { Records } from "kit";\n\nexport const rows = Array.from({ length: 15 }, (_, i) => ({ id: "r" + i, name: "Row " + i, team: "Team " + i }));\n\n# Records\n\n## Rows\n\n<Records id="rows" data={rows} idField="id" fields={{ name: { label: "Name", kind: "text" }, team: { label: "Team", kind: "text" } }} columns={["name"]} groupBy={["team"]} views={["tree"]} />\n`,
	);
	expect(reading).toMatchObject({ visuals: 1, folds: 0 });
	expect(overview).toEqual([]);
}, 90_000);
