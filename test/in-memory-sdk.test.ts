import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
	type CheckHtmlOptions,
	check,
	checkHtml,
	PackError,
	packSource,
	readSource,
} from "../packages/core/src/index.ts";
import { scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const FIGURES = `import { Plot } from "kit";

# Queue at noon

Orders wait $t = n / r$ minutes.

<Plot label="Orders" option={{ series: [{ name: "Orders", data: [[9, 4], [10, 9], [11, 16]] }] }} />

\`\`\`mermaid
flowchart LR
  a[Order] --> b[Barista]
\`\`\`
`;

const PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
	"base64",
);
const FILES = {
	"./model.ts": "export const rate: number = 42;\n",
	"./widget.tsx": `"use client";
import { useState } from "preact/hooks";
import { rate } from "./model.ts";
export function Widget() {
	const [n, setN] = useState(rate);
	return <button type="button" id="add" onClick={() => setN(n + 1)}>{n} orders</button>;
}
`,
	"./custom.css": ".mine { background: url(img/dot.png); }\n",
	"img/dot.png": new Uint8Array(PNG),
	"parts/more.mdx": "## More\n\nA part of the page.\n",
	"plain.svg": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><circle r="4"/></svg>`,
};
const WITH_FILES = `import { rate } from "./model.ts";
import { Widget } from "./widget.tsx";
import More from "./parts/more.mdx";
import "./custom.css";

# Files

<p class="mine">The rate is {rate} an hour.</p>

<Widget />

<img src="plain.svg" alt="A dot" />

\`\`\`schematic
R1 in out 1k @0,0
IN port in a@R1.a -1,0
R2 out gnd 2k a@R1.b 2,1 v
\`\`\`

<More />
`;

describe("packSource", () => {
	test("packs figures, a diagram and math from text alone, the same each time", async () => {
		const [first, second] = await Promise.all([packSource(FIGURES), packSource(FIGURES)]);
		expect(first.warnings).toEqual([]);
		expect(first.html).toBe(second.html);
		expect(first.html).toContain("<title>Queue at noon</title>");
		expect(first.html).toContain("<math");
		expect(first.html).toContain("pele-node");
		expect(first.html).toContain('class="plot');
		expect(first.html).not.toContain("explainer-source-");
		expect(first.html).not.toContain('id="explainer-source"');
	});

	test("reads modules, client components, stylesheets, images and parts from files", async () => {
		const { html, warnings } = await packSource(WITH_FILES, { files: FILES });
		expect(warnings).toEqual([]);
		expect(html).toContain("The rate is 42 an hour.");
		expect(html).toContain("<!--island:0-->");
		expect(html).toContain(`url("data:image/png;base64,${PNG.toString("base64")}")`);
		expect(html).toContain("data:image/svg+xml");
		expect(html).toContain("A part of the page.");
		const { ok, problems } = await checkHtml(html, { quick: true, steps: ["click:#add"] });
		expect(problems).toEqual([]);
		expect(ok).toBe(true);
	}, 60_000);

	test("embed packs the page for a host's iframe", async () => {
		const { html } = await packSource(FIGURES, { embed: true, chrome: "bare" });
		expect(html).toContain('<html lang="en" data-embed data-embed-chrome="bare">');
		expect(html).toContain("fig:ready");
		expect(html).toContain("/* embed.css: ");
	});

	test("refuses a path that is not in the page's folder, or names one file twice", async () => {
		for (const path of ["../escape.ts", "/etc/passwd", "a/../../b.ts", "C:\\x.ts", "", ".env"]) {
			const packing = packSource("# Page\n", { files: { [path]: "x" } });
			await expect(packing).rejects.toBeInstanceOf(PackError);
		}
		for (const options of [
			{ entry: "../page.mdx" },
			{ entry: "page.html" },
			{ entry: "page.MDX" },
			{ files: { "./page.mdx": "# Other\n" } },
			{ files: { "a.ts": "", "./a.ts": "" } },
			{ files: { "a.ts": "", "A.ts": "" } },
		]) {
			await expect(packSource("# Page\n", options)).rejects.toBeInstanceOf(PackError);
		}
	});

	test("an error names the caller's files, not where they were packed", async () => {
		const error = await packSource(`import { a } from "./gone.ts";\n\n# Page {a}\n`).catch(
			(e) => e,
		);
		expect(error).toBeInstanceOf(PackError);
		expect(error.message).toStartWith("page.mdx: ");
		expect(error.message).toContain("./gone.ts");
		expect(error.message).not.toContain("explainer-source-");
	});

	test("source: true gives every file back", async () => {
		const { html, warnings } = await packSource(WITH_FILES, {
			files: FILES,
			source: true,
			entry: "queue.mdx",
		});
		expect(warnings).toEqual([]);
		const { entry, files } = await readSource(html);
		expect(entry).toBe("queue.mdx");
		expect(files.get("queue.mdx")?.toString()).toBe(WITH_FILES);
		expect([...files.keys()].sort()).toEqual([
			"custom.css",
			"img/dot.png",
			"model.ts",
			"parts/more.mdx",
			"plain.svg",
			"queue.mdx",
			"widget.tsx",
		]);
		expect(files.get("img/dot.png")).toEqual(PNG);
	});

	test("source: true warns when the source cannot be embedded", async () => {
		const { html, warnings } = await packSource(
			`import { a } from "./data.ts";\nimport "./why.css";\n\n# Page {a}\n`,
			{
				files: {
					"data.ts": `import type { T } from "/abs/t.ts";\nexport const a: T = 1;\n`,
					"why.css": "",
				},
				source: true,
			},
		);
		expect(html).not.toContain('id="explainer-source"');
		expect(warnings.join()).toContain("the page's source is not embedded");
	});
});

/** Runs `code`, which has the SDK as `sdk`, in a process whose temporary directory is its own; returns that directory. */
function inProcess(name: string, code: string) {
	const tmp = dir.path(name);
	mkdirSync(tmp);
	const sdk = JSON.stringify(join(import.meta.dir, "../packages/core/src/index.ts"));
	const file = dir.write(`${name}.ts`, `import * as sdk from ${sdk};\n${code}`);
	const proc = Bun.spawn([process.execPath, file], {
		env: { ...process.env, TMPDIR: tmp },
		stdout: "pipe",
		stderr: "inherit",
	});
	return { tmp, proc };
}

test("a page that packs, one that fails and a check leave no file behind", async () => {
	const { tmp, proc } = inProcess(
		"left",
		`const { html } = await sdk.packSource("# Page\\n");
await sdk.packSource("# Page {gone}\\n").catch(() => console.log("failed"));
console.log((await sdk.checkHtml(html, { quick: true })).ok);`,
	);
	expect(await new Response(proc.stdout).text()).toBe("failed\ntrue\n");
	expect(await proc.exited).toBe(0);
	expect(readdirSync(tmp)).toEqual([]);
}, 60_000);

test("a signal while a page packs leaves no file behind", async () => {
	const { tmp, proc } = inProcess(
		"signal",
		`await sdk.packSource('import { a } from "./slow.ts";\\n\\n# Page {a}\\n', {
	files: { "slow.ts": 'console.log("rendering"); await Bun.sleep(60_000); export const a = 1;' },
});`,
	);
	const reader = proc.stdout.getReader();
	expect(new TextDecoder().decode((await reader.read()).value)).toBe("rendering\n");
	expect(readdirSync(tmp).length).toBe(2);
	proc.kill("SIGTERM");
	expect(await proc.exited).toBe(143);
	expect(readdirSync(tmp)).toEqual([]);
}, 30_000);

const page = (body: string) =>
	`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Page</title></head><body>${body}</body></html>`;
const quick = (html: string, options: CheckHtmlOptions = {}) =>
	checkHtml(html, { quick: true, ...options });

test("a signal while a page packs and another is checked still stops Chrome in order", async () => {
	const { tmp, proc } = inProcess(
		"both",
		`const checking = sdk.checkHtml("<!doctype html><title>x</title>", { quick: true });
await Bun.sleep(300);
setTimeout(() => process.kill(process.pid, "SIGTERM"), 10);
await Promise.all([checking, sdk.packSource("# Page\\n")]);`,
	);
	expect(await proc.exited).toBe(143);
	expect(readdirSync(tmp)).toEqual([]);
}, 30_000);

test("a finished pack leaves signals to the host program", async () => {
	const { proc } = inProcess(
		"host",
		`process.on("SIGTERM", () => setTimeout(() => { console.log("closed"); process.exit(0); }, 100));
await sdk.packSource("# Page\\n");
process.kill(process.pid, "SIGTERM");
await Bun.sleep(10_000);`,
	);
	expect(await new Response(proc.stdout).text()).toBe("closed\n");
	expect(await proc.exited).toBe(0);
}, 30_000);

describe("checkHtml", () => {
	test("reports a page's icon and a frame at the server's own blank document", async () => {
		const { problems } = await quick(
			page(
				`<link rel="icon" href="icon.png"><link rel="icon" href="/favicon.ico"><iframe src="/blank"></iframe>`,
			),
		);
		for (const path of ["icon.png", "favicon.ico", "blank"]) {
			const about = problems.filter(
				(p) => p.startsWith("network request: ") && p.endsWith(`/${path}`),
			);
			expect(about.length).toBe(2);
		}
	}, 60_000);

	test("takes an unload listener, as a file does", async () => {
		const html = page(`<p>Page</p><script>addEventListener("unload", () => {});</script>`);
		expect((await quick(html)).problems).toEqual([]);
	}, 60_000);
});

describe("checkHtml on whole pages", () => {
	test("a clean page passes in both themes, its views and controls included", async () => {
		const { html } = await packSource(`${FIGURES.replace("{ Plot }", "{ Plot, View }")}
[The detail](#detail)

<View name="detail">

# Detail

</View>
`);
		const result = await checkHtml(html);
		expect(result.problems).toEqual([]);
		expect(result.warnings).toEqual([]);
		expect(result.ok).toBe(true);
		expect(result.views.captured).toEqual(["#detail"]);
		expect(result.shots.length).toBe(8);
	}, 90_000);

	test("a script error and a page wider than the window are problems", async () => {
		const result = await quick(
			page(`<div id="wide" style="width: 3000px">x</div><script>throw new Error("boom")</script>`),
		);
		expect(result.ok).toBe(false);
		expect(result.problems.join("\n")).toContain("page error: Error: boom");
		expect(result.problems.join("\n")).toContain("horizontal page overflow at 1440px");
	}, 60_000);

	test("everything a page requests but itself is a problem, a link to a file a warning", async () => {
		const result = await quick(
			page(
				`<img src="https://fig.invalid/a.png" alt=""><img src="/missing.png" alt=""><img src="/favicon.ico" alt=""><script src="page.html"></script><a href="other.html">Other</a> <a href="page.html?a=1#b">Self</a>`,
			),
		);
		expect(result.ok).toBe(false);
		const requests = result.problems.filter((problem) => problem.startsWith("network request: "));
		expect([...new Set(requests)].map((problem) => problem.replace(/:\d+\//, "/")).sort()).toEqual([
			"network request: http://127.0.0.1/favicon.ico",
			"network request: http://127.0.0.1/missing.png",
			"network request: http://127.0.0.1/page.html",
			"network request: https://fig.invalid/a.png",
		]);
		expect(new Set(result.warnings)).toEqual(
			new Set([
				'a: relative link target not found beside the page: href="other.html"; distribute it beside the exported HTML or update the link',
			]),
		);
	}, 60_000);

	test("each load starts with empty storage, and a reload keeps it", async () => {
		const html = page(
			`<p>Page</p><script>if (localStorage.seen) console.error("seen"); localStorage.seen = 1;</script>`,
		);
		expect((await quick(html)).problems).toEqual([]);
		expect((await quick(html, { steps: ["reload"] })).problems).toEqual([
			"console.error: seen",
			"console.error: seen",
		]);
	}, 60_000);

	test("a wall of prose passes with the warnings check gives its file", async () => {
		const words = Array.from({ length: 400 }, (_, i) => `word${i}`).join(" ");
		const { html } = await packSource(`# Wall\n\n## Prose\n\n${words}\n`);
		const { ok, problems, warnings, ...result } = await quick(html);
		expect(ok).toBe(true);
		expect(problems).toEqual([]);
		expect(warnings.join("\n")).toContain("and no figure, table, diagram or code");
		const file = await check(dir.write("wall.html", html), undefined, {
			steps: [],
			views: [],
			tag: "",
			quick: true,
			shots: false,
			timeoutSeconds: 60,
			viewports: [],
			sweepBudgetMs: undefined,
		});
		expect(result).toEqual(file);
	}, 60_000);

	test("runs steps, and writes PNGs only to outDir", async () => {
		const html = page(`<button id="go" onclick="this.textContent = 'Gone'">Go</button>`);
		const out = dir.path("shots");
		const result = await quick(html, { steps: ["click:#go", "shot:#go"], outDir: out });
		expect(result.ok).toBe(true);
		expect(result.stepNotes.join("\n")).toContain("click:#go");
		expect(readdirSync(out).sort()).toEqual(["shot1-go-desktop.png", "shot1-go-narrow.png"]);
		expect((await quick(html, { steps: ["click:#gone"] })).ok).toBe(false);
		await expect(checkHtml(html, { shots: true })).rejects.toThrow("outDir");
		const film = ["film:#go", "click:#go"];
		await expect(checkHtml(html, { steps: film })).rejects.toThrow("outDir");
		await expect(checkHtml(html, { steps: ["film:#go"] })).rejects.toThrow("following action");
	}, 60_000);

	test("stops at its time limit", async () => {
		await expect(checkHtml(page("Page"), { timeoutSeconds: 0.01 })).rejects.toThrow(
			"check passed its 0.01 s limit",
		);
	}, 30_000);
});
