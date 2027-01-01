/**
 * Which kit scripts an .mdx page needs, from one table of the markup each script reads. A page needs a script when it carries
 * that markup (page.ts, carriedMarkup), or when its client code can write it later: the code is searched for the same markup as
 * it appears in compiled JSX and DOM calls (`"data-reply"`, `dataset.reply`, `Charts.make`). The kit components are markup
 * generators, so their code holds the markers too and needs no list of its own; a new attribute a kit script reads needs a row.
 * Question and Records are the exceptions: which markup they write depends on their props (a self-check, chosen or written,
 * writes no data-reply; a Records block writes answers only with a `reply`), so the client code is scanned with them left as
 * imports, and their calls decide. Markup a client component
 * builds from computed names (`"data-" + kind`) is not found.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { KIT_DIR } from "../paths.ts";

/** A kit script's file name as pages reference it. */
export type KitScript =
	| "echarts.js"
	| "charts.js"
	| "plot.js"
	| "tabs.js"
	| "views.js"
	| "search.js"
	| "steps.js"
	| "scrolly.js"
	| "code.js"
	| "viewer.js"
	| "link.js"
	| "recall.js"
	| "keep.js"
	| "reply.js"
	| "embed.js";

/** A string literal in compiled code, in any quotes. */
const literal = (text: string) => `["'\`]${text}["'\`]`;

/** Whether compiled code matches `pattern` anywhere. */
const matches = (pattern: RegExp) => (code: string) => pattern.test(code);

/** The bracket that closes each opening one. */
const CLOSING: Record<string, string> = { "{": "}", "[": "]", "(": ")" };

/** The index of the quote that closes the string literal opening at `code[start]`. */
function stringEnd(code: string, start: number): number {
	let i = start + 1;
	while (i < code.length && code[i] !== code[start]) {
		i += code[i] === "\\" ? 2 : 1;
	}
	return i;
}

