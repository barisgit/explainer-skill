import { afterAll, describe, expect, test } from "bun:test";
import {
	chmodSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { SKILL_ROOT, VERSION } from "../skills/explainer/src/paths.ts";
import { runCli, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const GIF = Buffer.from("47494638396101000100800000ffffff00000021f90401000000002c", "hex");
/** What a script element, an HTML parser or an editor could change. */
const HOSTILE =
	"\ufeffexport const odd = '</script><!-- \u2028 \u2029 \ud83d\ude80 č --> ]]>';\r\n";

/** Writes `files` by path below `root`, and the symbolic `links`, each to what it points to. */
function write(
	root: string,
	files: Record<string, string | Buffer>,
	links: Record<string, string> = {},
) {
	for (const [path, content] of Object.entries(files)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), content);
	}
	for (const [path, to] of Object.entries(links)) {
		symlinkSync(to, join(root, path));
	}
}

/** Every file below `root`, by path, with its text. */
const filesIn = (root: string) =>
	Object.fromEntries(
		readdirSync(root, { recursive: true, withFileTypes: true })
			.filter((entry) => entry.isFile())
			.map((entry) => join(entry.parentPath, entry.name))
			.sort()
			.map((path) => [path.slice(root.length + 1), readFileSync(path, "utf8")]),
	);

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
	write(root, files);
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

/** A page that holds `element` in a body with `before`, whoever wrote it. */
function crafted(element: string, before = "<p>hi</p>"): string {
	const file = join(mkdtempSync(dir.path("crafted-")), "crafted.html");
	writeFileSync(file, `<!doctype html><body>${before}${element}</body>`);
	return file;
}
const elementOf = (content: unknown) =>
	`<script type="application/json" id="explainer-source">${typeof content === "string" ? content : JSON.stringify(content)}</script>`;
const envelope = (source: unknown, more: Record<string, unknown> = {}) => ({
	format: 1,
	kit: VERSION,
	gzip: gzipSync(JSON.stringify(source)).toString("base64"),
	...more,
});
/** The element of a page whose source is these texts, its first one the page. */
const carrying = (files: Record<string, string>, more: Record<string, unknown> = {}) =>
	elementOf(
		envelope(
			{
				entry: Object.keys(files)[0],
				files: Object.fromEntries(Object.entries(files).map(([path, text]) => [path, { text }])),
			},
			more,
		),
	);

