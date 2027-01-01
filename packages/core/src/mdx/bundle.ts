import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import type { BuildConfig, BuildMetafile, BunPlugin, JavaScriptLoader } from "bun";
import type { Island, renderPage } from "../../kit/islands/server.ts";
import { dataUri, EMBEDDED, MIME } from "../data-uri.ts";
import { iconDiagnostic } from "../icons.ts";
import { PackError } from "../pack-error.ts";
import type { FileRead } from "../page-files.ts";
import { CORE_ROOT, KIT_DIR, shownPath } from "../paths.ts";
import { inScratchDir } from "../scratch-dir.ts";
import { compileMdx } from "./compile.ts";
import { pageDrawer } from "./draw.ts";
import {
	QUESTION_IMPORT,
	QUESTION_MODULE,
	RECORDS_ANSWER_MODULE,
	RECORDS_IMPORT,
	RECORDS_MODULE,
} from "./kit-scripts.ts";

/**
 * What the scan of client code reads in place of kit modules: Question and Records as imports its calls are read from, and a
 * Records row's answer as nothing, since the scripts it needs come with a Records that has a reply (kit-scripts.ts).
 */
const SCAN_STUBS = new Map([
	[QUESTION_MODULE, `export { Question } from "${QUESTION_IMPORT}";`],
	[RECORDS_MODULE, `export { Records } from "${RECORDS_IMPORT}";`],
	[RECORDS_ANSWER_MODULE, "export const Answer = () => null;"],
]);