/** A property name as compiled code writes it, minified or not (`id`, `"data-x"`, or `...` for a spread), and its colon. */
const KEY = /\s*(\.\.\.|[\w$]+|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')(\s*:)?\s*/y;

/**
 * The properties at the top level of the object literal that opens at `code[start]`, in compiled code, minified or not, each
 * with the index its value starts at: `id: x` and the shorthand `id` give "id" (a shorthand's value is its name), `"data-x": y`
 * gives "data-x", and a spread gives "...". Strings, template literals and brackets inside a value are skipped whole, so
 * `style: { width: 3 }` or a handler's body before `id` do not end the object early. A regular expression literal holding a
 * quote or bracket would mislead it; compiled props rarely hold one.
 */
function objectProps(code: string, start: number): Map<string, number> {
	const props = new Map<string, number>();
	// The closers of the brackets open at i; "`" while i is in a template literal's text.
	const open: string[] = [];
	for (let i = start; i < code.length; i++) {
		const nextKey = i === start || (open.length === 1 && code[i] === ",");
		i = open.at(-1) === "`" ? templateStep(code, i, open) : codeStep(code, i, open);
		if (open.length === 0) {
			break;
		}
		const prop = nextKey && propAt(code, i + 1);
		if (prop) {
			props.set(...prop);
		}
	}
	return props;
}

/** The property that starts at `code[i]` (after spaces), if one does: its name without quotes, and where its value starts. */
function propAt(code: string, i: number): [string, number] | undefined {
	KEY.lastIndex = i;
	const found = KEY.exec(code);
	const [text, written, colon] = found ?? [];
	if (!(found && text && written)) {
		return undefined;
	}
	const name = /^["']/.test(written) ? written.slice(1, -1) : written;
	const named = written !== "..." && !colon;
	return [name, named ? found.index + text.indexOf(written) : KEY.lastIndex];
}

/** Reads `code[i]` in a template literal's text, tracking `open`; returns the last index read (an escape reads two). */
function templateStep(code: string, i: number, open: string[]): number {
	const c = code[i];
	if (c === "`") {
		open.pop();
	} else if (c === "$" && code[i + 1] === "{") {
		open.push("}");
		return i + 1;
	}
	return c === "\\" ? i + 1 : i;
}

/** Reads `code[i]` in code, tracking `open`; returns the last index read (a string literal is read whole). */
function codeStep(code: string, i: number, open: string[]): number {
	const c = code[i] ?? "";
	if (c === '"' || c === "'") {
		return stringEnd(code, i);
	}
	if (c === "`" || CLOSING[c]) {
		open.push(CLOSING[c] ?? "`");
	} else if (c === open.at(-1)) {
		open.pop();
	}
	return i;
}

/**
 * Whether compiled code makes a form control that has, or may have, an id: jsx("input", { type: "range", id }), or one whose
 * props spread an object in (`<input {...props} />`). Props passed as one variable, h("input", props), are not found: the same
 * shape is addEventListener("input", handler).
 */
function controlWithId(code: string): boolean {
	for (const made of code.matchAll(/["'`](?:input|select|textarea)["'`],\s*\{/g)) {
		const props = objectProps(code, made.index + made[0].length - 1);
		if (props.has("id") || props.has("...")) {
			return true;
		}
	}
	return false;
}

/** What each script reads: as a selector over the HTML, and as a test of compiled code. */
const MARKERS: { html: string; code: (code: string) => boolean; scripts: KitScript[] }[] = [
	{
		html: ".chart:not(.plot)",
		code: matches(/\bCharts\.make\b/),
		scripts: ["echarts.js", "charts.js"],
	},
	{ html: ".plot", code: matches(/\bPlot\.make\b/), scripts: ["plot.js"] },
	{
		html: ".chart, .plot, .mermaid, .schematic, .tree-diagram, img",
		code: matches(
			/\b(?:Charts|Plot)\.make\b|["'`](?:tree-diagram|mermaid|schematic)["'`]|\(\s*["'`]img["'`]/,
		),
		scripts: ["viewer.js"],
	},
	{
		html: "[data-view], details",
		code: matches(
			new RegExp(
				`${literal("data-view")}|${literal("details")}|\\bdataset\\.view\\b|\\bViews\\.(?:local|setLocal)\\b`,
			),
		),
		scripts: ["views.js"],
	},
	{
		html: "[data-stepper]",
		code: matches(
			new RegExp(`${literal("data-stepper")}|\\bdataset\\.stepper\\b|\\bSteps\\.refresh\\b`),
		),
		scripts: ["steps.js"],
	},
	{
		html: ".scrolly > [data-stepper]",
		code: matches(/["'`][^"'`]*\bscrolly\b/),
		scripts: ["steps.js", "scrolly.js"],
	},
	{
		html: "[data-ref]",
		code: matches(new RegExp(`${literal("data-ref")}|\\bdataset\\.ref\\b`)),
		scripts: ["link.js"],
	},
	{
		html: "button[data-recall]",
		code: matches(new RegExp(literal("data-recall"))),
		scripts: ["recall.js"],
	},
	{ html: "input[id], select[id], textarea[id]", code: controlWithId, scripts: ["keep.js"] },
	{
		html: "[data-reply]",
		code: matches(new RegExp(`${literal("data-reply")}|\\bdataset\\.reply\\b`)),
		scripts: ["keep.js", "reply.js"],
	},
];

/**
 * The order the kit scripts run in. Libraries the client components call (Charts.make, Plot.make) load before the islands
 * hydrate; scripts that read and wire the page's DOM (views, steps, link, recall, keep, reply) load after, so they reach the markup Preact
 * owns. reply.js drives keep.js, so keep.js comes first. embed.js, which only an embedded page has (page.ts), reads what the others wrote.
 */
export const BEFORE_ISLANDS: KitScript[] = ["echarts.js", "charts.js", "plot.js"];
export const AFTER_ISLANDS: KitScript[] = [
	"tabs.js",
	"views.js",
	"search.js",
	"steps.js",
	"scrolly.js",
	"code.js",
	"viewer.js",
	"link.js",
	"recall.js",
	"keep.js",
	"reply.js",
	"embed.js",
];

/** The kit modules whose markup depends on their props, and the imports bundle.ts's clientScan leaves in their place. */
export const QUESTION_MODULE = join(KIT_DIR, "components", "question.tsx");
export const QUESTION_IMPORT = "kit-question";
export const RECORDS_MODULE = join(KIT_DIR, "components", "records.tsx");
export const RECORDS_IMPORT = "kit-records";

/** The kit scripts compiled JavaScript (a client scan, a transpiled component) can need for the markup it writes. */
export function scriptsInCode(code: string): Set<KitScript> {
	return new Set([
		...MARKERS.filter((marker) => marker.code(code)).flatMap((m) => m.scripts),
		...questionScripts(code),
		...recordsScripts(code),
	]);
}

/**
 * The calls of the kit component the scan left as `import { exported } from "module"`: the code without the import, the name the
 * bundler gave the import (renamed when the client code has one of its own), and where each use of the name starts. Null when
 * the code does not import it or never uses it.
 */
function usesOf(
	code: string,
	module: string,
	exported: string,
): { rest: string; name: string; uses: number[] } | null {
	const imported = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*"${module}";?`).exec(code);
	if (!imported) {
		return null;
	}
	const name =
		new RegExp(`\\b${exported}\\s+as\\s+([\\w$]+)`).exec(imported[1] ?? "")?.[1] ?? exported;
	const rest = code.slice(0, imported.index) + code.slice(imported.index + imported[0].length);
	const uses = [
		...rest.matchAll(new RegExp(`(?<![\\w$.])${name.replaceAll("$", "\\$")}(?![\\w$])`, "g")),
	].map((use) => use.index);
	return uses.length ? { rest, name, uses } : null;
}

/**
 * The kit scripts the Questions in a client scan need. A self-check called with no spread and a literal answer, or
 * no options and literal children, needs keep.js alone; any other use
 * of Question (other props, or the component passed on) needs what Question's own code does. A guess on the safe side brings
 * reply.js, whose bar and Clear wait until the page has a reply question or a note (keep.js clears answers until then).
 */
function questionScripts(code: string): KitScript[] {
	const found = usesOf(code, QUESTION_IMPORT, "Question");
	if (!found) {
		return [];
	}
	const { rest, name, uses } = found;
	return uses.every((use) => selfCheckCall(rest, use, use + name.length))
		? ["keep.js"]
		: [...questionCodeScripts()];
}

/** Where a call's first argument ends and an object literal second one opens: `jsx(Question, {`. */
const OBJECT_ARGUMENT = /\s*,\s*\{/y;

/** A JSX element as the bundler writes one: a call it marks pure, up to the call's opening parenthesis. */
const ELEMENT_CALL = /\/\* @__PURE__ \*\/\s*[\w$.]+\(/y;
/** Match a JSX tag, not a call such as pick("style", options). */
export const CLIENT_DOCUMENT_TAG = new RegExp(
	`${ELEMENT_CALL.source}\\s*["'](?:style|script)["']\\s*,`,
);
/** What follows a property's value: the next property or the end of the object. */
const VALUE_END = /\s*[,}]/y;
/** A numeric answer as the bundler writes a number literal. */
const NUMBER_ANSWER = /-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?\s*[,}]/iy;

/** The index of the bracket that closes the one opening at `code[start]`, strings and template literals inside skipped. */
function closingBracket(code: string, start: number): number {
	const open: string[] = [];
	for (let i = start; i < code.length; i++) {
		i = open.at(-1) === "`" ? templateStep(code, i, open) : codeStep(code, i, open);
		if (open.length === 0) {
			return i;
		}
	}
	return code.length;
}

/** Where the literal that starts at `code[index]` ends (past its last character), or -1 when no literal starts there. */
function literalEnd(code: string, index: number): number {
	const c = code[index];
	if (c === '"' || c === "'") {
		return stringEnd(code, index) + 1;
	}
	if (c === "`" || c === "[") {
		return closingBracket(code, index) + 1;
	}
	ELEMENT_CALL.lastIndex = index;
	return ELEMENT_CALL.test(code) ? closingBracket(code, ELEMENT_CALL.lastIndex - 1) + 1 : -1;
}

/**
 * Whether the property value at `code[index]` is never undefined: the whole value is one string, list or JSX element. Anything
 * else may be, even when it starts as one (`["a"][i]`, `"ab"[i]`, `open && "x"`), and then Question's own scripts come too.
 */
function literalAt(code: string, index: number | undefined): boolean {
	const end = index === undefined ? -1 : literalEnd(code, index);
	if (end < 0) {
		return false;
	}
	VALUE_END.lastIndex = end;
	return VALUE_END.test(code);
}

/**
 * The props of the call at `code[start, end)`, a jsx(Component, { ... }) with the object written out; null for any other use of
 * the name (passed on, called with props held in a variable).
 */
function callProps(code: string, start: number, end: number): Map<string, number> | null {
	OBJECT_ARGUMENT.lastIndex = end;
	if (!(/\(\s*$/.test(code.slice(Math.max(0, start - 20), start)) && OBJECT_ARGUMENT.test(code))) {
		return null;
	}
	return objectProps(code, OBJECT_ARGUMENT.lastIndex - 1);
}

/**
 * Whether the use of Question at `code[start, end)` is a call that writes a self-check: jsx(Question, { options, answer: "b" }),
 * or a written answer with its model answer inside, jsx(Question, { name, legend, children: jsx("p", ...) }).
 */
function selfCheckCall(code: string, start: number, end: number): boolean {
	const props = callProps(code, start, end);
	if (!props || props.has("...")) {
		return false;
	}
	const answer = props.get("answer");
	if (props.has("options")) {
		return answer !== undefined && /["'`]/.test(code[answer] ?? "") && literalAt(code, answer);
	}
	if (answer === undefined) {
		return literalAt(code, props.get("children"));
	}
	NUMBER_ANSWER.lastIndex = answer;
	return NUMBER_ANSWER.test(code);
}

/**
 * The module that writes a Records row's answer (`data-reply`, controls with ids). A Records block brings its scripts (keep.js
 * and reply.js) only when its config has a reply, so the scripts of Records' own code leave this module out.
 */
export const RECORDS_ANSWER_MODULE = join(KIT_DIR, "components", "parts", "records-answer.tsx");

/** A kit module and every kit module it imports, directly or not, by absolute path. */
export function moduleTree(path: string, found = new Set<string>()): Set<string> {
	found.add(path);
	const source = readFileSync(path, "utf8");
	for (const { path: imported } of new Bun.Transpiler({ loader: "tsx" }).scan(source).imports) {
		const next = resolve(dirname(path), imported);
		if (imported.startsWith(".") && !found.has(next)) {
			moduleTree(next, found);
		}
	}
	return found;
}

/** The kit scripts of the compiled code of `modules`, as pack reads a page's own. */
const modulesScripts = (modules: Iterable<string>) =>
	new Set(
		[...modules].flatMap((path) => [
			...scriptsInCode(
				new Bun.Transpiler({ loader: "tsx" }).transformSync(readFileSync(path, "utf8")),
			),
		]),
	);

let recordsNeeds: { block: Set<KitScript>; answer: Set<KitScript> } | undefined;

/** What Records' own code needs for the markup it can write (folds, refs), and what the answer on its rows needs besides. */
function recordsCodeScripts() {
	if (!recordsNeeds) {
		const own = [...moduleTree(RECORDS_MODULE)].filter((path) => path !== RECORDS_ANSWER_MODULE);
		recordsNeeds = { block: modulesScripts(own), answer: modulesScripts([RECORDS_ANSWER_MODULE]) };
	}
	return recordsNeeds;
}

/** A revealed Question may ask for a note even when the initial page contains no note field. */
export function clientQuestionNote(code: string): boolean {
	const found = usesOf(code, QUESTION_IMPORT, "Question");
	if (!found) {
		return false;
	}
	const { rest, name, uses } = found;
	return uses.some((use) => {
		const props = callProps(rest, use, use + name.length);
		const note = props?.get("note");
		return (
			!props || props.has("...") || (note !== undefined && !/^false\s*[,}]/.test(rest.slice(note)))
		);
	});
}

/** Includes a Records block an island can reveal later, absent from the initial markup. */
export const usesRecords = (code: string) => usesOf(code, RECORDS_IMPORT, "Records");

/**
 * The kit scripts the Records blocks in a client scan need: those of Records' code, and keep.js and reply.js too unless every
 * block is a call whose props are written out with no reply and no spread (a config spread in may hold one). A guess on the
 * safe side brings reply.js, whose bar and Clear wait until the page has a reply question or a note.
 */
function recordsScripts(code: string): KitScript[] {
	const found = usesRecords(code);
	if (!found) {
		return [];
	}
	const { rest, name, uses } = found;
	const { block, answer } = recordsCodeScripts();
	const plain = uses.every((use) => {
		const props = callProps(rest, use, use + name.length);
		return props && !props.has("...") && !props.has("reply");
	});
	return [...block, ...(plain ? [] : answer)];
}

let questionNeeds: Set<KitScript> | undefined;

/** The kit scripts Question's own code needs for the markup it can write: every form's. */
function questionCodeScripts(): Set<KitScript> {
	if (!questionNeeds) {
		const code = readFileSync(QUESTION_MODULE, "utf8");
		questionNeeds = scriptsInCode(new Bun.Transpiler({ loader: "tsx" }).transformSync(code));
	}
	return questionNeeds;
}

/** The kit scripts an HTML page or fragment needs for the markup it holds. */
export async function scriptsInHtml(html: string): Promise<Set<KitScript>> {
	const needed = new Set<KitScript>();
	let rewriter = new HTMLRewriter();
	for (const { html: selector, scripts } of MARKERS) {
		rewriter = rewriter.on(selector, {
			element() {
				for (const script of scripts) {
					needed.add(script);
				}
			},
		});
	}
	await rewriter.transform(new Response(html)).text();
	return needed;
}

/** Whether a page draws a TreeDiagram, which brings kit:tree-diagram.css: prerendered, or in its client code (the component's class). */
export const holdsTree = (html: string, scan: string): boolean =>
	/<div class="tree-diagram"/.test(html) || /"tree-diagram"/.test(scan);

/**
 * Whether a page holds a lab Sim, which brings kit:lab.css: its prerendered figure (data-lab), or a `lab: true` prop in its client
 * code, for a Sim a client component renders later (the kit's own code writes no such prop); none for any other page.
 */
export const holdsLab = (html: string, scan: string): boolean =>
	/<figure [^>]*\bdata-lab[\s=>]/.test(html) || /\blab:\s*(?:true|!0)\b/.test(scan);
