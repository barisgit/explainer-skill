/** What `kit` prints: the listings of the kit's components and features, their documentation, and the texts to translate. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { kitLabels } from "@fig/core";
import { kitPath, leadingComment, pageFile } from "@fig/core/internal/kit.ts";
import { lookNames } from "@fig/core/internal/looks.ts";
import { clientBundle, isClientModule } from "@fig/core/internal/mdx/bundle.ts";
import {
	moduleTree,
	RECORDS_ANSWER_MODULE,
	scriptsInCode,
} from "@fig/core/internal/mdx/kit-scripts.ts";
import { MERMAID_DOC } from "@fig/core/internal/mermaid-input.ts";
import { SCHEMATIC_DOC } from "@fig/core/internal/schematic/doc.ts";
import { CLI } from "./name.ts";

/** `kit looks`: what a look is, then each look's own header. */
const LOOKS_DOC = () =>
	[
		"looks: a page's tokens, faces and restyles in one stylesheet, set in the frontmatter: a kit look by name (look: book) or",
		"the page's own file beside it (look: ./look.css); without one the page has the kit's own look. A look sets :root tokens",
		"(the colours as light-dark() pairs, --font-prose, --prose-scale, --font-display, --display-weight, --display-case,",
		"--display-tracking, --math-size), @font-face rules whose url() files pack embeds, and may restyle kit classes: it sits in",
		"@layer look, after the kit's layer and before the page's own CSS, so its rules win over the kit's and the page's win over it.",
		"Tokens the kit derives (--accent-soft, the series --c1..--c6) follow. Pick one when the subject fits; the figures make the page.",
		'Colour a word of the text as its part in the figure, so the text is the legend: <b data-tone="info">incident</b> beside a',
		"series in var(--info) or a node :::info; tones are accent, info, ok, warn and bad.",
		...lookNames().map((name) => `\n${kitHeader(`looks/${name}.css`)}`),
	].join("\n");

/** Leading comment block of a kit file, comment markers removed; its first line is the one-line description. */
function kitHeader(file: string): string {
	return leadingComment(readFileSync(kitPath(file), "utf8"))
		.slice(2, -2)
		.split("\n")
		.map((l) => l.replace(/^\s{0,3}/, ""))
		.join("\n")
		.trim();
}

/**
 * The kit's Preact components in `dir` (kit/components, or its leaves), by the name a page imports ("Chart"), each from the
 * header of its .tsx file; the modules they share live in kit/components/parts.
 */
function components(dir = "components"): { name: string; file: string; summary: string }[] {
	// A component file's header starts "Name: description"; a helper module beside them (view-body.ts) has no such line.
	return readdirSync(kitPath(dir))
		.filter((name) => name.endsWith(".tsx"))
		.sort()
		.flatMap((name) => {
			const file = `${dir}/${name}`;
			const [, component, summary = ""] = /^([A-Z]\w*): (.*)/.exec(kitHeader(file)) ?? [];
			return component ? [{ name: component, file, summary }] : [];
		});
}

/**
 * The size `kit` lists for a component: the kit scripts a page using it carries, as pack decides from the compiled code of the
 * component and the kit modules it imports, and the client bundle of its "use client" modules (Preact included), as pack
 * builds it for a page with only that component. A component that draws a Plot or a Chart (Explore) is listed with the Plot's,
 * and a "+" for the more a chart brings.
 */
async function componentSize(file: string): Promise<string> {
	const transpiler = new Bun.Transpiler({ loader: "tsx" });
	const modules = [...moduleTree(kitPath(file))];
	const sources = modules.map((path) => readFileSync(path, "utf8"));
	// A page carries the scripts of a Records row's answer only when its config asks for one, so they are not the component's.
	const scripts = new Set(
		sources
			.filter((_, i) => modules[i] !== RECORDS_ANSWER_MODULE)
			.flatMap((code) => [...scriptsInCode(transpiler.transformSync(code))]),
	);
	const either = scripts.has("plot.js") && scripts.has("charts.js");
	const files = [...scripts].filter(
		(script) => !(either && (script === "charts.js" || script === "echarts.js")),
	);
	const clients = modules.filter((_, i) => isClientModule(sources[i] ?? ""));
	// The page that carries the bundle is never written: only its directory is read, for the entry's path.
	const page = { path: join(kitPath("components"), "size.mdx"), js: "", lang: "en" };
	const island = clients.length ? Buffer.byteLength((await clientBundle(page, clients)).code) : 0;
	const size = sizeText(kitBytes(files) + island);
	return either ? size.replace(" KB", "+ KB") : size;
}

