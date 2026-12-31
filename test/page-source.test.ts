import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { basename, join } from "node:path";
import { gunzipSync } from "node:zlib";
import { CORE_ROOT } from "../packages/core/src/paths.ts";
import { filesIn, runCli, SKILL_DIR, scratch, writeTree } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const GIF = Buffer.from("47494638396101000100800000ffffff00000021f90401000000002c", "hex");
/** What a script element, an HTML parser or an editor could change. */
const HOSTILE =
	"\ufeffexport const odd = '</script><!-- \u2028 \u2029 \ud83d\ude80 č --> ]]>';\r\n";

/** A project whose page reads files beside, below and above it, of every kind a page can read. */
function project(name: string) {
	const root = mkdtempSync(dir.path(`${name}-`));
	const files: Record<string, string | Buffer> = {
		"talk/page.mdx": `---
title: Tide
look: ../look.css
---
import { Tide } from "./tide";
import { rows } from "../shared/rows.ts";
import { odd } from "./odd.ts";
import tides from "./tides.json";
import Intro from "./parts/intro.mdx";
import Note from "./note.mdx";
import "./page.css";
import dot from "./dot.gif";

# Tide

{/* the harbour master asked for this */}

<Intro />

A <code>{odd}</code> of {rows.length} and {tides.high}.

<Note />

<img src="img/plain.gif" alt="plain" />
<img src={dot} alt="dot" />
<div style="background: url(img/style.gif)">Styled</div>

<Tide start={2} />
`,
		"talk/tide.tsx": `"use client";
import { useState } from "preact/hooks";
import { step } from "../shared/rows.ts";
export function Tide({ start }: { start: number }) {
	const [n, setN] = useState(start);
	return <button type="button" onClick={() => setN(n + step)}>{n}</button>;
}
`,
		"talk/odd.ts": HOSTILE,
		"talk/tides.json": '{ "high": 4.1 }\n',
		"talk/parts/intro.mdx": 'import { place } from "./place.ts";\n\n## Where\n\nAt {place}.\n',
		"talk/parts/place.ts": 'export const place = "Port Example";\n',
		"talk/note.mdx": "Read *slowly*.\n",
		"talk/page.css": ".marker { background: url(img/css.gif); }\n",
		"talk/dot.gif": Buffer.concat([GIF, Buffer.from([1])]),
		"talk/img/plain.gif": Buffer.concat([GIF, Buffer.from([2])]),
		"talk/img/style.gif": Buffer.concat([GIF, Buffer.from([3])]),
		"talk/img/css.gif": Buffer.concat([GIF, Buffer.from([4])]),
		"look.css": ":root { --accent: light-dark(#0b6, #3d9); }\n",
		"shared/rows.ts": "export const rows = [1, 2, 3];\nexport const step = 2;\n",
	};
	writeTree(root, files);
	return { root, files };
}

/** Packs `page`, which must work, and returns the output's path and what pack printed. */
async function packed(page: string, ...flags: string[]) {
	const output = join(mkdtempSync(dir.path("out-")), "page.html");
	const result = await runCli(["pack", page, "-o", output, ...flags]);
	expect(result.stderr).toBe("");
	return { output, html: readFileSync(output, "utf8"), stdout: result.stdout };
}

/** Unpacks into a new directory, which must work, and returns it with the page's path in it. */
async function unpacked(artifact: string) {
	const into = join(mkdtempSync(dir.path("in-")), "source");
	const result = await runCli(["unpack", artifact, "-o", into]);
	expect(result.stderr).toBe("");
	return { into, page: /the page is (.*)/.exec(result.stdout)?.[1] ?? "", stdout: result.stdout };
}

const ELEMENT = /<script type="application\/json" id="explainer-source">(.*?)<\/script>/s;
const envelopeOf = (html: string) => JSON.parse(ELEMENT.exec(html)?.[1] ?? "null");
const gzipOf = (html: string) => Buffer.from(envelopeOf(html).gzip, "base64");
const sourceOf = (html: string) => JSON.parse(gunzipSync(gzipOf(html)).toString());

