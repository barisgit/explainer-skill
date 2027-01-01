import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, sep } from "node:path";
import { deflateRawSync } from "node:zlib";
import { CORE_ROOT, KIT_DIR } from "./paths.ts";

/**
 * Kit scripts are TypeScript sources (erasable syntax only) that pages name with a `.js` extension: `kit:steps.js` is `kit/steps.ts`
 * with its types stripped. Everything else in kit/ is served as it is.
 */
const sourceName = (name: string) => (name.endsWith(".js") ? `${name.slice(0, -3)}.ts` : name);

/** The kit file a page names, as it lies in kit/ (the `.ts` source of a script when there is one). */
export function kitPath(name: string): string {
	const source = join(KIT_DIR, sourceName(name));
	return existsSync(source) ? source : join(KIT_DIR, name);
}

/** The kit files as pages name them, sorted. */
export const kitFiles = (): string[] =>
	readdirSync(KIT_DIR, { withFileTypes: true })
		.filter((e) => e.isFile())
		.map((e) => (e.name.endsWith(".ts") ? `${e.name.slice(0, -3)}.js` : e.name))
		.sort();

/**
 * A kit script's or component's English texts: its `const LABELS = {` block (exported or not), one `key: "Text",` line per
 * kitLabels key. Two files may share a key (Expand all) with the same text.
 */
const LABELS_BLOCK = /^\s*(?:export )?const LABELS = \{\n([\s\S]*?)\n\s*\};$/m;
const LABEL_LINE = /^\s*(\w+): ("(?:[^"\\]|\\.)*"),$/;

/**
 * The kit sources that may add texts, by the name `kit <name>` documents them under: the scripts ("reply.js") and the
 * components ("Question", from the header of its file).
 */
function labelSources(): { file: string; path: string }[] {
	const scripts = kitFiles()
		.map((file) => ({ file, path: kitPath(file) }))
		.filter(({ path }) => path.endsWith(".ts"));
	const dir = kitPath("components");
	const components = readdirSync(dir)
		.filter((name) => name.endsWith(".tsx"))
		.sort()
		.map((name) => {
			const path = join(dir, name);
			const component = /^\/\* ([A-Z]\w*):/.exec(readFileSync(path, "utf8"))?.[1];
			return { file: component ?? name, path };
		});
	// Records' texts are its core's, which a renderer without Preact can read too.
	return [
		...scripts,
		...components,
		{ file: "Records", path: kitPath("records/labels.ts") },
		// The leaves' texts (Transport's) are in one file they share.
		{ file: "leaves", path: kitPath("components/leaves/labels.ts") },
	];
}

/**
 * The texts the kit adds, by script ("reply.js") or component ("Question"): each one's kitLabels keys with their English text,
 * read from its LABELS object, which is where it takes its defaults from. A LABELS line in another form throws, so
 * `kit labels` and pack's key check never miss a key silently.
 */
export function kitLabels(): { file: string; labels: Record<string, string> }[] {
	return labelSources().flatMap(({ file, path }) => {
		const block = LABELS_BLOCK.exec(readFileSync(path, "utf8"))?.[1];
		if (block === undefined) {
			return [];
		}
		const entries = block.split("\n").map((line) => {
			const [, key, text] = LABEL_LINE.exec(line) ?? [];
			if (key === undefined || text === undefined) {
				throw new Error(
					`kit ${file}: write each LABELS entry as key: "Text", on its own line, not ${line.trim()}`,
				);
			}
			return [key, JSON.parse(text) as string] as const;
		});
		return [{ file, labels: Object.fromEntries(entries) }];
	});
}

/**
 * A tsconfig for the author's page directory `dir` that checks `sources` (the files the pages import, see mdx/sources.ts) and what
 * they import, as browser code: `kit`, Preact, ECharts and TanStack Table (which the records core uses) resolve to this package's
 * components and vendored declarations, so `bun --check` needs no install. Nothing else beside the page (a Bun script, a scratch
 * file) is checked.
 */
export function authorTsconfig(dir: string, sources: string[]): string {
	const types = join(CORE_ROOT, "vendor/types");
	return JSON.stringify(
		{
			compilerOptions: {
				target: "ESNext",
				module: "ESNext",
				moduleResolution: "bundler",
				lib: ["ESNext", "DOM", "DOM.Iterable"],
				jsx: "react-jsx",
				jsxImportSource: "preact",
				strict: true,
				noUncheckedIndexedAccess: true,
				exactOptionalPropertyTypes: true,
				noImplicitOverride: true,
				noImplicitReturns: true,
				noFallthroughCasesInSwitch: true,
				noUnusedLocals: true,
				noUnusedParameters: true,
				allowUnreachableCode: false,
				allowUnusedLabels: false,
				verbatimModuleSyntax: true,
				isolatedModules: true,
				erasableSyntaxOnly: true,
				skipLibCheck: true,
				noEmit: true,
				allowImportingTsExtensions: true,
				resolveJsonModule: true,
				types: [],
				paths: {
					kit: [join(KIT_DIR, "components/index.ts")],
					"kit/icons": [join(CORE_ROOT, "vendor/icons/index.d.ts")],
					preact: [join(types, "preact/src/index.d.ts")],
					"preact/*": [join(types, "preact/*/src/index.d.ts")],
					"preact-render-to-string": [join(types, "preact-render-to-string/dist/index.d.ts")],
					echarts: [join(types, "echarts/types/dist/echarts.d.ts")],
					"@tanstack/table-core": [join(types, "@tanstack/table-core/dist/index.d.ts")],
					"@tanstack/table-core/*": [join(types, "@tanstack/table-core/dist/*.d.ts")],
					"@tanstack/store": [join(types, "@tanstack/store/dist/index.d.ts")],
				},
			},
			files: [join(types, "globals.d.ts"), ...sources.map((file) => relative(dir, file))],
		},
		null,
		2,
	);
}