/** The bytes of kit files as a page carries them. */
const kitBytes = (files: string[]) =>
	files.reduce((sum, f) => {
		const { text, deflate = "" } = pageFile(kitPath(f));
		return sum + Buffer.byteLength(text) + deflate.length;
	}, 0);

/** A size as `kit` lists it, e.g. "16 KB". */
const sizeText = (bytes: number) => `${(bytes / 1024).toFixed(0)} KB`;

/** The size of kit files as a page carries them, e.g. "16 KB". */
const kitSize = (files: string[]) => sizeText(kitBytes(files));

/** A part of the kit other than a component: its `kit` line, the kit files a page using it carries, and its documentation. */
interface Feature {
	name: string;
	files: string[];
	/** The listing line; none when another feature's line names this one (the listing has no room for its own). */
	line?: string;
	doc: () => string;
}

/**
 * The features `kit` lists after the components, in that order, each one line long: the listing is what an author reads before
 * writing (about 17 lines), and `kit <name>` prints the rest. Pages include their scripts by themselves, so no line names a file.
 */
const FEATURES: Feature[] = [
	{
		name: "mermaid",
		files: [],
		line: "```mermaid: flowchart, state, sequence, class, ER, xychart; refs and flowchart roles :::info/ok/warn/bad. ```schematic: netlist circuits (kit schematic). Other fences: coloured code (kit code).",
		doc: () => MERMAID_DOC,
	},
	{ name: "schematic", files: [], doc: () => SCHEMATIC_DOC },
	// Helpers a Sim draws with, documented with Sim (which names it) rather than listed.
	{ name: "scene", files: [], doc: () => kitHeader("components/scene.ts") },
	{ name: "field", files: [], doc: () => kitHeader("components/field.ts") },
	{ name: "heatmap", files: [], doc: () => kitHeader("components/heatmap.ts") },
	{ name: "integrate", files: [], doc: () => kitHeader("components/integrate.ts") },
	{ name: "code.css", files: ["code.css", "code.js"], doc: () => kitHeader("code.css") },
	{ name: "viewer", files: ["viewer.css", "viewer.js"], doc: () => kitHeader("viewer.js") },
	{ name: "search", files: ["search.css", "search.js"], doc: () => kitHeader("search.js") },
	{ name: "lab.css", files: ["lab.css"], doc: () => kitHeader("lab.css") },
	{
		name: "tree-diagram.css",
		files: ["tree-diagram.css"],
		doc: () => kitHeader("tree-diagram.css"),
	},
	{ name: "display.css", files: ["display.css"], doc: () => kitHeader("display.css") },
	{ name: "layouts", files: ["layouts.css", "scrolly.js"], doc: () => kitHeader("layouts.css") },
	{ name: "looks", files: [], doc: () => LOOKS_DOC() },
	{
		name: "math.css",
		files: ["math.css"],
		line: "$x$ and $$...$$: TeX formulas drawn as MathML when you pack, no script; a formula sheet is a table of them.",
		doc: () => kitHeader("math.css"),
	},
	{
		name: "theme.css",
		files: ["theme.css", "scheme.js"],
		line: "neutral tokens, looks, layouts (kit layouts); reader tools.",
		doc: () => kitHeader("theme.css"),
	},
	{
		name: "link",
		files: ["link.js"],
		line: 'data-ref="cache" on your elements: those sharing a ref light up together.',
		doc: () => kitHeader("link.js"),
	},
	{
		name: "reply",
		files: ["reply.js"],
		line: 'data-reply="Label" on a panel of controls: their values join the reader\'s reply, with notes. Controls with ids keep their values (kit keep).',
		doc: () => kitHeader("reply.js"),
	},
	{
		name: "keep",
		files: ["keep.js"],
		doc: () => kitHeader("keep.js"),
	},
	{
		name: "page",
		files: [],
		doc: () => kitHeader("components/index.ts"),
	},
];

/**
 * Names documented with another topic: `kit Controls` prints Explore's, which Controls belongs to, `kit Term` Recall's, and a Sim
 * helper's function its module's (`kit rk4` is kit integrate).
 */
const DOCUMENTED_WITH: Record<string, string> = {
	controls: "explore",
	term: "recall",
	rk4: "integrate",
	fieldlines: "field",
	fieldat: "field",
	potential: "field",
};