/** The bare imports a page and the kit make, resolved to this package's own files, so a page needs no node_modules. */
const BARE: Record<string, string> = {
	preact: "vendor/preact/preact.js",
	"preact/hooks": "vendor/preact/hooks.js",
	"preact/jsx-runtime": "vendor/preact/jsx-runtime.js",
	"preact/jsx-dev-runtime": "vendor/preact/jsx-runtime.js",
	"preact-render-to-string": "vendor/preact/render-to-string.js",
	kit: "kit/components/index.ts",
	"kit/icons": "vendor/icons/index.js",
};
const ISLANDS = join(KIT_DIR, "islands");
const LOADERS: Record<string, JavaScriptLoader> = {
	".ts": "ts",
	".mts": "ts",
	".tsx": "tsx",
	".js": "js",
	".mjs": "js",
	".jsx": "jsx",
};
const SCRIPT = /\.m?[jt]sx?$/;
/** The images and fonts a module may import: each becomes its data: URI, so the page and its client code carry the file. */
const EMBEDDABLE = new RegExp(
	`\\.(?:${Object.keys(MIME)
		.map((ext) => ext.slice(1))
		.join("|")})$`,
	"i",
);
/** A module whose first statement, after comments, is the "use client" directive. */
const USE_CLIENT = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*(["'])use client\1/;

/** Whether a module's source starts with the "use client" directive, so its components hydrate. */
export const isClientModule = (source: string): boolean => USE_CLIENT.test(source);
const SOURCE = "island-source:";

const loaderOf = (path: string): JavaScriptLoader => LOADERS[extname(path)] ?? "js";

/**
 * The module the prerender loads in place of a client module: each export goes through `island()` (kit/islands/server.ts),
 * which turns components into islands (telling it whether the module is the kit's own), and the module's own code is loaded
 * under the `island-source:` prefix.
 */
function islandModule(path: string, source: string): string {
	const { exports } = new Bun.Transpiler({ loader: loaderOf(path) }).scan(source);
	const id = JSON.stringify(path);
	const kit = path.startsWith(KIT_DIR + sep);
	return [
		`import * as source from ${JSON.stringify(SOURCE + path)};`,
		`import { island } from ${JSON.stringify(join(ISLANDS, "server.ts"))};`,
		...exports.map((name) =>
			name === "default"
				? `export default island(${id}, "default", source.default, ${kit});`
				: `export const ${name} = island(${id}, ${JSON.stringify(name)}, source.${name}, ${kit});`,
		),
	].join("\n");
}

/** The page being packed: its path and its module, compiled with the page layout (other .mdx files are compiled as fragments). */
export interface CompiledPage {
	path: string;
	js: string;
	/** The frontmatter lang, which components write numbers in while the page prerenders. */
	lang: string;
	/** Whether the page's headings are in capitals (capitalHeadings), as the .mdx fragments it imports set theirs too. */
	capitals?: boolean;
	/** The look's file (frontmatter look), whose rules may change a figure's box as the page's own CSS may. */
	look?: string;
}

/**
 * What a page build is for: the prerender (client modules swapped for their island wrappers), the browser's client bundle, or
 * the scan of the client code for the kit scripts it needs (kit Question and Records left as imports from QUESTION_IMPORT and
 * RECORDS_IMPORT, and a Records row's answer left out).
 */
type BuildFor = "prerender" | "browser" | "scan";

/**
 * Resolution and loading for a page build: bare imports to this package's files, `.mdx` through the MDX compiler, CSS as an empty
 * module, since the page links it (`stylesheets`), and the swaps `purpose` asks for.
 */
function pagePlugin(
	page: CompiledPage,
	entry: { path: string; code: string },
	purpose: BuildFor,
): BunPlugin {
	return {
		name: "explainer-page",
		setup(build) {
			build.onResolve(
				{ filter: /^(preact(\/[\w-]+)?|preact-render-to-string|kit(\/icons)?)$/ },
				({ path }) => {
					const file = BARE[path];
					return file ? { path: join(CORE_ROOT, file) } : undefined;
				},
			);
			build.onLoad({ filter: /\.css$/ }, () => ({ contents: "", loader: "js" }));
			build.onLoad({ filter: EMBEDDABLE }, ({ path }) => ({
				contents: `export default ${JSON.stringify(dataUri(path))};`,
				loader: "js",
			}));
			build.onLoad({ filter: /\.mdx$/ }, async ({ path }) => ({
				contents: path === page.path ? page.js : (await compileMdx(path, page)).js,
				loader: "js",
			}));
			build.onLoad({ filter: SCRIPT }, ({ path }) => {
				if (path === entry.path) {
					return { contents: entry.code, loader: "js" };
				}
				const stub = purpose === "scan" ? SCAN_STUBS.get(path) : undefined;
				if (stub) {
					return { contents: stub, loader: "js" };
				}
				const source = readFileSync(path, "utf8");
				return purpose === "prerender" && isClientModule(source)
					? { contents: islandModule(path, source), loader: "js" }
					: { contents: source, loader: loaderOf(path) };
			});
			build.onResolve({ filter: /^island-source:/ }, ({ path }) => ({
				path: `${path.slice(SOURCE.length)}?source`,
				namespace: "island-source",
			}));
			build.onLoad({ filter: /\?source$/, namespace: "island-source" }, ({ path }) => {
				const file = path.slice(0, -"?source".length);
				return { contents: readFileSync(file, "utf8"), loader: loaderOf(file) };
			});
		},
	};
}

/** Where a build message points, as the author finds it: file:line:column. */
function located(log: BuildMessage | ResolveMessage): string {
	const at = log.position;
	const message = iconDiagnostic(log.message);
	// In an .mdx file the position is in the compiled module, not the source the author sees; the message names the import.
	if (at?.file.endsWith(".mdx")) {
		return `${shownPath(at.file)}: ${message}`;
	}
	return at ? `${shownPath(at.file)}:${at.line}:${at.column}: ${message}` : message;
}

type MetafileImport = BuildMetafile["inputs"][string]["imports"][number];

/** One import in a build's modules: the file it is in, how it is written there and the file it reaches. */
type ModuleImport = Required<FileRead>;

/**
 * Every import between the files of a build, each file's in the order it writes them, from Bun's own record of the build (its
 * paths are relative to the working directory). A client module's own code counts as the module, and the wrapper the prerender
 * puts in its place does not. A module written in the import itself (`data:`) is no file, nor is one of Bun's own: its helpers
 * (`bun:wrap`) and what stands in for Node's modules in the browser.
 */
function moduleImports(inputs: BuildMetafile["inputs"]): ModuleImport[] {
	const file = (path: string) =>
		path.startsWith(SOURCE)
			? path.slice(SOURCE.length).replace(/\?source$/, "")
			: resolve(process.cwd(), path);
	const isFile = ({ path, original, external }: MetafileImport) =>
		!external && !original?.startsWith("data:") && !/^(?:bun|node):/.test(path);
	const isWrapper = ({ imports }: { imports: { path: string }[] }) =>
		imports.some(({ path }) => path.startsWith(SOURCE));
	return Object.entries(inputs)
		.filter(([, input]) => !isWrapper(input))
		.flatMap(([from, { imports }]) =>
			imports.filter(isFile).map(({ path, original }) => ({
				from: file(from),
				spec: original ?? path,
				to: file(path),
			})),
		);
}

/**
 * The stylesheets the modules import, in the order a page cascades them: depth first along the imports as written, from
 * `entry`, each at its first place. The order Bun loads files in is not it: that changes with the paths they lie at.
 */
function stylesheets(entry: string, imports: ModuleImport[]): string[] {
	const byFile = Map.groupBy(imports, ({ from }) => from);
	const reached = new Set<string>();
	const visit = (file: string) => {
		if (reached.has(file)) {
			return;
		}
		reached.add(file);
		for (const { to } of byFile.get(file) ?? []) {
			visit(to);
		}
	};
	visit(entry);
	return [...reached].filter((file) => file.endsWith(".css"));
}

/** What a build of one entry gives. */
interface Built {
	/** Its single output's text. */
	code: string;
	/** The stylesheets its modules import, in cascade order. */
	css: string[];
	/** Every import its modules make. */
	reads: FileRead[];
}

/** Builds one in-memory entry (its path need not exist) with the page plugin; a failed build is a PackError. */
async function buildEntry(
	page: CompiledPage,
	entry: { path: string; code: string },
	options: Pick<BuildConfig, "target" | "format" | "minify" | "external" | "define">,
	purpose: BuildFor,
): Promise<Built> {
	// Bun looks an in-memory file up with forward slashes, on Windows too; `entry.path` stays as its metafile's paths resolve.
	const inMemory = { path: entry.path.replaceAll(sep, "/"), code: entry.code };
	let built: Awaited<ReturnType<typeof Bun.build>>;
	try {
		built = await Bun.build({
			...options,
			entrypoints: [inMemory.path],
			// The entry exists only here; `files` lets Bun resolve it, and the plugin's loader returns it.
			files: { [inMemory.path]: inMemory.code },
			plugins: [pagePlugin(page, inMemory, purpose)],
			jsx: { runtime: "automatic", importSource: "preact", development: false },
			metafile: true,
			throw: true,
		});
	} catch (e) {
		if (e instanceof PackError) {
			throw e;
		}
		const logs = e instanceof AggregateError ? e.errors : [e];
		throw new PackError(
			logs
				.map((log) =>
					log instanceof BuildMessage || log instanceof ResolveMessage ? located(log) : String(log),
				)
				.join("\n"),
		);
	}
	const [output, ...assets] = built.outputs;
	if (!output) {
		throw new PackError(`${entry.path}: the build wrote nothing`);
	}
	if (assets.length) {
		throw new PackError(assets.map((asset) => notEmbedded(asset.path)).join("\n"));
	}
	const imports = moduleImports(built.metafile?.inputs ?? {});
	return {
		code: await output.text(),
		css: stylesheets(entry.path, imports),
		// The entry is written here, not by the author, and is no file.
		reads: imports.filter(({ from }) => from !== entry.path),
	};
}

/**
 * The message for a file a module imports that EMBEDDABLE does not take: Bun would copy it beside the page under a hashed name
 * (`clip-4hs4mfxp.mp4`), which the single file cannot carry.
 */
const notEmbedded = (asset: string) =>
	`the page imports ${basename(asset).replace(/-[a-z0-9]{8}(?=\.[^.]*$)/, "")}, which pack cannot embed: it embeds imported images (${EMBEDDED.images}) and fonts (${EMBEDDED.fonts})`;

/** What the prerender bundle exports: the page rendered by kit/islands/server.ts's renderPage with `labels` as kitLabels, and the components' language. */
interface Prerender {
	render: (labels: Record<string, string> | undefined) => ReturnType<typeof renderPage>;
	/** kit/components/parts/format.ts's, which this file does not import: its types need the kit's globals. */
	setPageLang: (lang: string) => void;
	/** kit/components/parts/drawn.ts's, for the same reason: what Chart and Plot draw themselves with while the page renders. */
	setDrawer: (drawer: ReturnType<typeof pageDrawer>) => void;
}

/**
 * Renders the page to static HTML in this process: the page, its imports and Preact are bundled into one module (so they share
 * one Preact), which is imported from a temporary file and run once. Returns the HTML (islands between comment markers) and
 * the islands, and what the page's modules import (`css`, `reads`). While it renders, the page's frontmatter `labels` are
 * the global kitLabels, as in the browser, so the components that add text (Question) read the page's, and Chart and Plot draw
 * themselves (draw.ts), with what the drawer warns about. An error the author can fix (kit/islands/server.ts's IslandError) or any error the page throws is a
 * PackError.
 */
export async function prerender(
	page: CompiledPage,
	labels: Record<string, string> | undefined,
): Promise<Omit<Built, "code"> & { html: string; islands: Island[]; warnings: string[] }> {
	const entry = `import Content from ${JSON.stringify(page.path)};
export { setPageLang } from ${JSON.stringify(join(KIT_DIR, "components/parts/format.ts"))};
export { setDrawer } from ${JSON.stringify(join(KIT_DIR, "components/parts/drawn.ts"))};
import { renderPage } from ${JSON.stringify(join(ISLANDS, "server.ts"))};
export function render(labels) {
	globalThis.kitLabels = labels;
	try {
		return renderPage(Content);
	} finally {
		delete globalThis.kitLabels;
	}
}`;
	const { code, css, reads } = await buildEntry(
		page,
		{ path: join(dirname(page.path), "explainer-prerender.ts"), code: entry },
		{ target: "bun", format: "esm" },
		"prerender",
	);
	return await inScratchDir("explainer-prerender-", async (dir) => {
		try {
			const file = join(dir, "page.js");
			writeFileSync(file, code);
			const module: Prerender = await import(file);
			module.setPageLang(page.lang);
			const drawer = pageDrawer(page.lang, page.look ? [...css, page.look] : css);
			module.setDrawer(drawer);
			return { ...module.render(labels), warnings: drawer.warnings(), css, reads };
		} catch (e) {
			if (e instanceof PackError) {
				throw e;
			}
			const message = e instanceof Error ? e.message : String(e);
			throw new PackError(
				e instanceof Error && e.name === "IslandError"
					? message
					: `${shownPath(page.path)}: the page threw while rendering: ${message}`,
			);
		}
	});
}

/** The entry that hydrates the islands from `modules`, numbered in the order given, as the islands' JSON names them. */
function islandsEntry(
	page: CompiledPage,
	modules: string[],
	inline = false,
): { path: string; code: string } {
	const list = `[${modules.map((_, i) => `m${i}`).join(", ")}]`;
	const code = [
		inline
			? `import { mountLesson } from ${JSON.stringify(join(KIT_DIR, "live/inline.ts"))};`
			: `import { hydrateIslands } from ${JSON.stringify(join(ISLANDS, "client.ts"))};`,
		...modules.map((path, i) => `import * as m${i} from ${JSON.stringify(path)};`),
		inline ? `figBoot(mountLesson, ${list});` : `hydrateIslands(${list});`,
	].join("\n");
	return { path: join(dirname(page.path), "explainer-islands.ts"), code };
}

/**
 * The one classic script that hydrates the islands: Preact, the client modules as written (not wrapped) and
 * kit/islands/client.ts, minified; with the stylesheets those modules import.
 */
export function clientBundle(
	page: CompiledPage,
	modules: string[],
	inline = false,
): Promise<Built> {
	// Kit globals are private to the mount, never installed on the actual window.
	const define = inline
		? {
				"window.Plot": "figRuntime.Plot",
				"window.Charts": "figRuntime.Charts",
				"window.Steps": "figRuntime.Steps",
				"window.echartsReady": "figRuntime.echartsReady",
				echartsReady: "figRuntime.echartsReady",
				"window.echarts": "figRuntime.echarts",
				"window.kitLabels": "figRuntime.kitLabels",
				"document.documentElement.lang": "figRuntime.lang",
				Plot: "figRuntime.Plot",
				Steps: "figRuntime.Steps",
				Charts: "figRuntime.Charts",
				echarts: "figRuntime.echarts",
				kitLabels: "figRuntime.kitLabels",
				Views: "figRuntime.Views",
			}
		: {};
	return buildEntry(
		page,
		islandsEntry(page, modules, inline),
		{ target: "browser", format: "iife", minify: true, define },
		"browser",
	);
}

/**
 * The client bundle's code as kit-scripts.ts's scriptsInCode reads it: not minified, so names and props stay as written, and
 * with kit Question and Records left as imports, so their calls rather than their code tell whether they write a reply. Tree shaking
 * leaves out the kit components the client modules do not use, so the code holds only markup they can write.
 */
export async function clientScan(page: CompiledPage, modules: string[]): Promise<string> {
	const { code } = await buildEntry(
		page,
		islandsEntry(page, modules),
		{ target: "browser", format: "esm", external: [QUESTION_IMPORT, RECORDS_IMPORT] },
		"scan",
	);
	return code;
}