describe("a packed page gives its source back", () => {
	test("unpack writes every file the page read, and packing them gives the same page byte for byte", async () => {
		const { root, files } = project("round");
		const first = await packed(join(root, "talk/page.mdx"));
		const { into, page } = await unpacked(first.output);

		// `talk` is the author's directory, which no file names, so it has a neutral name; the rest lies as it did.
		expect(page).toBe(join(into, "page/page.mdx"));
		const expected = Object.entries(files).map(([path, content]) => [
			path.replace(/^talk/, "page"),
			Buffer.from(content),
		]) as [string, Buffer][];
		expect(Object.keys(filesIn(into))).toEqual(expected.map(([path]) => path).sort());
		for (const [path, content] of expected) {
			expect(readFileSync(join(into, path)).equals(content)).toBe(true);
		}
		expect((await packed(page)).html).toBe(first.html);
	}, 30_000);

	test("the page says nothing of the machine it was packed on, and holds each image once", async () => {
		const { root } = project("private");
		const { html, stdout } = await packed(join(root, "talk/page.mdx"));

		expect(html).not.toContain(basename(root));
		expect(JSON.stringify(sourceOf(html))).not.toContain("talk");
		// The gzip header: no time, and an unknown system.
		expect([...gzipOf(html).subarray(4, 8), gzipOf(html)[9]]).toEqual([0, 0, 0, 0, 255]);
		for (const n of [1, 2, 3, 4]) {
			const data = Buffer.concat([GIF, Buffer.from([n])]).toString("base64");
			expect(html.split(data)).toHaveLength(2);
		}
		expect(stdout).toMatch(
			/^embedded the page's source \(14 files, \d+ KB\): readers receive every file it imports whole, unused data and comments included; --no-source leaves it out$/m,
		);
	});

	test("--no-source leaves nothing of it in the page, and unpack says why there is none", async () => {
		const { root } = project("none");
		const { html, output, stdout } = await packed(join(root, "talk/page.mdx"), "--no-source");
		expect(html).not.toContain("explainer-source");
		expect(html).not.toContain("harbour master");
		expect(stdout).not.toContain("embedded");
		const result = await runCli(["unpack", output, "-o", dir.path("nothing")]);
		expect(result.code).toBe(1);
		expect(result.stderr).toContain("carries no source: it was packed with --no-source");
		expect(existsSync(dir.path("nothing"))).toBe(false);
	});
});

