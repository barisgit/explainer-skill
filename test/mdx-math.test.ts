import { afterAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { inPage, packMdx, pageContract, runCli, runPacked, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

/** A study page's math: inline formulas in a sentence, an aligned derivation, an equation wider than a phone and a formula sheet. */
const PAGE = `# The µA723 in formulas

The divider sets the output, $V_{out} = V_{ref}\\left(1 + \\frac{R_1}{R_2}\\right)$, and the sense resistor the limit, $I_{sc} = \\frac{V_{BE}}{R_{sc}}$.

## Heat

A long chain stays one piece in a sentence: $a_1 + a_2 + a_3 + a_4 + a_5 + a_6 + a_7 + a_8 = b$ while $a_1 + b$ is short.

$$
\\begin{aligned} V_{out} &= V_{ref}\\,\\frac{R_1 + R_2}{R_2} \\\\ &\\approx 16.6\\,\\text{V} \\end{aligned}
$$

$$
P_{diss} = (V_{in} - V_{out})\\,I_{load} + V_{in}\\,I_q = (24\\,\\text{V} - 15\\,\\text{V})\\cdot 0.15\\,\\text{A} + 24\\,\\text{V}\\cdot 2.3\\,\\text{mA} = 1.405\\,\\text{W}
$$

## Formula sheet

| Quantity | Formula |
|---|---|
| Dissipation | $P_{diss} = (V_{in} - V_{out})\\,I_{load} + V_{in}\\,I_q = 1.35\\,\\text{W} + 0.055\\,\\text{W}$ |
`;

/** One-line `$$...$$` paragraphs after the title's paragraph, in prose, a loose and a tight list item, and one inside a sentence. */
const LONE_DISPLAY =
	"# Ratio\n\nThe lede.\n\n$$x=1$$\n\n## Steps\n\nFrom the difference and the sum:\n\n$$m=\\frac{a-b}{a+b}.$$\n\n1. A loose step.\n\n   $$y = 2$$\n\n- $$z = 3$$\n- A tight item.\n\nIn a sentence $$w$$ stays inline.\n";

describe("TeX math in an .mdx page", () => {
	test("adjacent punctuation moves with inline math, without swallowing spaces or the next word", async () => {
		const { output, result } = await packMdx(
			dir,
			"punctuation",
			"# Punctuation\n\nThe ratio is ($x+y$), then $z$ ; not right next to it.\n",
		);
		expect(result.code).toBe(0);
		const seen = await inPage(output, (cdp) =>
			cdp.evaluate(`(() => {
				const p = document.querySelector("p");
				const math = p.querySelector("math");
				const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
				let text;
				while ((text = walker.nextNode()) && !text.data.startsWith("),")) {}
				const rect = (start, end) => {
					const range = document.createRange();
					range.setStart(text, start); range.setEnd(text, end);
					return range.getBoundingClientRect();
				};
				p.style.width = math.getBoundingClientRect().width + rect(0, 2).width / 2 + "px";
				const formula = math.getBoundingClientRect();
				return [
					rect(0, 2).top < formula.bottom,
					p.textContent,
					p.querySelectorAll("math")[1].nextSibling.textContent,
				];
			})()`),
		);
		expect(seen).toEqual([
			true,
			"The ratio is (x+y), then z ; not right next to it.",
			" ; not right next to it.",
		]);
	}, 30_000);

	test("renders to MathML in pack without a math runtime, and only a page with math carries the math stylesheet", async () => {
		const math = await packMdx(dir, "math", PAGE);
		expect(math.result.stderr).toBe("");
		const html = readFileSync(math.output, "utf8");
		expect(html).toContain(', <span class="math-tail"><math><mrow><msub><mi>V</mi>');
		expect(html).toContain('<div class="math"><math display="block" class="tml-display"');
		expect(html).toContain("<mtable");
		expect(html).toContain("font-family: 'Temml'");

		const plain = await packMdx(dir, "plain", "# No math\n\nA price of \\$5 and \\$6 is text.\n");
		expect(plain.result.stderr).toBe("");
		const text = readFileSync(plain.output, "utf8");
		expect(text).not.toMatch(/<math|Temml|tml-/);
		expect(html.match(/<script\b/g)).toEqual(text.match(/<script\b/g));
	});

	test.each([
		["costs $5 and $6 a month", "$5 and $"],
		["from $5-$10 a month", "$5-$"],
	])(
		"two dollar amounts in prose (%s) fail the pack instead of turning into math",
		async (prose, span) => {
			const { result } = await packMdx(dir, "dollars", `# Prices\n\nIt ${prose}.\n`);
			expect(result.code).not.toBe(0);
			expect(result.stderr).toContain(`dollars.mdx:3:`);
			expect(result.stderr).toContain(`${span} reads as math between two dollar signs`);
		},
	);

	test("a paragraph of one $$...$$ on a single line is a display equation wherever it stands, while $$ inside a sentence stays inline", async () => {
		const math = await packMdx(dir, "one-line", LONE_DISPLAY);
		expect(math.result.stderr).toBe("");
		const html = readFileSync(math.output, "utf8");
		const main = html.slice(html.indexOf("<main"));
		expect(main.match(/<div class="math"><math display="block"/g)).toHaveLength(4);
		expect(main).toMatch(/<li>\s*<div class="math"><math display="block"/);
		expect(main).not.toMatch(/<p><math/);
		expect(main).toMatch(/In a sentence <math>/);
	});

	test("a TeX error fails the pack at the formula's line", async () => {
		const { result } = await packMdx(
			dir,
			"broken",
			"# Broken\n\nFine text.\n\nThe ratio $\\frac{a$ is wrong.\n",
		);
		expect(result.code).not.toBe(0);
		expect(result.stderr).toMatch(/broken\.mdx:5:\d+: .*\\frac\{a/);
	});

	test("inline math stays whole, display math scrolls inside the column, and both take the text colour", async () => {
		const script = pageContract({
			// Squeezed into a column narrower than the chain, a formula that could break would grow a second line.
			"inline math stays one line in a narrow column": `(() => { const [long, short] = [...document.querySelectorAll("p math")].slice(2); long.parentElement.style.width = "6rem"; const one = long.getBoundingClientRect().height <= short.getBoundingClientRect().height + 1; long.parentElement.style.width = ""; return one; })()`,
			"a wide equation scrolls in its own box on phones": `[...document.querySelectorAll(".math")].some((box) => box.scrollWidth > box.clientWidth) === (innerWidth < 640)`,
			"the page itself never scrolls sideways": `document.documentElement.scrollWidth <= document.documentElement.clientWidth`,
			"math is in the text colour": `getComputedStyle(document.querySelector("math")).color === getComputedStyle(document.querySelector("p")).color`,
		});
		const { result, output } = await packMdx(
			dir,
			"run",
			`${PAGE}\n<script src="math.js"></script>\n`,
			{
				"math.js": script,
			},
		);
		expect(result.code).toBe(0);
		expect(await runPacked(output)).toEqual([]);
	}, 30_000);

	test("check reports no overflow and no sideways scroll for a long equation at 390 px", async () => {
		const { output } = await packMdx(dir, "checked", PAGE);
		const checked = await runCli(["check", output, "--out", dir.path("checked")]);
		expect(checked.stdout).not.toMatch(/overflow|scrolls sideways/);
		expect(checked.code).toBe(0);
	}, 60_000);
});

test.each([
	["appears after a click", "# Later\n\n<Reveal />\n", "$V_{out}$", true],
	[
		"is in a filled record",
		'# Later\n\n[One](#item/one)\n\n<View name="item" records={[{ id: "one" }]} render={Item} back="Records" />\n',
		"$V_{out}$",
		true,
	],
	[
		"is written as an element in client code",
		'import { Hand } from "./hand.tsx";\n\n# Later\n\n<Hand />\n',
		"An output in *volts*",
		true,
	],
	// Reveal's subjects name math as text, which is no formula.
	["is missing from the client code too", "# Later\n\n<Reveal />\n", "An output in *volts*", false],
])(
	"the math stylesheet comes with a page whose only formula %s (#177)",
	async (_, body, formula, styled) => {
		const { result, output } = await packMdx(
			dir,
			"later",
			`import { View } from "kit";\nimport { Item, Reveal } from "./later.tsx";\n\n${body}`,
			{
				"formula.mdx": `The output is ${formula}.\n`,
				"hand.tsx": `"use client";
import { h } from "preact";
import { useState } from "preact/hooks";
export function Hand() {
const [open, setOpen] = useState(false);
return <button type="button" onClick={() => setOpen(true)}>{open ? h("math", null, h("mi", null, "x")) : "Show"}</button>;
}
`,
				"later.tsx": `"use client";
import { useState } from "preact/hooks";
import Formula from "./formula.mdx";
const SUBJECTS = { math: "math", physics: "physics" };
export function Reveal() {
const [open, setOpen] = useState(false);
const [subject] = useState("math");
return <div class="math" title={Object.keys(SUBJECTS).includes("math") ? SUBJECTS.math : subject}><button type="button" onClick={() => setOpen(true)}>Show</button>{open ? <Formula /> : null}</div>;
}
export const Item = ({ record }: { record: { id: string } }) => <><h1>{record.id}</h1><Formula /></>;
`,
			},
		);
		expect(result.stderr).toBe("");
		const html = readFileSync(output, "utf8");
		expect(html).not.toMatch(/<math[\s>]/);
		expect(html.includes("font-family: 'Temml'")).toBe(styled);
	},
);
