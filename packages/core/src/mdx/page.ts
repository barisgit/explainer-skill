import { readFileSync, realpathSync } from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";
import { endpointMeta } from "@fig/embed";
import type { Island, IslandData } from "../../kit/islands/server.ts";
import { embedAttributes, embedBody, type PackOptions } from "../embed-mode.ts";
import { safeScript } from "../escape.ts";
import { idUses, recordIdProblems } from "../ids.ts";
import { type InlineBuild, inlinePage } from "../inline.ts";
import { PackError } from "../pack-error.ts";
import { type FileRead, pathSpec } from "../page-files.ts";
import { KIT_DIR, shownPath } from "../paths.ts";
import { clientRecallProblems } from "../recalls.ts";
import type { PlacedRecord } from "../ref-states.ts";
import { type CompiledPage, clientBundle, clientScan, prerender } from "./bundle.ts";
import { CLIENT_LOAD_FIX, clientLoads } from "./client-loads.ts";
import { holdsFence } from "./code.ts";
import { capitalHeadings, compileMdx, type Frontmatter, frontmatterWarnings } from "./compile.ts";
import { onHeadingText, plainHeadings } from "./heading-text.ts";
import {
	AFTER_ISLANDS,
	BEFORE_ISLANDS,
	CLIENT_DOCUMENT_TAG,
	clientQuestionNote,
	holdsLab,
	holdsTree,
	type KitScript,
	scriptsInCode,
	scriptsInHtml,
	usesRecords,
} from "./kit-scripts.ts";
import { holdsLayout } from "./layouts.ts";
import { holdsMath } from "./math.ts";
import { nameFromHeadings, recordHeadingProblems } from "./question-heading.ts";
import { recordTexts } from "./record-text.ts";

/** Island markers, and the element a rendered View is wrapped in (VIEW_MARKER in kit/components/view.tsx) so pack can move it. */
const VIEW = /<!--island:\d+-->|<!--\/island-->|<explainer-view>|<\/explainer-view>/g;

/** How an island marker changes the depth of islands: a start opens one, an end closes one. */
const islandStep = (marker: string) => (marker === "<!--/island-->" ? -1 : 1);

const nestedView = (file: string, inside: string) =>
	new PackError(
		`${file}: a View is inside ${inside}; put it in the page or a static component, and put client components inside the View instead`,
	);

/**
 * The page's HTML with every view moved, in page order, after the overview, wherever the page rendered it, as views.js expects
 * (it hides [data-overview] while a view shows). A View inside a View or inside a client component is a PackError: the first
 * would be cut in two, and the second would leave the island's DOM out of step with its component.
 */
function hoistViews(html: string, file: string): string {
	const views: string[] = [];
	let rest = "";
	let at = 0;
	let open: number | undefined;
	// Islands nest: a kit Chart in another island's slot is an island of its own.
	let islands = 0;
	for (const { 0: token, index } of html.matchAll(VIEW)) {
		if (token.startsWith("<!--")) {
			islands += islandStep(token);
		} else if (token === "<explainer-view>") {
			if (open !== undefined || islands > 0) {
				throw nestedView(file, islands > 0 ? "a client component" : "another View");
			}
			rest += html.slice(at, index);
			open = index + token.length;
		} else if (open !== undefined) {
			views.push(html.slice(open, index));
			at = index + token.length;
			open = undefined;
		}
	}
	return rest + html.slice(at) + views.join("");
}

const escapeHtml = (text: string) =>
	text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
/** JSON for an inline script: `<` escaped, so no `</script>` or `<!--` can occur in it. */
const scriptJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");
/** Data a script of the page reads. */
const dataScript = (id: string, value: unknown) =>
	`<script type="application/json" id="${id}">${scriptJson(value)}</script>`;

/**
 * Questions that would mix up the reader's answers: one option name in two questions (data-reply or self-check fieldsets),
 * whose radios would form one group. Two Questions of one name with a value in common also repeat an option id (`name-value`),
 * which pack refuses on any page (ids.ts). Controls a client component renders later are not seen.
 */