const N = "export const n = 1;\n";
const importing = (spec: string) => `import { n } from ${JSON.stringify(spec)};\n\n# {n}\n`;
/** Pages whose files would not come back as they were: what each does, its files and links, and what pack says. */
const WITHOUT: [
	does: string,
	files: (root: string) => Record<string, string>,
	links: Record<string, string>,
	says: string,
][] = [
	[
		"names a file of its own by an absolute path",
		(root) => ({ "talk/page.mdx": importing(join(root, "n.ts")), "n.ts": N }),
		{},
		"another machine would not find",
	],
	[
		"names by an absolute path, in a part, a module the page has by a relative one",
		(root) => ({
			"talk/page.mdx": `import Intro from "./parts/intro.mdx";\n${importing("./n.ts")}\n<Intro />\n`,
			"talk/parts/intro.mdx": importing(join(realpathSync(root), "talk/n.ts")),
			"talk/n.ts": N,
		}),
		{},
		"intro.mdx names /",
	],
	[
		"names the kit by its path",
		() => ({
			"talk/page.mdx": `import { Term } from ${JSON.stringify(join(CORE_ROOT, "kit/components/index.ts"))};\n\n# {typeof Term}\n`,
		}),
		{},
		"another machine would not find",
	],
	[
		"names a file in node_modules by an absolute path",
		(root) => ({
			"talk/page.mdx": importing(join(root, "node_modules/tides/n.ts")),
			"node_modules/tides/n.ts": N,
		}),
		{},
		"another machine would not find",
	],
	[
		"uses a package that is installed beside it",
		() => ({
			"talk/page.mdx": importing("tides"),
			"node_modules/tides/package.json": '{ "name": "tides", "main": "n.ts" }',
			"node_modules/tides/n.ts": N,
		}),
		{},
		"another machine would not find",
	],
	[
		"names a type by a file: URL",
		(root) => ({
			"talk/page.mdx": importing("./n.ts"),
			"talk/n.ts": `import type { T } from\n\t"file://${root}/t.ts";\n${N}`,
		}),
		{},
		"another machine would not find",
	],
	[
		"reaches one module by two names, which would become two modules",
		() => ({
			"talk/page.mdx":
				'import { one } from "./a.ts";\nimport { one as two } from "./b.ts";\n\n# {one === two ? "Same" : "Different"}\n',
			"talk/a.ts": "export const one = {};\n",
		}),
		{ "talk/b.ts": "a.ts" },
		"are one file under two names",
	],
	[
		"names a file that Windows cannot hold",
		() => ({ "talk/page.mdx": importing("./aux.ts"), "talk/aux.ts": N }),
		{},
		'the path "aux.ts" has a name Windows does not take',
	],
	[
		"reaches a hidden file by another name",
		() => ({ "talk/page.mdx": importing("./n.ts"), "talk/.env.ts": N }),
		{ "talk/n.ts": ".env.ts" },
		"is a hidden file",
	],
	[
		"reaches into a hidden directory by another name",
		() => ({ "talk/page.mdx": importing("./lib/n.ts"), ".private/n.ts": N }),
		{ "talk/lib": "../.private" },
		"in a hidden directory",
	],
	[
		"would find another file once its links are gone",
		() => ({
			"talk/page.mdx":
				'import { n } from "./lib/n.ts";\nimport { T } from "./t.tsx";\n\n# {n + T}\n',
			"talk/t.tsx": "export const T = 2;\n",
			"elsewhere/n.ts": 'export { n } from "../t";\n',
			"t.ts": N,
		}),
		{ "talk/lib": "../elsewhere" },
		"would reach another file",
	],
];