/** Runs unpack on a page it must refuse in one line, and returns that line. */
async function refusal(...args: string[]) {
	const result = await runCli(["unpack", ...args]);
	expect(result.code).toBe(1);
	expect(result.stdout).toBe("");
	expect(result.stderr.trim().split("\n")).toHaveLength(1);
	return result.stderr;
}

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
		expect(await refusal(output, "-o", dir.path("nothing"))).toContain(
			"carries no source: it was packed with --no-source",
		);
		expect(existsSync(dir.path("nothing"))).toBe(false);
	});

	test("unpack says what to look over and how to pack the page again, whatever its names are", async () => {
		const page = crafted(carrying({ "a $(b) 'c'.mdx": "# Hi\n" }));
		const { into, stdout } = await unpacked(page);
		expect(stdout).toContain("look over the files before you pack them: pack runs their code");
		const [, command = ""] = /^next: change it, then (.*)$/m.exec(stdout) ?? [];
		const args = Bun.spawnSync(["sh", "-c", `printf '%s\\n' ${command}`]).stdout.toString();
		expect(args.trim().split("\n").slice(-4)).toEqual([
			"pack",
			join(into, "a $(b) 'c'.mdx"),
			"-o",
			page,
		]);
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
		"names the kit by its path",
		() => ({
			"talk/page.mdx": `import { Term } from ${JSON.stringify(join(SKILL_ROOT, "kit/components/index.ts"))};\n\n# {typeof Term}\n`,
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
			"talk/n.ts": `import type { T } from "file://${root}/t.ts";\n${N}`,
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
			write(root, { "talk/page.mdx": page, ...files });
			const first = await packed(join(root, "talk/page.mdx"));
			const again = await unpacked(first.output);
			expect(again.page).toBe(join(again.into, "talk/page.mdx"));
			expect((await packed(again.page)).html).toBe(first.html);
		},
	);

	test("a file reached through a symbolic link lies where the page names it", async () => {
		const root = mkdtempSync(dir.path("linked-"));
		write(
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
		write(root, {
			"page.mdx": 'import { height } from "./tide.ts";\n\n# {height}\n',
			// After a byte order mark, and after a brace: a parser finds an import wherever one may stand.
			"tide.ts": `\ufeffimport type { Tide } from "./types";
export function sea() {} import { type Port } from "./port.js";
// import type { Old } from "./old.ts";
const tide: Tide & { port: Port } = { high: 4, port: "Example" };
export const height = tide.high;
`,
			"types.ts": `export interface Tide {
	high: import(
		"./units"
	).Metres;
}
`,
			"units.d.ts": "export type Metres = number;\n",
			"port.d.ts": "export type Port = string;\n",
		});
		const files = Object.keys(filesIn(root));
		// What the bundler would read for ./units, and a typechecker does not.
		write(root, { "units.json": '{ "key": "kept at home" }' });
		const first = await packed(join(root, "page.mdx"));
		expect(first.stdout).not.toContain("warning");
		const { into, page } = await unpacked(first.output);
		expect(Object.keys(filesIn(into))).toEqual(files);
		expect((await packed(page)).html).toBe(first.html);
		const bun = (...args: string[]) => Bun.spawnSync([process.execPath, ...args], { cwd: into });
		write(into, { "tsconfig.json": bun(join(SKILL_ROOT, "cli.ts"), "kit", "types").stdout });
		const checked = bun("--check");
		expect(checked.stderr.toString() + checked.stdout.toString()).toContain("No type errors");

		write(root, {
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
		write(root, {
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
			write(root, files(root), links);
			const { html, stdout } = await packed(join(root, "talk/page.mdx"));
			expect(html).not.toContain("explainer-source");
			expect(html).not.toContain(root);
			expect(stdout.match(/^warning: .*/gm)).toEqual([
				expect.stringContaining("the page's source is not embedded"),
			]);
			expect(stdout).toContain(message);
		},
	);

	test("a module written in the import itself is no file, with the source and without", async () => {
		const page = dir.write(
			"virtual/page.mdx",
			'import n from "data:text/javascript,export default 42";\n\n# {n}\n',
		);
		expect((await packed(page, "--no-source")).html).toContain("<h1>42</h1>");
		const { html } = await packed(page);
		expect(Object.keys(sourceOf(html).files)).toEqual(["page.mdx"]);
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

describe("unpack trusts nothing a page says", () => {
	test.each([
		"/tmp/explainer-escape.txt",
		"../escape.txt",
		"a/../../escape.txt",
		"a//b.txt",
		"./a.txt",
		"C:/escape.txt",
		"c:escape.txt",
		"..\\escape.txt",
		"a\u0000.txt",
		"a\u001b[2J.txt",
		".git/config",
		"sub/.claude/settings.json",
		"\u200c.git/config",
		"",
		// One file, or a file and a directory of one name, on a system that folds case or composes accents.
		"PAGE.mdx",
		"caf\u00e9.ts",
		"page.mdx/a.ts",
		"Lib",
		`${"\u00e9".repeat(128)}.ts`,
	])("the path %j is refused with every file left as it was, even with --force", async (path) => {
		const outer = mkdtempSync(dir.path("outer-"));
		write(outer, { "in/page.mdx": "kept" });
		const page = crafted(
			carrying({ "page.mdx": "# Hi\n", "cafe\u0301.ts": "x", "lib/a.ts": "x", [path]: "x" }),
		);
		const line = await refusal(page, "-o", join(outer, "in"), "--force");
		expect(line).toContain("do not trust this page");
		expect(line).not.toContain("\u001b");
		expect(filesIn(outer)).toEqual({ "in/page.mdx": "kept" });
	});
});

describe("unpack writes all of the files, or none", () => {
	test("a write the disk refuses halfway leaves the directory as it was", async () => {
		const into = mkdtempSync(dir.path("halfway-"));
		write(into, { "page.mdx": "kept", "shut/a.ts": "kept" });
		const before = filesIn(into);
		const page = crafted(
			carrying({ "page.mdx": "# Hi\n", "new/b.ts": "x", "shut/a.ts": "x", "shut/c.ts": "x" }),
		);
		chmodSync(join(into, "shut"), 0o555);
		expect(await refusal(page, "-o", into, "--force")).toContain("EACCES");
		chmodSync(join(into, "shut"), 0o755);
		expect(filesIn(into)).toEqual(before);
		expect(readdirSync(into).sort()).toEqual(["page.mdx", "shut"]);

		// Short names that make too long a path, into a directory that is not there.
		const long = crafted(carrying({ "page.mdx": "x", [`${"deep/".repeat(1500)}a.ts`]: "x" }));
		expect(await refusal(long, "-o", join(into, "in"))).toContain("ENAMETOOLONG");
		expect(filesIn(into)).toEqual(before);
	});

	test("a page that unpacks to more than any page carries is refused before it is written", async () => {
		const into = join(mkdtempSync(dir.path("large-")), "in");
		const bomb = crafted(carrying({ "page.mdx": "x".repeat(101 * 1024 * 1024) }));
		expect(await refusal(bomb, "-o", into)).toContain("over 100 MB");

		const image = Buffer.alloc(1024 * 1024);
		const dataUri = new Bun.CryptoHasher("sha256").update(image).digest("hex");
		const files = Array.from({ length: 101 }, (_, i) => [`${i}.gif`, { dataUri }]);
		const reused = crafted(
			elementOf(
				envelope({
					entry: "page.mdx",
					files: { "page.mdx": { text: "x" }, ...Object.fromEntries(files) },
				}),
			),
			`<img src="data:image/gif;base64,${image.toString("base64")}">`,
		);
		expect(await refusal(reused, "-o", into)).toContain("over the 100 MB a page carries");
		expect(existsSync(into)).toBe(false);
	});

	test("only the one element pack writes is read", async () => {
		const source = carrying({ "page.mdx": "# Hi\n" });
		const into = join(mkdtempSync(dir.path("one-")), "in");
		expect(await refusal(crafted(source, source), "-o", into)).toContain(
			"2 of its elements have the id explainer-source",
		);
		expect(await refusal(crafted(`<div>${source}</div>`), "-o", into)).toContain(
			"carries no source",
		);
		expect(existsSync(into)).toBe(false);
	});

	test("nothing is written through a symbolic link in the directory", async () => {
		const outer = mkdtempSync(dir.path("links-"));
		write(
			outer,
			{ "victim/kept.ts": "kept", "in/other.ts": "other" },
			{ "in/lib": "../victim", "in/model.ts": "../victim/kept.ts" },
		);
		const into = join(outer, "in");
		const through = crafted(carrying({ "page.mdx": "# Hi\n", "lib/new.ts": "x" }));
		const over = crafted(carrying({ "page.mdx": "# Hi\n", "model.ts": "x" }));

		expect(await refusal(through, "-o", into, "--force")).toContain("is a symbolic link");
		await refusal(over, "-o", into);
		expect(readdirSync(into).sort()).toEqual(["lib", "model.ts", "other.ts"]);

		// --force replaces the link, not the file it points to.
		expect((await runCli(["unpack", over, "-o", into, "--force"])).code).toBe(0);
		expect(lstatSync(join(into, "model.ts")).isFile()).toBe(true);
		expect(readFileSync(join(into, "model.ts"), "utf8")).toBe("x");
		expect(filesIn(join(outer, "victim"))).toEqual({ "kept.ts": "kept" });
	});

	test("a file already there stays, with nothing written beside it, unless --force", async () => {
		const into = mkdtempSync(dir.path("taken-"));
		write(into, { "page.mdx": "mine" });
		const page = crafted(carrying({ "page.mdx": "# Hi\n", "a.ts": "x" }));
		expect(await refusal(page, "-o", into)).toContain("already has page.mdx");
		expect(filesIn(into)).toEqual({ "page.mdx": "mine" });

		expect((await runCli(["unpack", page, "-o", into, "--force"])).code).toBe(0);
		expect(filesIn(into)).toEqual({ "a.ts": "x", "page.mdx": "# Hi\n" });
		expect(readdirSync(into)).toHaveLength(2);
	});
});

describe("unpack reads what pack wrote, or says why not", () => {
	const holding = (file: unknown, more?: Record<string, unknown>) =>
		envelope({ entry: "page.mdx", files: { "page.mdx": file } }, more);
	test.each([
		["cut short", '{"format":1,"kit":"0.25.0","gzip":"H4sI', "cut short"],
		["not an object", "[]", "its source is damaged"],
		["not compressed", holding({ text: "x" }, { gzip: "eA==" }), "does not decompress"],
		["without its page", envelope({ entry: "page.mdx", files: {} }), "the page itself"],
		["missing an image", holding({ dataUri: "00" }), 'no longer holds "page.mdx"'],
		[
			"carried in a way it does not know",
			holding({ brotli: "x" }, { kit: "0.99.0" }),
			"unpack it with kit 0.99.0",
		],
		["in a later format", { format: 2, kit: "0.99.0" }, "update the skill to 0.99.0 or newer"],
		["in an earlier format", { format: 0, kit: "0.1.0" }, "unpack it with kit 0.1.0"],
	])("a source that is %s is one line of error", async (_, content, message) => {
		const into = join(mkdtempSync(dir.path("bad-")), "in");
		expect(await refusal(crafted(elementOf(content)), "-o", into)).toContain(message);
		expect(existsSync(into)).toBe(false);
	});

	test("a directory in place of the page is one line of error", async () => {
		expect(await refusal(dir.path("."), "-o", dir.path("none"))).toContain("EISDIR");
	});

	test("a page packed with another kit version unpacks, saying which", async () => {
		const page = crafted(carrying({ "page.mdx": "# Hi\n" }, { kit: "0.1.0" }));
		const { stdout } = await unpacked(page);
		expect(stdout).toContain(`warning: it was packed with kit 0.1.0 and this is ${VERSION}`);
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