async function answerClashes(html: string): Promise<string[]> {
	const groups = new Map<string, Set<number>>();
	const total = new Map<string, number>();
	const insideCount = new Map<string, number>();
	let fieldsets = 0;
	await new HTMLRewriter()
		.on("input[type=radio][name]", {
			element(el) {
				const name = el.getAttribute("name") ?? "";
				total.set(name, (total.get(name) ?? 0) + 1);
			},
		})
		.on("fieldset[data-reply], fieldset.self-check", { element: () => void fieldsets++ })
		.on("fieldset[data-reply] input[name], fieldset.self-check input[name]", {
			element(el) {
				const name = el.getAttribute("name") ?? "";
				groups.set(name, (groups.get(name) ?? new Set()).add(fieldsets));
				if (el.getAttribute("type") === "radio") {
					insideCount.set(name, (insideCount.get(name) ?? 0) + 1);
				}
			},
		})
		.transform(new Response(html))
		.text();
	return [...groups].flatMap(([name, inside]) => [
		...(inside.size > 1
			? [
					`${inside.size} questions use the name "${name}", so their options would form one group: give each Question its own name`,
				]
			: []),
		...((insideCount.get(name) ?? 0) > 0 && (total.get(name) ?? 0) > (insideCount.get(name) ?? 0)
			? [
					`<Question name="${name}"> shares name="${name}" with an input name="${name}" outside the Question (an Explore choice uses its control id as its name); give the Question or the control another name/id so their radio groups stay separate`,
				]
			: []),
	]);
}

/** A Records block as the prerendered page shows it: its id, and the View names its row links open. */
interface RecordsBlockUse {
	id: string;
	links: Set<string>;
}

/** Each record a filled View drew at pack time, with the hash that opens it (its id escaped as View escapes it) as its place. */
const filledRecords = (islands: Island[]): PlacedRecord[] =>
	islands.flatMap(({ view, drawn = {} }) =>
		Object.entries(drawn).map(([param, record]) => ({
			place: `#${view}/${param.replace(/[%?#]/g, encodeURIComponent)}`,
			record,
		})),
	);

/** The names of the page's Views, static and filled: each `data-view` before its first "/". */
async function viewNames(html: string): Promise<Set<string>> {
	const views = new Set<string>();
	await new HTMLRewriter()
		.on("[data-view]", {
			element: (el) => void views.add((el.getAttribute("data-view") ?? "").split("/")[0] ?? ""),
		})
		.transform(new Response(html))
		.text();
	return views;
}

/** The Records blocks in `html`: `div.records[id]` and the View names its `#name/id` row links open. */
async function recordsBlocks(html: string): Promise<RecordsBlockUse[]> {
	const blocks: RecordsBlockUse[] = [];
	let block: RecordsBlockUse | null = null;
	await new HTMLRewriter()
		.on("div.records[id]", {
			element(el) {
				const found: RecordsBlockUse = { id: el.getAttribute("id") ?? "", links: new Set() };
				blocks.push(found);
				block = found;
				el.onEndTag(() => {
					block = null;
				});
			},
		})
		.on("div.records a[href^='#']", {
			element(el) {
				const [name = "", ...param] = (el.getAttribute("href") ?? "").slice(1).split("/");
				if (param.length) {
					block?.links.add(name);
				}
			},
		})
		.transform(new Response(html))
		.text();
	return blocks;
}

/**
 * What breaks between the Records blocks and the Views of the page, which only the whole page shows: a block's `link` that
 * names no View (its rows would open nothing), and a block id that is also a View's name (the router would take the block's
 * hash, #plan?view=table, as that View's route). Checks the blocks of the prerendered page and of every record a filled View
 * drew, naming the record (`records "subs" in #part/c`); the View names come from the page alone, since a record holds none.
 */
async function recordsLinkProblems(html: string, islands: Island[]): Promise<string[]> {
	const views = await viewNames(html);
	const known = views.size
		? `the page's Views are ${[...views].join(", ")}`
		: "the page has no View";
	const places = [{ place: "", record: html }, ...filledRecords(islands)];
	const found = await Promise.all(
		places.map(async ({ place, record }) => ({
			block: place ? ` in ${place}` : "",
			blocks: await recordsBlocks(record),
		})),
	);
	return found.flatMap(({ block, blocks }) =>
		blocks.flatMap(({ id, links }) => [
			...[...links]
				.filter((name) => !views.has(name))
				.map(
					(name) =>
						`records "${id}"${block}: link "${name}" names no View, so its rows open nothing (${known}); write one of those, or add <View name="${name}" records={...} render={...} />`,
				),
			...(views.has(id)
				? [
						`records "${id}"${block}: its id is also a View's name, so its hash (#${id}?view=table) would open that View; give the block or the View another name`,
					]
				: []),
		]),
	);
}