describe("the source keeps the layout the page's references need", () => {
	test.each([
		[
			"a module",
			'import { n } from "../talk/n.ts";\n\n# {n}\n',
			{ "talk/n.ts": "export const n = 1;\n" },
		],
		[
			"a directory's index",
			'import { m } from "../shared/m.ts";\n\n# {m}\n',
			{
				"shared/m.ts": 'export { n as m } from "../talk";\n',
				"talk/index.ts": "export const n = 1;\n",
			},
		],
		["a part", 'import A from "../talk/a.mdx";\n\n# Hi\n\n<A />\n', { "talk/a.mdx": "Hello.\n" }],
	])(
		"a directory above the page keeps its name when %s is named through it",
		async (_, page, files) => {
			const root = mkdtempSync(dir.path("named-"));
			writeTree(root, { "talk/page.mdx": page, ...files });
			const first = await packed(join(root, "talk/page.mdx"));
			const again = await unpacked(first.output);
			expect(again.page).toBe(join(again.into, "talk/page.mdx"));
			expect((await packed(again.page)).html).toBe(first.html);
		},
	);

	test("the neutral name keeps clear of one a reference writes in another case", async () => {
		const root = mkdtempSync(dir.path("neutral-"));
		writeTree(root, { "talk/page.mdx": importing("../PAGE/n.ts"), "PAGE/n.ts": N });
		const first = await packed(join(root, "talk/page.mdx"));
		expect(Object.keys(sourceOf(first.html).files)).toEqual(["PAGE/n.ts", "page-/page.mdx"]);
		expect((await packed((await unpacked(first.output)).page)).html).toBe(first.html);
	});

	test("a file reached through a symbolic link lies where the page names it", async () => {
		const root = mkdtempSync(dir.path("linked-"));
		writeTree(
			root,
			{
				"talk/page.mdx":
					'import { n } from "./lib/n.ts";\nimport "./lib/n.css";\n\n# {n}\n\n<img src="lib/n.gif" alt="n" />\n',
				"elsewhere/n.ts": 'export { n } from "./deep";\n',
				"elsewhere/deep.ts": "export const n = 1;\n",
				"elsewhere/n.css": ".marker { background: url(n.gif); }\n",
				"elsewhere/n.gif": GIF,
			},
			{ "talk/lib": "../elsewhere" },
		);
		const first = await packed(join(root, "talk/page.mdx"));
		expect(Object.keys(sourceOf(first.html).files)).toEqual([
			"lib/deep.ts",
			"lib/n.css",
			"lib/n.gif",
			"lib/n.ts",
			"page.mdx",
		]);
		expect((await packed((await unpacked(first.output)).page)).html).toBe(first.html);
	});

	test("files named for their types alone come along, so the unpacked page typechecks", async () => {
		const root = mkdtempSync(dir.path("types-"));
		writeTree(root, {
			"page.mdx": 'import { height } from "./tide.ts";\n\n# {height}\n',
			// After a byte order mark, and after a brace: a parser finds an import wherever one may stand.
			"tide.ts": `\ufeffimport type { Tide } from "./types";
export function sea() {} import { type Port } from "./port.js";
import type { Pier } from // the harbour's
	"./harbour's.mjs";
// import type { Old } from "./old.ts";
const pier: Pier /* from */ = 1;
const tide: Tide & { port: Port } = { high: 3 + pier, port: "Example" };
export const height = tide.high;
`,
			"harbour's.d.mts": "export type Pier = number;\n",
			"types.ts": `export interface Tide {
	high: import(/* SI */
		"./units"
	).Metres;
}
`,
			"units.d.ts": "export type Metres = number;\n",
			"port.d.ts": "export type Port = string;\n",
		});
		const files = Object.keys(filesIn(root));
		// What the bundler would read for ./units, and a typechecker does not.
		writeTree(root, { "units.json": '{ "key": "kept at home" }' });
		const first = await packed(join(root, "page.mdx"));
		expect(first.stdout).not.toContain("warning");
		const { into, page } = await unpacked(first.output);
		expect(Object.keys(filesIn(into))).toEqual(files);
		expect((await packed(page)).html).toBe(first.html);
		const bun = (...args: string[]) => Bun.spawnSync([process.execPath, ...args], { cwd: into });
		writeTree(into, { "tsconfig.json": bun(join(SKILL_DIR, "cli.ts"), "kit", "types").stdout });
		const checked = bun("--check");
		expect(checked.stderr.toString() + checked.stdout.toString()).toContain("No type errors");

		writeTree(root, {
			"tide.ts": 'import type { Tide } from "./gone.ts";\nexport const height = 4;\n',
		});
		expect((await packed(join(root, "page.mdx"))).stdout).toContain(
			"warning: the source lacks ./gone.ts (in tide.ts)",
		);
	}, 30_000);
});

/** Code and text in which a file is named as an import names it, and none is imported. */
const LOOKALIKES = [
	'db.import("./secrets.json");',
	'db?.import("/etc/hosts");',
	'db./* then */import("./secrets.json");',
	'$import("./secrets.ts");',
	'from("./secrets.ts");',
	'// import type { T } from "./secrets.ts";',
	'/*\nimport type { T } from "./secrets.ts";\n*/',
	"const text = '; import { a } from \"./secrets.ts\"';",
	'const load = (end: string) => import("./secrets" + end);',
	`const text = \`\${\`\n\`}\nimport { a } from "./secrets.ts";\nimport("./secrets.ts")\`;`,
	'const text = /`[import("./secrets.ts")]/;',
	'const text = <pre>\nimport a from "./secrets.ts"\nimport("./secrets.ts")</pre>;',
];

