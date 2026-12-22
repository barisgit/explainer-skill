import { afterAll, describe, expect, test } from "bun:test";
import {
	chmodSync,
	existsSync,
	lstatSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { VERSION } from "../skills/explainer/src/paths.ts";
import { filesIn, runCli, SKILL_DIR, scratch, writeTree } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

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
		// Names Windows gives to devices, cuts short or does not take.
		"CON",
		"sub/nul.tar.gz",
		"Aux.ts",
		"com\u00b9.txt",
		"lpt9 .txt",
		"conout$",
		"name.",
		"sub /a.ts",
		...'<>"|?*'.split("").map((char) => `a${char}b.ts`),
		// One file, or a file and a directory of one name, on a system that folds case or composes accents.
		"PAGE.mdx",
		"caf\u00e9.ts",
		"page.mdx/a.ts",
		"Lib",
		`${"\u00e9".repeat(128)}.ts`,
	])("the path %j is refused with every file left as it was, even with --force", async (path) => {
		const outer = mkdtempSync(dir.path("outer-"));
		writeTree(outer, { "in/page.mdx": "kept" });
		const page = crafted(
			carrying({ "page.mdx": "# Hi\n", "cafe\u0301.ts": "x", "lib/a.ts": "x", [path]: "x" }),
		);
		const line = await refusal(page, "-o", join(outer, "in"), "--force");
		expect(line).toContain("do not trust this page");
		expect(line).not.toContain("\u001b");
		expect(filesIn(outer)).toEqual({ "in/page.mdx": "kept" });
	});
});

describe("unpack writes no more than a page carries", () => {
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

	test("a page of more files and folders than any page carries is refused before one is written", async () => {
		const into = join(mkdtempSync(dir.path("many-")), "in");
		const many = Array.from({ length: 10_000 }, (_, i) => [`${i}.ts`, ""]);
		for (const more of [Object.fromEntries(many), { [`${"a/".repeat(100_000)}b.ts`]: "" }]) {
			const page = crafted(carrying({ "page.mdx": "# Hi\n", ...more }));
			expect(await refusal(page, "-o", into)).toContain("over 2000, more than a page carries");
		}
		expect(existsSync(into)).toBe(false);
	});
});

describe("unpack writes all of the files, or none", () => {
	test("a write the disk refuses halfway leaves the directory as it was", async () => {
		const into = mkdtempSync(dir.path("halfway-"));
		writeTree(into, { "page.mdx": "kept", "shut/a.ts": "kept" });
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

	test.each(["SIGINT", "SIGTERM"] as const)(
		"%s halfway waits for the last file",
		async (signal) => {
			const into = mkdtempSync(dir.path("signal-"));
			const many = Array.from({ length: 1900 }, (_, i) => [`lib/${i}.ts`, "x".repeat(4000)]);
			const page = crafted(carrying({ "page.mdx": "# Hi\n", ...Object.fromEntries(many) }));
			const cli = join(SKILL_DIR, "cli.ts");
			const unpack = Bun.spawn([process.execPath, cli, "unpack", page, "-o", into], {
				stdout: "ignore",
			});
			while (!readdirSync(into).length && unpack.exitCode === null) {
				await Bun.sleep(1);
			}
			unpack.kill(signal);
			await unpack.exited;
			expect(readdirSync(into).sort()).toEqual(["lib", "page.mdx"]);
			expect(readdirSync(join(into, "lib"))).toHaveLength(1900);
		},
	);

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
		writeTree(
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
		writeTree(into, { "page.mdx": "mine" });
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

	test("it says what to look over and how to pack the page again, whatever its names are", async () => {
		const page = crafted(
			carrying({ "a $(b) 'c'.mdx": "# Hi\n", "console/null.aux.ts": "", "com10.ts": "" }),
		);
		const into = join(mkdtempSync(dir.path("says-")), "source");
		const { stdout } = await runCli(["unpack", page, "-o", into]);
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

	test("a directory in place of the page is one line of error", async () => {
		expect(await refusal(dir.path("."), "-o", dir.path("none"))).toContain("EISDIR");
	});

	test("an empty -o is a usage error, and nothing is written where it was run", async () => {
		const cwd = mkdtempSync(dir.path("empty-"));
		const page = crafted(carrying({ "page.mdx": "# Hi\n" }));
		const command = [process.execPath, join(SKILL_DIR, "cli.ts"), "unpack", page, "-o", ""];
		const { exitCode, stderr } = Bun.spawnSync(command, { cwd });
		expect(stderr.toString()).toContain("-o a directory");
		expect(exitCode).toBe(2);
		expect(readdirSync(cwd)).toEqual([]);
	});

	test("a page packed with another kit version unpacks, saying which", async () => {
		const page = crafted(carrying({ "page.mdx": "# Hi\n" }, { kit: "0.1.0" }));
		const into = join(mkdtempSync(dir.path("version-")), "source");
		const { stdout } = await runCli(["unpack", page, "-o", into]);
		expect(stdout).toContain(`warning: it was packed with kit 0.1.0 and this is ${VERSION}`);
	});
});