/** What is wrong in the filled Views' records: a legendless Question, and the ids each repeats while open, in itself or beside the page's own `html` (ids.ts). */
async function recordProblems(html: string, islands: Island[]): Promise<string[]> {
	const filled = filledRecords(islands);
	if (!filled.length) {
		return [];
	}
	const page = await idUses(html);
	return [
		...filled.flatMap(({ place, record }) => recordHeadingProblems(record, place)),
		...(
			await Promise.all(filled.map(({ place, record }) => recordIdProblems(page, record, place)))
		).flat(),
	];
}

/** The islands as the page carries them for kit/islands/client.ts, each module named by its index in `modules`. */
const islandData = (islands: Island[], modules: string[]): IslandData[] =>
	islands.map(({ module, name, props, refs, place, view }) => ({
		m: modules.indexOf(module),
		e: name,
		p: props,
		...(refs ? { r: refs.map((ref) => [ref.path, modules.indexOf(ref.module), ref.name]) } : {}),
		...(place === undefined ? {} : { s: place }),
		...(view === undefined ? {} : { v: view }),
	}));

/**
 * The markup a page carries, for choosing its kit files: its prerendered `html`, and what its islands' props hold as text, which
 * the browser puts in the page later (the other frames of an Explore that pack computed).
 */
function carriedMarkup(html: string, islands: Island[]): string {
	const markup = [html];
	const walk = (value: unknown) => {
		if (typeof value === "string" && value.includes("<")) {
			markup.push(value);
		} else if (value !== null && typeof value === "object") {
			Object.values(value).forEach(walk);
		}
	};
	islands.forEach(({ props }) => {
		walk(props);
	});
	return markup.join("\n");
}

/**
 * The endpoint slot (protocol.ts) of a page that carries reply.js: the meta Send reads, naming the frontmatter replyTo or empty,
 * which a server fills when it serves the page.
 */
const replyMeta = ({ replyTo }: Frontmatter, needed: Set<KitScript>) =>
	needed.has("reply.js") ? [endpointMeta(replyTo ?? "")] : [];

/**
 * The kit scripts the page needs: for the markup it carries (`html`, carriedMarkup's), the markup its client code (`scan`,
 * bundle.ts's clientScan) can write later, reader notes unless disabled, replyTo, explicit navigation, and search where a page
 * has navigation or Views.
 */
async function kitScripts(
	html: string,
	scan: string,
	front: Frontmatter,
	{ embed, inline }: PackOptions,
) {
	const needed = new Set<KitScript>([
		...(await scriptsInHtml(html)),
		...scriptsInCode(scan),
		...(holdsFence(html, scan) ? (["code.js"] as const) : []),
		...(front.reply || front.replyTo ? (["keep.js", "reply.js"] as const) : []),
		...(front.navigation === "tabs" ? (["tabs.js", "views.js"] as const) : []),
		...(front.navigation === "sidebar" ? (["views.js"] as const) : []),
		...(embed ? (["embed.js"] as const) : []),
	]);
	// The browser's find reaches all of a page without navigation or Views, but in some browsers its closed folds.
	if (
		!inline &&
		(front.navigation === "tabs" || front.navigation === "sidebar" || (await viewNames(html)).size)
	) {
		needed.add("search.js");
	}
	// Default notes alone must not opt unrelated controls into Keep.
	const notesOnly = front.reply === undefined && !needed.has("keep.js");
	if (front.reply === undefined) {
		needed.add("keep.js").add("reply.js");
	}
	return { needed, notesOnly };
}

/** The page's title: the frontmatter's, else the text of its `#` as it rendered, else the file's name. */
async function pageTitle(front: Frontmatter, html: string, path: string): Promise<string> {
	let title = front.title;
	if (title === undefined) {
		await onHeadingText(new HTMLRewriter(), "[data-overview] > .masthead > h1", (text) => {
			title ??= text;
		})
			.transform(new Response(html))
			.text();
	}
	return title || basename(path, extname(path));
}

