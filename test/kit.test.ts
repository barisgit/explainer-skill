import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { kitLabels } from "../packages/core/src/kit.ts";
import { VERSION } from "../packages/core/src/paths.ts";
import { CORE_DIR, runCli } from "./support.ts";

/** The components a page can import from "kit". */
const exported = new Bun.Transpiler({ loader: "ts" }).scan(
	readFileSync(join(CORE_DIR, "kit", "components", "index.ts"), "utf8"),
).exports;

/** The names `kit leaves` lists, which kit's last line points to. */
async function leaves(): Promise<string[]> {
	const { code, stdout } = await runCli(["kit", "leaves"]);
	expect(code).toBe(0);
	return stdout
		.trimEnd()
		.split("\n")
		.slice(1, -1)
		.map((line) => line.split(" ")[0] ?? "");
}

test("kit leaves lists each leaf, and kit <Leaf> prints its documentation", async () => {
	const { stdout } = await runCli(["kit"]);
	expect(stdout.trimEnd().split("\n").at(-1)).toContain("kit leaves");
	const listed = await leaves();
	expect(listed).toEqual([
		"Choice",
		"ControlLoop",
		"Readout",
		"Slider",
		"Stage",
		"Transport",
		"TreeDiagram",
		"Verdict",
	]);
	for (const name of listed) {
		const doc = await runCli(["kit", name]);
		expect(doc.code).toBe(0);
		expect(doc.stdout.startsWith(`${name}: `)).toBe(true);
	}
}, 60_000);

test("kit is an index within v0.8.2's size (17 lines, 347 words) whose every entry kit <name> documents", async () => {
	const { code, stdout } = await runCli(["kit"]);
	const lines = stdout.trimEnd().split("\n");

	expect(code).toBe(0);
	expect(lines.length).toBeLessThanOrEqual(17);
	expect(stdout.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(347);
	const names = lines.slice(1, -1).map((line) => line.split(" ")[0] ?? "");
	const listedLeaves = await leaves();
	expect(names.filter((name) => listedLeaves.includes(name))).toEqual([]);
	// Controls is documented with Explore, Term with Recall and the Sim helpers (scene, rk4, field's and heatmap) with Sim, whose
	// docs name them: the listing has no room for lines of their own.
	const documentedWith = [
		"Controls",
		"Term",
		"scene",
		"rk4",
		"fieldLines",
		"fieldAt",
		"potential",
		"heatmap",
	];
	expect([...names, ...listedLeaves]).toEqual(
		expect.arrayContaining(exported.filter((name) => !documentedWith.includes(name))),
	);
	for (const name of [...names, ...documentedWith]) {
		const doc = await runCli(["kit", name]);
		expect(doc.code).toBe(0);
		expect(doc.stdout.trim()).not.toBe("");
	}
}, 60_000);

// kit labels prints a shared key once, under its first file: every file using the key must default to that same English text.
test("a kitLabels key shared by several files has the same English text in each", () => {
	const first = new Map<string, { file: string; text: string }>();
	const differing: string[] = [];
	for (const { file, labels } of kitLabels()) {
		for (const [key, text] of Object.entries(labels)) {
			const seen = first.get(key);
			if (!seen) {
				first.set(key, { file, text });
			} else if (seen.text !== text) {
				differing.push(`${key}: ${seen.file} "${seen.text}", ${file} "${text}"`);
			}
		}
	}
	expect(differing).toEqual([]);
	// The steps.js and leaves texts are what this pins; were neither file read, the test would pass on nothing.
	expect(kitLabels().filter(({ labels }) => "next" in labels).length).toBeGreaterThanOrEqual(2);
});

test("--version prints the changelog's newest release, with -dev while changes since are listed", async () => {
	const changelog = readFileSync(join(import.meta.dir, "..", "CHANGELOG.md"), "utf8");
	const [unreleased = "", release] = changelog.split(/^## v(\S+)/m);
	expect(VERSION).toBe(`${release}${/^- /m.test(unreleased) ? "-dev" : ""}`);
	const result = await runCli(["--version"]);
	expect(result.code).toBe(0);
	expect(result.stdout).toBe(`${VERSION}\n`);
});