describe("what a page may name, and still carry its source", () => {
	test.each(LOOKALIKES)("a file that no import reads stays out: %s", async (code) => {
		const root = mkdtempSync(dir.path("unimported-"));
		writeTree(root, {
			"page.mdx": 'import { n } from "./n.tsx";\n\n# {n}\n',
			"n.tsx": `const from = (path: string) => path.length;\nconst $import = from;\nconst db = { import: from };\n${code}\nexport const n = 1;\n`,
			"secrets.ts": N,
			"secrets.json": "[1]\n",
		});
		const { html, stdout } = await packed(join(root, "page.mdx"));
		expect(stdout).not.toContain("warning");
		expect(Object.keys(sourceOf(html).files)).toEqual(["n.tsx", "page.mdx"]);
	});

	test.each(WITHOUT)(
		"a page that %s packs without its source and says so",
		async (_, files, links, message) => {
			const root = mkdtempSync(dir.path("without-"));
			writeTree(root, files(root), links);
			const { html, stdout } = await packed(join(root, "talk/page.mdx"));
			expect(html).not.toContain("explainer-source");
			expect(html).not.toContain(root);
			expect(stdout.match(/^warning: .*/gm)).toEqual([
				expect.stringContaining("the page's source is not embedded"),
			]);
			expect(stdout).toContain(message);
		},
	);

	test("a page of more files than a source carries packs without it and says so", async () => {
		const root = mkdtempSync(dir.path("many-"));
		const names = Array.from({ length: 2001 }, (_, i) => `./n/${i}.ts`);
		writeTree(root, {
			"page.mdx": 'import "./all.ts";\n\n# Hi\n',
			"all.ts": names.map((name) => `import "${name}";\n`).join(""),
			...Object.fromEntries(names.map((name) => [name, ""])),
		});
		const { html, stdout } = await packed(join(root, "page.mdx"));
		expect(html).not.toContain("explainer-source");
		expect(stdout).toContain("its files and folders come to over 2000, more than a page carries");
	});

	test("a module written in the import itself is no file, with the source and without", async () => {
		const page = dir.write(
			"virtual/page.mdx",
			'import n from "data:text/javascript,export default 42";\n\n# {n}\n',
		);
		expect((await packed(page, "--no-source")).html).toContain("<h1>42</h1>");
		const { html } = await packed(page);
		expect(Object.keys(sourceOf(html).files)).toEqual(["page.mdx"]);
	});

	test("what the bundler adds of its own, for a decorator or a Node module in client code, is no file", async () => {
		const page = dir.write(
			"helped/page.mdx",
			'import { height } from "./tide.ts";\nimport { Name } from "./name.tsx";\n\n# {height}\n\n<Name />\n',
		);
		dir.write(
			"helped/name.tsx",
			'"use client";\nimport { basename } from "node:path";\nexport const Name = () => <p>{basename("tides/high")}</p>;\n',
		);
		dir.write(
			"helped/tide.ts",
			`const kept = (tide: typeof Tide, _: ClassDecoratorContext) => tide;
@kept
class Tide {
	accessor high = 4;
}
export const height = new Tide().high;
`,
		);
		const { html } = await packed(page);
		expect(html).toContain("<h1>4</h1>");
		expect(Object.keys(sourceOf(html).files)).toEqual(["name.tsx", "page.mdx", "tide.ts"]);
	});

	test("the source's id is pack's own", async () => {
		const page = dir.write(
			"own/page.mdx",
			'# explainer-source\n\n<p id="explainer-source">Mine</p>\n',
		);
		for (const flags of [[], ["--no-source"]]) {
			const result = await runCli(["pack", page, "-o", dir.path("own/page.html"), ...flags]);
			expect(result.code).toBe(1);
			expect(result.stderr).toContain('the id "explainer-source" is for the source');
		}
	});
});

test("check, and a reader, see the source as data", async () => {
	const page = dir.write(
		"data/page.mdx",
		`# Data

Plain text.

{/* [a link](#nowhere) <p id="twin">1</p> <p id="twin">2</p> <img src="https://example.com/x.png"> kit:theme.css </script> */}
`,
	);
	const { output, html } = await packed(page);
	expect(sourceOf(html).files["page.mdx"].text).toContain("#nowhere");
	const result = await runCli(["check", output, "--json"]);
	const { ok, shots } = JSON.parse(result.stdout);
	expect(ok).toBe(true);
	expect(shots.flatMap((shot: { warnings: string[] }) => shot.warnings)).toEqual([]);
}, 60_000);