/** The kit's stylesheets a page links, in cascade order: the theme, then what its frontmatter and its markup (as for kitScripts) ask for. */
function kitStyles(
	front: Frontmatter,
	html: string,
	scan: string,
	needed: Set<KitScript>,
): string[] {
	const names = [
		"theme",
		...(front.navigation === "tabs" ? ["tabs"] : []),
		...(front.display ? ["display"] : []),
		...(holdsMath(html, scan) ? ["math"] : []),
		...(needed.has("code.js") ? ["code"] : []),
		...(needed.has("viewer.js") ? ["viewer"] : []),
		...(needed.has("search.js") ? ["search"] : []),
		...(holdsLayout(html, scan) ? ["layouts"] : []),
		...(holdsLab(html, scan) ? ["lab"] : []),
		...(holdsTree(html, scan) ? ["tree-diagram"] : []),
		...(needed.has("embed.js") ? ["embed"] : []),
	];
	// The look links after the kit's sheets and is read into @layer look (pack.ts), so its rules come after the kit's.
	return [
		...names.map((name) => `<link rel="stylesheet" href="kit:${name}.css">`),
		...(front.look ? [`<link rel="stylesheet" href="${escapeHtml(front.look)}" data-look>`] : []),
	];
}

/**
 * An app that shows the page may put its own sheet first in the head (T3 Code sets --muted, --accent and html's font size there),
 * and unlayered, it beats the kit's layers. This comes after it and hands the kit's tokens, html's box and the focus ring back to the layers; the
 * page's own CSS, later still, wins over both. The app's color-scheme stays, unless the page or its reader chose one.
 */
function hostReset(): string {
	const base = readFileSync(join(KIT_DIR, "parts", "theme", "01-base.css"), "utf8");
	const tokens = new Set(base.match(/^\s*--[a-z][\w-]*(?=:)/gm)?.map((name) => name.trim()));
	return `<style>:root { ${[...tokens].map((name) => `${name}: revert-layer;`).join(" ")} }
:root:where([data-scheme]) { color-scheme: revert-layer; }
html { padding: revert-layer; background: revert-layer; font-size: revert-layer; }
:where(:focus-visible) { outline: revert-layer; }</style>`;
}

/** The look as a reference of the page's: a kit look by its bare name, the page's own file by its path. */
const lookRead = ({ look, lookName = "" }: Frontmatter): FileRead[] =>
	look ? [{ spec: lookName.endsWith(".css") ? pathSpec(lookName) : lookName, to: look }] : [];

