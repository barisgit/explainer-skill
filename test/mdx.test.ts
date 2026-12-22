import { afterAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { act, inPage, kitScriptsIn, packedMdx, packMdx, runCli, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

/** A page as an agent writes one: frontmatter, prose, a data import, a Mermaid fence and a client component that drives a Chart. */
const PAGE = `---
lang: de
labels:
  expandAll: Alle öffnen
---
import data from "./data.json";
import { Counter } from "./counter.tsx";
import "./page.css";

# Waits grow *fast*

The lede says what the page shows.

Simulated sample data

## The counter

Each click adds a bar.

<Counter start={data.start} />

## The mechanism

\`\`\`mermaid
flowchart TD
  clump[Clump] --> backlog[Backlog]
\`\`\`
`;

const COUNTER = `"use client";
import { useState } from "preact/hooks";
import { Chart } from "kit";

export function Counter({ start }: { start: number }) {
	const [n, setN] = useState(start);
	const bars = Array.from({ length: n }, (_, i) => i + 1);
	return (
		<figure class="fig">
			<button type="button" id="more" onClick={() => setN(n + 1)}>More</button>
			<output id="count">{n}</output>
			<Chart label="Bars" option={{ xAxis: { type: "category", data: bars.map(String) }, yAxis: {}, series: [{ type: "bar", data: bars }] }} />
		</figure>
	);
}
`;

/** Packs `source` as an .mdx page next to the counter and its data; returns the CLI result and the output path. */
function pack(name: string, source: string) {
	return packMdx(dir, name, source, {
		"data.json": '{ "start": 3 }',
		"page.css": ".marker-page-css { color: var(--accent); }",
		"counter.tsx": COUNTER,
	});
}

describe("an .mdx page packs to one prerendered file", () => {
	test("the static HTML holds the prose, the layout, the diagram and the island's first render", async () => {
		const { result, output } = await pack("page", PAGE);
		expect(result.stderr).toBe("");
		expect(result.code).toBe(0);
		const html = readFileSync(output, "utf8");
		expect(html).toContain('<html lang="de">');
		expect(html).toContain("<title>Waits grow fast</title>");
		expect(html).toMatch(
			/<div data-overview(="")?><header class="masthead"><h1>Waits grow <em>fast<\/em><\/h1><\/header><p>The lede says what the page shows.<\/p><p>Simulated sample data<\/p><section><h2>The counter<\/h2>/,
		);
		expect(html).toMatch(
			/<!--island:0--><figure class="fig">.*<output id="count">3<\/output><div class="chart" role="img" aria-label="Bars"><div class="chart-drawn" aria-hidden="true"><svg viewBox="0 0 1054 416">.*<\/svg><\/div><\/div><\/figure><!--\/island-->/,
		);
		expect(html).toContain('<div class="mermaid"><svg');
		expect(html).toContain(".marker-page-css");
		expect(html).toContain('var kitLabels = {"expandAll":"Alle öffnen"}');
		expect(html).not.toContain("<link");
		expect(html).not.toMatch(/<script src=[^>]*><\/script>/);
	});

	test("check finds no problems in light and dark, before and after a click on the island", async () => {
		const { output } = await pack("checked", PAGE);
		const checked = await runCli([
			"check",
			output,
			"--out",
			dir.path("shots"),
			"--do",
			"click:#more",
		]);
		expect(checked.stdout).toContain("0 problems");
		expect(checked.code).toBe(0);
	}, 60_000);

	test("a click on the island re-renders it and re-applies the chart's option", async () => {
		const { output } = await pack("clicked", PAGE);
		const read = `({ count: document.getElementById("count").textContent,
			bars: echarts.getInstanceByDom(document.querySelector(".chart"))?.getOption().series[0].data.length })`;
		const state = await inPage(output, async (cdp) => ({
			before: await cdp.evaluate(read),
			after: await act(cdp, `document.getElementById("more").click()`, read),
		}));
		expect(state).toEqual({ before: { count: "3", bars: 3 }, after: { count: "4", bars: 4 } });
	}, 30_000);

	test("a bare data-* attribute is empty, as in HTML, in the prerendered page and in DOM Preact makes later", async () => {
		dir.write(
			"marked.tsx",
			`"use client";
import { useState } from "preact/hooks";

export function Marked() {
	const [late, setLate] = useState(false);
	return (
		<div data-early>
			<button type="button" id="late" onClick={() => setLate(true)}>Late</button>
			{late && <p data-late>Shown</p>}
		</div>
	);
}
`,
		);
		const { output } = await pack(
			"bare-data",
			`import { Marked } from "./marked.tsx";

# T

<fieldset data-reply><legend>Pick</legend><input type="radio" name="p" id="p" /></fieldset>

{["q"].map((q) => <fieldset data-reply id={q}><legend>Map</legend><input type="radio" name={q} id={\`\${q}-a\`} /></fieldset>)}

<Marked />
`,
		);
		const html = readFileSync(output, "utf8");
		expect(html).toMatch(/<fieldset data-reply(="")?><legend>Pick/);
		expect(html).toMatch(/<fieldset data-reply(="")? id="q"><legend>Map/);
		expect(html).toMatch(/<div data-early(="")?><button/);
		// The click makes new DOM after hydration, which Preact renders later.
		const values = await inPage(output, (cdp) =>
			act(
				cdp,
				`document.getElementById("late").click()`,
				`["#q", "[data-early]", "[data-late]"].map((s) => document.querySelector(s)?.getAttribute(s === "#q" ? "data-reply" : s.slice(1, -1)))`,
			),
		);
		expect(values).toEqual(["", "", ""]);
	}, 30_000);
});

describe("a page is named as its # reads", () => {
	test.each([
		["{PEAK} at `noon`, {PEAK.length > 9 ? null : <em>once</em>}", "42 kW at noon, once"],
		["A &amp; <br /> B[^1]", "A &amp; B"],
		[
			"$V_{out}=\\frac{V_1+V_2}{2}$ and $f=\\frac{1}{2\\pi RC}$",
			"V_out=(V_1+V_2)/2 and f=1/(2πRC)",
		],
		["$mc^2$, $e^{-t}$, $\\sqrt{x+1}$, $5\\,\\text{V}$", "mc^2, e^(−t), √(x+1), 5 V"],
		// What a line would misstate stays TeX: no layout for it, or two terms that would run together.
		[
			"$\\binom{n}{k}$, $\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$, *$\\overline{AB} < 1$*",
			"\\binom{n}{k}, \\begin{pmatrix}1&amp;2\\\\3&amp;4\\end{pmatrix}, \\overline{AB} &lt; 1",
		],
		[
			"$\\frac{1}{2}mv^2$, $V_{in}I_{in}$, $\\sqrt{2}x$, $1\\frac{1}{2}$, $\\frac{a}{b}/c$, $2\\sqrt{2}$",
			"\\frac{1}{2}mv^2, V_{in}I_{in}, \\sqrt{2}x, 1\\frac{1}{2}, \\frac{a}{b}/c, 2√2",
		],
		["<math><mfrac> <mi>a</mi> <mi>b</mi> </mfrac></math> by hand", "a/b by hand"],
	])("the title is the text the # renders, on one line: %s (#301)", async (heading, title) => {
		const { result, output } = await pack(
			"title",
			`export const PEAK = "42 kW";\n\n# ${heading}\n\nText.\n\n[^1]: A source.\n`,
		);
		expect(result.stderr).toBe("");
		expect(readFileSync(output, "utf8")).toContain(`<title>${title}</title>`);
	});

	test("the reply names the page as its title does, without a heading's footnote number", async () => {
		const { output } = await pack(
			"reply-title",
			"# Load<br />curve[^1]\n\nText.\n\n[^1]: A source.\n",
		);
		const name = await inPage(output, (cdp) =>
			cdp.evaluate("[document.title, ReplyNotes.markdown().split('\\n')[0]]"),
		);
		expect(name).toEqual(["Load curve", 'Reply on "Load curve" (reply-title.out.html)']);
	}, 30_000);
});

test("what an Explore shows in another frame brings the kit files it needs", async () => {
	const page = (later: string) =>
		`import { Explore } from "kit";\nimport Later from "./later.mdx";\n\n# Later\n\n<Explore controls={[{ id: "on", label: "Show it", toggle: true }]} frame={(on) => ({ readout: on ? ${later} : "nothing" })} />\n`;
	const later = {
		"later.mdx":
			'The ratio is $\\frac{a}{b}$.\n\n```js\nrun();\n```\n\n<details><summary>More</summary><b data-ref="run">Run</b></details>\n',
	};
	const packed = async (name: string, shown: string) => {
		const output = await packedMdx(dir, name, page(shown), later);
		const css = readFileSync(output, "utf8");
		return [
			...kitScriptsIn(output).filter((script) => /code|views|link/.test(script)),
			...["font-family: 'Temml'", ".code-line {"].filter((rule) => css.includes(rule)),
		];
	};
	expect(await packed("frame", "<Later />")).toEqual([
		"views",
		"code",
		"link",
		"font-family: 'Temml'",
		".code-line {",
	]);
	expect(await packed("plain-frame", '"it"')).toEqual([]);
});

describe("pack fails on page source that would not work in the browser", () => {
	const failure = async (name: string, source: string) => {
		const { result } = await pack(name, source);
		expect(result.code).toBe(1);
		return result.stderr;
	};

	test("a function in a client component's props from the page names the prop path", async () => {
		const stderr = await failure(
			"function-prop",
			'import { Chart } from "kit";\n\n<Chart label="x" option={{ series: [{ label: { formatter: (p) => p } }] }} />\n',
		);
		expect(stderr).toContain(
			'<Chart option.series[0].label.formatter> is a function, but props from the page to a client component must be JSON or functions a "use client" module exports: export it from one, or render <Chart> in your own client component',
		);
	});

	test("Infinity in a client component's props says what to pass instead", async () => {
		const stderr = await failure(
			"infinity-prop",
			'import { Chart } from "kit";\n\n<Chart label="x" option={{ yAxis: { max: Infinity } }} />\n',
		);
		expect(stderr).toContain(
			'<Chart option.yAxis.max> is Infinity, but props from the page to a client component must be JSON or functions a "use client" module exports: JSON has no Infinity: pass a large finite stand-in',
		);
	});

	test("a handler outside every client component says to add use client", async () => {
		const stderr = await failure("handler", "# T\n\n<button onClick={() => 1}>Go</button>\n");
		expect(stderr).toContain(
			'<button onClick> in the page is static HTML, so the handler would never run: move it into a component of your own in a .tsx module whose first line is "use client"',
		);
	});

	test("a handler prop on a static component fails, and other function props do not", async () => {
		const table =
			'import { Table } from "kit";\n\n<Table rows={[{ name: "a" }]} cols={[{ head: "Name", value: (r) => r.name.toUpperCase() }]} state={() => "fit"} />\n';
		expect((await pack("static-function", table)).result.code).toBe(0);
		const stderr = await failure(
			"component-handler",
			'import { Stepper } from "kit";\n\n<Stepper captions={["a", "b"]} onStep={() => 1}><svg /></Stepper>\n',
		);
		expect(stderr).toContain(
			'<Stepper onStep> in the page is static HTML, so the handler would never run: move it into a component of your own in a .tsx module whose first line is "use client"',
		);
	});

	test("a ref that is a name, not a Preact ref, says to write data-ref; refs in a client component pack", async () => {
		dir.write(
			"refs.tsx",
			`"use client";
import { useRef } from "preact/hooks";

export function Box({ ref: _unused }: { ref?: string }) {
	return <b>box</b>;
}

export function Refs() {
	const held = useRef<HTMLElement>(null);
	return <p ref={held}><span ref={(el) => el?.focus()}>Refs</span></p>;
}
`,
		);
		expect(
			(await pack("refs", 'import { Refs } from "./refs.tsx";\n\n<Refs />\n')).result.code,
		).toBe(0);
		expect(await failure("ref-element", '# T\n\n<span ref="flow">Flow</span>\n')).toContain(
			'<span ref="flow"> in the page: ref is Preact\'s handle to the element (a function or useRef()) and never reaches the page; to link the part with others, write data-ref="flow"',
		);
		expect(
			await failure("ref-component", 'import { Box } from "./refs.tsx";\n\n<Box ref="flow" />\n'),
		).toContain("or give Box's prop another name");
	});

	test("an id on two elements names the id and where each is", async () => {
		const stderr = await failure(
			"repeated-id",
			'# Plan\n\n## Work list\n\n<details id="opt-O2"><summary>O2</summary>Tasks</details>\n\n## Options\n\n<label><input type="checkbox" id="opt-O2" /> O2</label>\n',
		);
		expect(stderr).toContain(
			'the id "opt-O2" is on 2 elements: <details> under "Work list", <input type="checkbox"> under "Options". A script, a label\'s for, a #link and a check --do step find only the first: give each its own id',
		);
	});

	test("a label key no kit script reads names the key, which would otherwise stay English", async () => {
		const stderr = await failure(
			"label-key",
			"---\nlabels:\n  expandAl: Alle öffnen\n---\n\n# T\n",
		);
		expect(stderr).toContain(
			'label-key.mdx frontmatter: the kit has no label "expandAl"; kit labels prints every key with its English text',
		);
	});

	test("an MDX syntax error names file, line and column", async () => {
		const stderr = await failure("syntax", "# T\n\nan {open expression\n");
		expect(stderr).toMatch(/syntax\.mdx:3:\d+: /);
	});
});