/** The documentation `kit <topic>` prints: a component's (any case) or a feature's (kit:reply.js and reply.js name reply). */
export function topicDoc(topic: string): string | undefined {
	const named = topic.replace(/^kit:/, "").replace(/\.js$/, "").toLowerCase();
	const key = DOCUMENTED_WITH[named] ?? named;
	const component = [...components(), ...components(LEAVES)].find(
		(c) => c.name.toLowerCase() === key,
	);
	if (component) {
		return kitHeader(component.file);
	}
	return FEATURES.find((f) => f.name === key || f.name === `${key}.css`)?.doc();
}

/**
 * What `kit labels` prints: the frontmatter `labels` key with every text the kit scripts add, in English and grouped by script,
 * so an author translates the values and pastes the block whole into a page's frontmatter. Values are JSON strings, which YAML
 * reads as they are, so a colon or quote in a translation needs no thought.
 */
export function labelsBlock(): string {
	// A key two files share (expandAll) is written once, under the first: YAML takes each key once.
	const written = new Set<string>();
	return [
		"labels:",
		...kitLabels().flatMap(({ file, labels }) => {
			const lines = Object.entries(labels)
				.filter(([key]) => !written.has(key) && written.add(key))
				.map(([key, text]) => `  ${key}: ${JSON.stringify(text)}`);
			return lines.length ? [`  # kit ${file}`, ...lines] : [];
		}),
	].join("\n");
}

/** The leaves: the small components the others are built from, listed apart (kit leaves) so authors reach for those first. */
const LEAVES = "components/leaves";

/** A listing line: name, the size a page using it carries, and what it is. */
const line = (name: string, size: string, text: string, width = 9) =>
	`${name.padEnd(width)} ${size.padStart(6)}  ${text}`;

/** One listing line per component in `dir`. */
const componentLines = (dir?: string) => {
	const found = components(dir);
	const width = Math.max(9, ...found.map((c) => c.name.length));
	return Promise.all(
		found.map(async (c) => line(c.name, await componentSize(c.file), c.summary, width)),
	);
};

/** What `kit` prints: one line per component and feature, and how to read one. */
export async function kitListing(): Promise<string> {
	return [
		'An .mdx page imports from "kit" (import { Chart } from "kit"); pack adds the theme and scripts. kit page: frontmatter, layout, tables, "use client" components, typechecking.',
		...(await componentLines()),
		...FEATURES.filter((f) => f.line).map((f) =>
			line(f.name, f.files.length ? kitSize(f.files) : "", f.line ?? ""),
		),
		`Read one: ${CLI} kit <name>. Smaller parts: kit leaves. English texts to translate: kit labels.`,
	].join("\n");
}

/** What `kit leaves` prints: one line per leaf, in the listing's format. */
export async function leavesListing(): Promise<string> {
	return [
		'Leaves: the parts the components are built from, for MDX or your own "use client" components (import { Slider } from "kit"). They write the kit\'s markup, so keep, reply and check work.',
		...(await componentLines(LEAVES)),
		`Read one: ${CLI} kit <name>.`,
	].join("\n");
}

/** The worked examples, kept with the skill's text; found from this file, so from any working directory. */
const EXAMPLES_DIR = join(import.meta.dir, "../../../skills/explainer/example");
const EXAMPLES = [
	{
		name: "decision",
		file: "page.mdx",
		summary: "one or two baristas: a slider over a model, a stepped formula, options compared",
	},
	{
		name: "tour",
		file: "tour/page.mdx",
		summary: "a system in four parts: the map, one walkthrough, a view for each part",
	},
];

/** What `kit example` prints: the worked examples and how to read one. */
export function exampleListing(): string {
	return [
		"Worked examples: whole pages to read for technique, not templates to copy.",
		...EXAMPLES.map(({ name, summary }) => `${name.padEnd(9)} ${summary}`),
		`Print one: ${CLI} kit example decision`,
	].join("\n");
}

/** What `kit example <name>` prints: the example's page.mdx under a note on what it is for; undefined when there is none. */
export function exampleDoc(name: string): string | undefined {
	const example = EXAMPLES.find((e) => e.name === name.toLowerCase());
	const path = example && join(EXAMPLES_DIR, example.file);
	if (!path || !existsSync(path)) {
		return undefined;
	}
	return `{/* Worked example "${example.name}", for technique, not a template to copy. The files it imports are beside it: ${path} */}\n\n${readFileSync(path, "utf8").trimEnd()}`;
}