/** Bundle the modules the page can run and check the markup they can write later. */
async function clientFor(
	compiled: CompiledPage,
	html: string,
	islands: Island[],
	options: PackOptions,
) {
	// The client modules the islands are from, and those whose exported functions their props hold.
	const modules = [
		...new Set(
			islands.flatMap((island) => [island.module, ...(island.refs ?? []).map((ref) => ref.module)]),
		),
	];
	const [bundle, scan] =
		islands.length || options.inline
			? await Promise.all([
					clientBundle(compiled, modules, options.inline),
					islands.length ? clientScan(compiled, modules) : "",
				])
			: [{ code: "", css: [] }, ""];
	if (options.inline && (usesRecords(scan) || /["']data-view["']\s*:/.test(scan))) {
		throw new PackError("inline lessons do not support Records or Views; use an iframe");
	}
	if (options.inline && CLIENT_DOCUMENT_TAG.test(scan)) {
		throw new PackError(
			"inline lessons cannot mount style or script tags: import CSS or use a client effect",
		);
	}
	const loads = await clientLoads(scan, islands);
	if (loads.length) {
		throw new PackError(`${loads.map((load) => `- ${load}`).join("\n")}\n${CLIENT_LOAD_FIX}`);
	}
	const repeated = [...clientRecallProblems(scan), ...(await recordProblems(html, islands))];
	if (repeated.length) {
		throw new PackError(repeated.map((problem) => `- ${problem}`).join("\n"));
	}
	return { modules, bundle, scan };
}

/**
 * The HTML page an .mdx file becomes, ready for pack's HTML pass (inlining, load checks): the MDX is compiled and prerendered
 * with Preact, its Mermaid blocks drawn by `drawDiagrams` (so diagram parts count when the kit scripts are chosen), then written
 * into the page shell with kit:display.css and its look (in @layer look) when its frontmatter asks for them, kit:math.css when it or its client code holds math, kit:code.css when either holds a code fence, kit:layouts.css when either uses one of its layouts, kit:lab.css when either holds a lab Sim, kit:tree-diagram.css when either draws a TreeDiagram, the stylesheets its modules import, the islands' props and client
 * bundle, kitLabels and the kit scripts it needs, with `<html data-scheme>` for a frontmatter default and `<main
 * data-asks-reply>` for reply: true, which keeps reply.js's bar on a page with no reply question, and the author's choice of navigation. Every error the author can fix is a PackError;
 * `records` are the filled Views' records drawn at pack time, which pack checks the refs their controls name against;
 * `warnings` are what pack prints about the frontmatter (frontmatterWarnings), the page's parts and the figures it drew;
 * `reads` are the references its modules, parts and frontmatter make to files. With `options.embed` the page carries embed.js and
 * embed.css, for a host's iframe.
 */
export async function mdxPage(
	file: string,
	drawDiagrams: (html: string) => Promise<string>,
	options: PackOptions = {},
): Promise<{
	inline?: InlineBuild;
	html: string;
	records: PlacedRecord[];
	warnings: string[];
	reads: FileRead[];
}> {
	// The bundler loads modules by their real path (/tmp is /private/tmp on macOS), and the page is recognised by it.
	const path = realpathSync(file);
	const page = await compileMdx(path, true);
	const compiled = {
		path,
		js: page.js,
		lang: page.front.lang,
		capitals: capitalHeadings(page.front),
		...(page.front.look ? { look: page.front.look } : {}),
	};
	const prerendered = await prerender(compiled, page.front.labels);
	const named = await nameFromHeadings(prerendered.html);
	const clashes = [
		...named.problems,
		...(await answerClashes(named.html)),
		...(await recordsLinkProblems(named.html, prerendered.islands)),
	];
	if (clashes.length) {
		throw new PackError(clashes.map((clash) => `${shownPath(path)}: ${clash}`).join("\n"));
	}
	const html = await plainHeadings(await drawDiagrams(named.html));
	const islands = prerendered.islands;
	const records = filledRecords(islands);
	const { modules, bundle, scan } = await clientFor(compiled, html, islands, options);
	const carried = carriedMarkup(html, islands);
	const { needed, notesOnly } = await kitScripts(carried, scan, page.front, options);
	const kit = (names: KitScript[]) =>
		names.filter((name) => needed.has(name)).map((name) => `<script src="kit:${name}"></script>`);
	const dir = dirname(path);
	// The prerender loads the client modules too; the browser's build adds only what a package resolves to in a browser alone.
	const links = [...new Set([...prerendered.css, ...bundle.css])].map(
		(file) => `<link rel="stylesheet" href="${escapeHtml(relative(dir, file))}" data-imported>`,
	);
	const meta = {
		records,
		reads: [...prerendered.reads, ...page.reads, ...lookRead(page.front)],
		warnings: [...frontmatterWarnings(page.front), ...page.warnings, ...prerendered.warnings],
	};
	const styles = [...kitStyles(page.front, carried, scan, needed), ...links];
	if (options.inline) {
		return {
			...meta,
			...(await inlinePage(page.front, html, styles, meta.warnings, clientQuestionNote(scan), {
				needed,
				code: bundle.code,
				islands: islandData(islands, modules),
			})),
		};
	}
	const title = await pageTitle(page.front, html, path);
	const scheme = page.front.scheme ? ` data-scheme="${page.front.scheme}"` : "";
	const asks =
		page.front.reply === false ? " data-no-notes" : page.front.reply ? " data-asks-reply" : "";
	const navigation = page.front.navigation ? ` data-navigation="${page.front.navigation}"` : "";
	const body = await embedBody(hoistViews(html, shownPath(path)), options);
	const shell = [
		"<!doctype html>",
		`<html lang="${escapeHtml(page.front.lang)}"${scheme}${embedAttributes(options)}>`,
		"<head>",
		'<meta charset="utf-8">',
		'<meta name="viewport" content="width=device-width, initial-scale=1">',
		...replyMeta(page.front, needed),
		`<title>${escapeHtml(title)}</title>`,
		'<script src="kit:scheme.js"></script>',
		hostReset(),
		...styles,
		"</head>",
		"<body>",
		`<main class="page"${asks}${navigation}${notesOnly ? " data-notes-only" : ""}>${body}</main>`,
		...(islands.length ? [dataScript("explainer-islands", islandData(islands, modules))] : []),
		...(records.length ? [dataScript("explainer-search", await recordTexts(records))] : []),
		...(page.front.labels
			? [`<script>var kitLabels = ${scriptJson(page.front.labels)};</script>`]
			: []),
		...kit(BEFORE_ISLANDS),
		...(bundle.code ? [`<script>${safeScript(bundle.code)}</script>`] : []),
		...kit(AFTER_ISLANDS),
		"</body>",
		"</html>",
		"",
	];
	return { ...meta, html: shell.join("\n") };
}