/** The first block comment of a source file, markers included: a kit script's documentation. */
export const leadingComment = (source: string): string =>
	/^\s*\/\*[\s\S]*?\*\//.exec(source)?.[0] ?? "";

/**
 * The comment-free classic script a kit source becomes. Bun's transpiler drops every comment, so the documentation comment is put
 * back in front: a page's reader and `kit <file>` see the same text. A script stays a script: no module syntax is introduced.
 */
const transpiler = new Bun.Transpiler({ loader: "ts" });
const script = (source: string): string =>
	`${leadingComment(source).trim()}\n${transpiler.transformSync(source)}`;

/**
 * Runs a kit part (`kit/parts/<path>`) in this process, for pack to draw what the page's script would draw: the part's types are
 * stripped and its code run, with the other parts of its directory in file name order as the page runs them, with a plain object
 * as `window`, on which each part hangs its function; returns what was hung there under `name`. Such a part touches nothing of
 * the page until that function is called, and the caller passes in what it needs.
 */
export function runKitPart(path: string, name: string): unknown {
	const window: Record<string, unknown> = {};
	const dir = join(KIT_DIR, "parts", dirname(path));
	for (const part of readdirSync(dir)
		.filter((file) => file.endsWith(".ts"))
		.sort()) {
		new Function("window", transpiler.transformSync(readFileSync(join(dir, part), "utf8")))(window);
	}
	return window[name];
}

/**
 * A size the theme sets in kit/parts/theme/01-base.css, in px at the default 16 px root: `--size-label`, the size of every text
 * in a Chart or Plot, and `--size-text`, a Chart title's, which pack lays their drawings out with.
 */
export function themeSize(token: "--size-label" | "--size-text"): number {
	const css = readFileSync(join(KIT_DIR, "parts/theme/01-base.css"), "utf8");
	const rem = new RegExp(`${token}:\\s*([\\d.]+)rem;`).exec(css)?.[1];
	if (!rem) {
		throw new Error(`kit/parts/theme/01-base.css sets ${token} in rem no longer`);
	}
	return Number(rem) * 16;
}

/** Whether a resolved path is one of the kit's files (a part included) rather than a page's own. */
export const isKitFile = (path: string): boolean => path.startsWith(KIT_DIR + sep);

/**
 * The files a text file is made of. A kit file split by concern (a script, or theme.css) keeps its parts in `kit/parts/<name>/`;
 * they come first, in file name order, and the kit file itself last, so a page still includes one file. A script and a stylesheet of
 * one name (search) share the directory. Any other file is itself.
 */
export function sourceFiles(path: string): string[] {
	const partsDir = join(KIT_DIR, "parts", basename(path, extname(path)));
	const parts =
		dirname(path) === KIT_DIR && existsSync(partsDir)
			? readdirSync(partsDir)
					.filter((part) => extname(part) === extname(path))
					.sort()
					.map((part) => join(partsDir, part))
			: [];
	return [...parts, path];
}

/**
 * A text file as a page receives it: its `sourceFiles` joined. Kit `.ts` sources become classic scripts, and the kit's CSS goes
 * into one `@layer kit`, its internal order kept, so any unlayered page rule wins over it whatever its specificity or place.
 * Any other file, a page's own included, is read as written.
 */
export function readKitText(path: string): string {
	const inKit = isKitFile(path);
	const text = sourceFiles(path)
		.map((file) => {
			const source = readFileSync(file, "utf8");
			return inKit && file.endsWith(".ts") ? script(source) : source;
		})
		.join("\n");
	return inKit && path.endsWith(".css") ? `@layer kit {\n${text.trimEnd()}\n}` : text;
}

/** A kit file as a page carries it: its text, and the base64 of its deflate-raw bytes when pack sends it compressed. */
export interface PageFile {
	text: string;
	deflate?: string;
}

/** The kit scripts pack sends compressed: ECharts, 900 KB of minified code that deflates to a third. */
const COMPRESSED = new Set(["echarts.js"]);

/**
 * What a page carries for the kit file `path`. The ECharts runtime is carried deflated (deflate-raw, base64 as the smallest
 * encoding every browser's DecompressionStream reads) and kit/unpack.ts is the text: the script's leading comment, which stays
 * readable for its licence, then the loader. Any other file is its readKitText.
 */
export function pageFile(path: string): PageFile {
	const text = readKitText(path);
	if (!(isKitFile(path) && COMPRESSED.has(basename(path)))) {
		return { text };
	}
	const header = leadingComment(text);
	return {
		text: `${header}\n${readKitText(kitPath("unpack.js"))}`,
		deflate: deflateRawSync(text.slice(header.length), { level: 9 }).toString("base64"),
	};
}
