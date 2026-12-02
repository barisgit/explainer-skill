import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { inPage, packedMdx, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

/** A B+ tree of key pages, wide enough to need its side copy on a phone. */
const BTREE = `<TreeDiagram label="An index" chain root={{ id: "r", keys: [50], children: [
	{ id: "i1", keys: [20, 35], children: [{ id: "a", keys: [5, 12, 18] }, { id: "b", keys: [20, 27, 33] }, { id: "c", keys: [35, 41, 47] }] },
	{ id: "i2", keys: [65, 80], children: [{ id: "d", keys: [50, 58, 62] }, { id: "e", keys: ["65", "71 b", 74] }, { id: "f", keys: [80, 85, 93] }] },
] }} />`;

/** A root over `n` labelled leaves: wider as n grows. */
const fan = (n: number) =>
	`<TreeDiagram label="Fan ${n}" root={{ id: "fan${n}", label: "top", children: [${Array.from(
		{ length: n },
		(_, i) => `{ id: "fan${n}-${i}", label: "leaf number ${i}" }`,
	).join(", ")}] }} />`;

const page = (body: string) => `import { TreeDiagram } from "kit";\n\n# Trees\n\n${body}\n`;

/** The opening tags of the elements in `html` whose class is `name` (attribute values may hold ">", as a chain link's ref does). */
const tagsOf = (html: string, name: string) =>
	html.match(new RegExp(`<[a-z]+ class="${name}"(?: [a-z-]+(?:="[^"]*")?)*>`, "g")) ?? [];
const refOf = (tag: string) => /data-ref="([^"]*)"/.exec(tag)?.[1];

test("a TreeDiagram's node, the edge into it, its key cells and its chain links carry refs, and its SVGs carry no ids", async () => {
	const html = readFileSync(await packedMdx(dir, "refs", page(BTREE)), "utf8");
	const block = /<div class="tree-diagram"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "";
	const [down, side] = block.split("</svg>");

	for (const copy of [down, side]) {
		const nodes = tagsOf(copy ?? "", "td-node").map(refOf);
		expect(nodes).toEqual(["r", "i1", "a", "b", "c", "i2", "d", "e", "f"]);
		expect(tagsOf(copy ?? "", "td-edge").map(refOf)).toEqual([
			"r->i1",
			"i1->a",
			"i1->b",
			"i1->c",
			"r->i2",
			"i2->d",
			"i2->e",
			"i2->f",
		]);
		expect(tagsOf(copy ?? "", "td-key").map(refOf)).toContain("e.71_b");
		expect(tagsOf(copy ?? "", "td-key").map(refOf)).toContain("r.50");
		expect(tagsOf(copy ?? "", "td-link").map(refOf)).toEqual([
			"a->b",
			"b->c",
			"c->d",
			"d->e",
			"e->f",
		]);
	}
	expect(block).toMatch(
		/^<svg (?![^>]*data-phone)[^>]*>[\s\S]*<\/svg><svg [^>]*data-phone[^>]*>[\s\S]*<\/svg>$/,
	);
	expect(block).not.toMatch(/\sid=/);
}, 30_000);

test("each width a TreeDiagram switches copies at has its container rule, a tree too wide for any shows its side copy, and only a page with a tree carries the CSS", async () => {
	const html = readFileSync(
		await packedMdx(dir, "switches", page([3, 4, 5, 6, 8, 10, 12, 16].map(fan).join("\n\n"))),
		"utf8",
	);
	const css = readFileSync(
		new URL("../skills/explainer/kit/tree-diagram.css", import.meta.url),
		"utf8",
	);
	const switches = [...html.matchAll(/class="tree-diagram" data-narrow="(\w+)"/g)].map((m) => m[1]);

	expect(new Set(switches).size).toBeGreaterThan(3);
	expect(switches.at(-1)).toBe("all");
	for (const rem of switches.filter((s) => s !== "all")) {
		expect(css).toContain(
			`@container (width < ${rem}rem) {\n\t.tree-diagram[data-narrow="${rem}"] > svg {`,
		);
	}
	expect(css).toContain('.tree-diagram[data-narrow="all"] > svg {\n\t--_td-down: none;');
	expect(html).toContain("tree-diagram.css: ");
	const plain = readFileSync(await packedMdx(dir, "no-tree", "# Plain\n\nText.\n"), "utf8");
	expect(plain).not.toContain("tree-diagram");
}, 30_000);

test("a phone shows a wide tree's side copy and a desktop its top-down one, each at 13 px text or more", async () => {
	const output = await packedMdx(dir, "phone", page(BTREE));
	const shown = (viewport?: { width: number; height: number; mobile: boolean }) =>
		inPage(
			output,
			(cdp) =>
				cdp.evaluate<[boolean, number][]>(
					`[...document.querySelectorAll(".tree-diagram > svg")]
						.filter((svg) => getComputedStyle(svg).display !== "none")
						.map((svg) => [svg.hasAttribute("data-phone"), 15 * svg.getScreenCTM().a])`,
					true,
				),
			viewport,
		);

	const [desktop] = await shown();
	const [phone, ...more] = await shown({ width: 390, height: 844, mobile: true });

	expect(desktop?.[0]).toBe(false);
	expect(phone?.[0]).toBe(true);
	expect(more).toEqual([]);
	expect(desktop?.[1]).toBeGreaterThanOrEqual(13);
	expect(phone?.[1]).toBeGreaterThanOrEqual(13);
}, 30_000);
