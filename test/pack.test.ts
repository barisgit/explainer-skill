import { afterAll, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { packedMdx, packHtml, runCli, SKILL_DIR, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const page = (markup: string) =>
	`<!doctype html><html><head></head><body>${markup}<p>hi</p></body></html>`;

describe("pack takes an .mdx page only", () => {
	test("any other input is a usage error (exit 2) of one line that says to write page.mdx", async () => {
		const input = dir.write("page.html", page(""));

		const result = await runCli(["pack", input, "-o", dir.path("refused.out.html")]);

		expect(result.code).toBe(2);
		expect(result.stderr.trim().split("\n")).toHaveLength(1);
		expect(result.stderr).toContain("write the page as page.mdx");
		expect(result.stderr).toContain("kit lists what it can use");
		expect(await Bun.file(dir.path("refused.out.html")).exists()).toBe(false);
	});

	test("a url() inside a quoted data URI is part of that URI, not a file to inline", async () => {
		// Temml's stylesheet draws \cancelto with an SVG mask whose marker is url(%23a): text of the data URI, not a reference.
		const mask = `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><line marker-end='url(%23a)'/></svg>")`;
		dir.write("mask.css", `.marker-mask { mask-image: ${mask}; }`);
		const input = dir.write("mask.mdx", 'import "./mask.css";\n\n# Mask\n');
		const output = dir.path("mask.out.html");

		const result = await runCli(["pack", input, "-o", output]);

		expect(result.stderr).toBe("");
		expect(readFileSync(output, "utf8")).toContain(`.marker-mask { mask-image: ${mask}; }`);
	});

	test("a missing page is a usage error (exit 2), not a stack trace", async () => {
		const result = await runCli(["pack", dir.path("absent.mdx"), "-o", dir.path("out.html")]);

		expect(result.code).toBe(2);
		expect(result.stderr).toStartWith("error: pack needs an existing page");
	});
});

test("an .mdx page's stylesheet ships with its url() asset, and the kit's theme and scripts ship inlined", async () => {
	dir.write("local.css", ".marker-css { background: url(dot.gif); }");
	dir.write("dot.gif", "GIF89a");
	const input = dir.write(
		"inline.mdx",
		'import "./local.css";\n\n# Inline\n\nThe <span data-ref="cache">cache</span> and the <span data-ref="cache">same cache</span>.\n',
	);
	const output = dir.path("inline.out.html");

	const result = await runCli(["pack", input, "-o", output]);

	expect(result.code).toBe(0);
	const html = readFileSync(output, "utf8");
	expect(html).toContain(".marker-css");
	expect(html).toContain("data:image/gif;base64,");
	const kitSource = readFileSync(join(SKILL_DIR, "kit", "link.ts"), "utf8");
	expect(html).toContain(kitSource.slice(0, 60));
	expect(html).not.toMatch(/(href|src)="(local\.css|kit:[^"]*)"/);
});

// Bun loads files in an order that follows their paths, so these folder names each gave another cascade.
test.each(["a", "page", "talk", "m1"])(
	"stylesheets cascade in the order the imports are written, in a folder named %s",
	async (folder) => {
		const sheet = (name: string) => ({ [`${folder}/${name}.css`]: `.sheet-${name} { top: 0; }\n` });
		const output = await packedMdx(
			dir,
			`${folder}/order`,
			`import "../order-shared.css";
import { Panel } from "./panel.tsx";
import { Meter } from "./meter.tsx";
import "./page.css";

# Order

<Panel />

<Meter />
`,
			{
				"order-shared.css": ".sheet-shared { top: 0; }\n",
				[`${folder}/panel.tsx`]:
					'import { name } from "./parts/name.ts";\nimport "./panel.css";\nexport const Panel = () => <p>{name}</p>;\n',
				[`${folder}/parts/name.ts`]: 'import "../name.css";\nexport const name = "Panel";\n',
				[`${folder}/meter.tsx`]:
					'"use client";\nimport { unit } from "gauge";\nimport "./meter.css";\nimport "../order-shared.css";\nexport const Meter = () => <p>{unit}</p>;\n',
				// A package whose browser build alone has styles: only the client bundle reads them.
				[`${folder}/node_modules/gauge/package.json`]:
					'{ "name": "gauge", "exports": { "browser": "./browser.js", "default": "./index.js" } }',
				[`${folder}/node_modules/gauge/index.js`]: 'export const unit = "m";\n',
				[`${folder}/node_modules/gauge/browser.js`]:
					'import "../../zoom.css";\nimport "../../axis.css";\nexport const unit = "m";\n',
				...sheet("name"),
				...sheet("panel"),
				...sheet("meter"),
				...sheet("page"),
				...sheet("zoom"),
				...sheet("axis"),
			},
		);

		const order = [...readFileSync(output, "utf8").matchAll(/<style>\.sheet-(\w+)/g)].map(
			(m) => m[1],
		);
		expect(order).toEqual(["shared", "name", "panel", "meter", "page", "zoom", "axis"]);
	},
);

test("a kit script ships as a classic script with its documentation comment", async () => {
	const names = ["charts", "link", "plot", "reply", "steps", "views"];
	const input = dir.write(
		"kit-scripts.html",
		page(names.map((n) => `<script src="kit:${n}.js"></script>`).join("")),
	);
	const output = dir.path("kit-scripts.out.html");

	expect((await packHtml(input, output)).error).toBe("");

	const scripts = [...readFileSync(output, "utf8").matchAll(/<script>([\s\S]*?)<\/script>/g)];
	expect(scripts).toHaveLength(names.length);
	for (const [, body = ""] of scripts) {
		expect(body.trimStart()).toStartWith("/* ");
		// Parsing as a function body rejects import/export, which a module-shaped output would contain.
		expect(() => new Function(body)).not.toThrow();
	}
});

test("kit:theme.css ships whole: its parts in name order, then theme.css, with the fonts inlined", async () => {
	const partsDir = join(SKILL_DIR, "kit", "parts", "theme");
	const sources = [
		...readdirSync(partsDir)
			.sort()
			.map((part) => join(partsDir, part)),
		join(SKILL_DIR, "kit", "theme.css"),
	];
	const input = dir.write("theme.html", page('<link rel="stylesheet" href="kit:theme.css">'));
	const output = dir.path("theme.out.html");

	expect((await packHtml(input, output)).error).toBe("");

	const html = readFileSync(output, "utf8");
	// Each source opens with its own comment line, which marks where it starts in the packed stylesheet.
	const starts = sources.map((file) =>
		html.indexOf(readFileSync(file, "utf8").split("\n")[0] ?? ""),
	);
	expect(starts).not.toContain(-1);
	expect(starts).toEqual(starts.toSorted((a, b) => a - b));
	// The parts' font urls resolve against kit/, where theme.css lies.
	expect(html).toContain("data:font/woff2;base64,");
});

test("pack inlines a local url() in a style attribute", async () => {
	dir.write("attr.gif", "GIF89a");
	const input = dir.write("attr.html", page('<div style="background:url(attr.gif)"></div>'));
	const output = dir.path("attr.out.html");

	expect((await packHtml(input, output)).error).toBe("");

	const html = readFileSync(output, "utf8");
	expect(html).toContain("data:image/gif;base64,");
	expect(html).not.toContain("attr.gif");
});

test.each([
	{
		name: "a local url() written with CSS escapes",
		markup: '<div style="background:\\75 rl(local.png)"></div>',
		message:
			"url(local.png) in a style attribute is not inlined: write url() without CSS escapes so pack can inline it",
	},
	{
		name: "an HTML entity pack does not decode in an SVG paint",
		markup: '<svg><rect fill="url&lpar;#p&rpar;"/></svg>',
		message:
			"<rect fill> uses the HTML entity &lpar;, which pack does not read: write the character itself",
	},
	{
		name: "a stylesheet the CSS parser cannot read",
		markup: "<style>}}} b { color: red; }</style>",
		message: "pack cannot read the CSS in <style>",
	},
])("$name fails the pack, since it may load something", async ({ markup, message }) => {
	const input = dir.write("hidden-load.html", page(markup));

	const packed = await packHtml(input, dir.path("hidden-load.out.html"));

	expect(packed.error).toContain(message);
});

describe("pack rejects network dependencies", () => {
	const remote = {
		script: [
			'<script src="https://cdn.example.com/lib.js"></script>',
			"remote script: https://cdn.example.com/lib.js",
		],
		stylesheet: [
			'<link rel="stylesheet" href="https://cdn.example.com/site.css">',
			"remote stylesheet: https://cdn.example.com/site.css",
		],
		"url() in a style": [
			"<style>body { background: url(https://cdn.example.com/bg.png); }</style>",
			"remote url(https://cdn.example.com/bg.png)",
		],
		"url() in a style attribute": [
			'<div style="background:url(https://cdn.example.com/a.png)"></div>',
			"remote url(https://cdn.example.com/a.png) in a style attribute",
		],
		"url() written with CSS escapes in a style": [
			"<style>body { background: \\75\frl(https://cdn.example.com/e.png); }</style>",
			"remote url(https://cdn.example.com/e.png) in <style>",
		],
		"url() written with CSS escapes in a style attribute": [
			'<div style="background:\\75 rl(https://cdn.example.com/f.png)"></div>',
			"remote url(https://cdn.example.com/f.png) in a style attribute",
		],
		"image-set() string in a style": [
			'<style>b { background: image-set("https://cdn.example.com/h.png" 1x); }</style>',
			"remote url(https://cdn.example.com/h.png) in <style>",
		],
		"@import written with CSS escapes": [
			'<style>@\\69mport "https://cdn.example.com/x.css";</style>',
			'@import in <style>: import that stylesheet from the page instead (import "./other.css")',
		],
		"paint attribute of an inline SVG, written with an HTML entity": [
			'<svg><rect fill="u&#x72;l(https://cdn.example.com/g.svg#p)"/></svg>',
			"remote url(https://cdn.example.com/g.svg#p) in <rect fill>",
		],
		"href of an inline SVG <use>": [
			'<svg><use href="https://cdn.example.com/s.svg#i"/></svg>',
			"remote <use href>: https://cdn.example.com/s.svg#i",
		],
		"srcset on an img": [
			'<img srcset="https://cdn.example.com/a.png 1x, b.png 2x">',
			'<img srcset> is not inlined: use src with one local image (srcset="https://cdn.example.com/a.png 1x, b.png 2x")',
		],
	} as const;

	for (const [kind, [head, message]] of Object.entries(remote)) {
		test(`a remote ${kind} fails and names it`, async () => {
			const input = dir.write(`remote-${kind.replace(/\W+/g, "-")}.html`, page(head));
			const output = dir.path("rejected.html");

			const packed = await packHtml(input, output);

			expect(packed.error).toContain(message);
			expect(await Bun.file(output).exists()).toBe(false);
		});
	}

	test("a video's src or a track's fails even for a file beside the page, which pack cannot embed", async () => {
		dir.write("clip.mp4", "not really a video");
		const input = dir.write(
			"video.html",
			page('<video src="clip.mp4"></video><video><track src="captions.vtt"></video>'),
		);

		const packed = await packHtml(input, dir.path("video.out.html"));

		expect(packed.error).toContain("<video> loads a separate resource; embed its content instead");
		expect(packed.error).toContain("<track> loads a separate resource; embed its content instead");
	});

	test("from an .mdx page, with exit 1 and nothing written", async () => {
		const input = dir.write(
			"remote.mdx",
			'# Remote\n\n<img src="https://cdn.example.com/a.png" alt="A" />\n',
		);
		const output = dir.path("remote.out.html");

		const result = await runCli(["pack", input, "-o", output]);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain("pack failed");
		expect(result.stderr).toContain("remote img: https://cdn.example.com/a.png");
		expect(await Bun.file(output).exists()).toBe(false);
	});
});
