/**
 * The author's files a page is made of, for the source `pack` puts in it (page-source.ts): found by following, from the page,
 * every reference that was read (an import, a part, the look, a url() or src), as it is written, and laid out so that each
 * reference still reaches its file. When that cannot hold, a PackError says why, and the page carries no source.
 */
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { PackError } from "./pack-error.ts";
import { KIT_DIR, SKILL_ROOT, shownPath } from "./paths.ts";

/** A reference pack followed: the file it is in, by the path it was opened under (the page when left out), as it is written there, and the file it reached, when its reader said. */
export interface FileRead {
	from?: string;
	spec: string;
	to?: string;
}

/** The page's files as its source lays them out: the page's own path, and the file on disk for each path. */
export interface PageFiles {
	entry: string;
	files: Map<string, string>;
	/** Files named for their types alone that are not there: the page is whole without them, its typecheck is not. */
	missing: string[];
}

/** A reference between two of the page's files: where the one that makes it is named, how it is written, and the file it reached. */
interface Reference {
	from: string;
	spec: string;
	file: string;
	types: boolean;
}

export const isRelative = (spec: string) => /^\.\.?(?:\/|$)/.test(spec);
const isElsewhere = (spec: string) => isAbsolute(spec) || /^file:/i.test(spec);
const isKitFile = (file: string) =>
	[KIT_DIR, join(SKILL_ROOT, "vendor")].some((dir) => file.startsWith(dir + sep));
const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

/** Whether an import names a file by its path, not a package or the kit. */
export const isPath = (spec: string) => isRelative(spec) || isElsewhere(spec);

/** A path as the page or its CSS writes it (`img/a.png`), written as an import would be (`./img/a.png`). */
export const pathSpec = (path: string) => (isPath(path) ? path : `./${path}`);

/** What an import may leave out, in the order the bundler tries it, and in the order a typechecker does for types alone. */
const ENDINGS = ["", ".tsx", ".jsx", ".mts", ".ts", ".mjs", ".js", ".cts", ".cjs", ".json"];
const TYPE_ENDINGS = [".ts", ".tsx", ".d.ts", "", ".js", ".jsx"];
const SCRIPT_SOURCES = [".ts", ".tsx", ".mts", ".cts", ".d.ts", ".d.mts", ".d.cts"];
const SCRIPT_ENDING = /\.[cm]?jsx?$/;

/** The files `path` may name, likeliest first: itself, with its ending left out, a script by what it compiles to (`a.js` for a.ts), or a directory's index. */
function candidates(path: string, types: boolean): string[] {
	const endings = types ? TYPE_ENDINGS : ENDINGS;
	return [
		...endings.map((ending) => path + ending),
		...(SCRIPT_ENDING.test(path)
			? SCRIPT_SOURCES.map((ending) => path.replace(SCRIPT_ENDING, ending))
			: []),
		...endings.map((ending) => posix.join(path, `index${ending}`)),
	];
}

const TYPESCRIPT = /\.[cm]?tsx?$/;
/** Spaces, line ends and comments, which may stand anywhere between the parts of an import. */
const GAP = /(?:\s|\/\/[^\n]*\n|\/\*(?:[^*]|\*(?!\/))*\*\/)*/.source;
const TEXT = /(?:"[^"\n]+"|'[^'\n]+')/.source;
/** What may be an import: `from` or `import`, then a string, or one that is the whole first argument (`import("./a.ts")`). */
const NAMED = new RegExp(
	`(?<=\\b(?:from|import))${GAP}(?:\\(${GAP}(?=${TEXT}${GAP}[,)]))?(${TEXT})`,
	"g",
);

/** A reference with the file it is in, and whether only types are read through it. */
type Read = FileRead & { from: string; types: boolean };

/**
 * The author's files the TypeScript in `file` imports, but for the `known` ones. A method (`db.import("./a.json")`), a comment or a
 * text can look like an import, so Bun's parser tells them apart: with `.a` put after the word they still parse, and an import
 * does not.
 */
function importsIn(file: string, known: Set<string>): string[] {
	const code = readFileSync(file, "utf8");
	const parser = new Bun.Transpiler({ loader: file.endsWith("x") ? "tsx" : "ts" });
	const parses = (text: string) => {
		try {
			parser.scan(text);
			return true;
		} catch {
			return false;
		}
	};
	return [...code.matchAll(NAMED)]
		.map(({ index, 1: text = "" }) => ({ index, spec: text.slice(1, -1) }))
		.filter(
			({ index, spec }) =>
				isPath(spec) &&
				!known.has(spec) &&
				!parses(`${code.slice(0, index)}.a${code.slice(index)}`) &&
				parses(code),
		)
		.map(({ spec }) => spec);
}

/** Every reference `file` makes: the ones pack followed, then the imports that the bundler drops, since only their types are used. */
function referencesIn(file: string, followed: Read[]): Read[] {
	if (!TYPESCRIPT.test(file)) {
		return followed;
	}
	const specs = importsIn(file, new Set(followed.map(({ spec }) => spec)));
	return [...followed, ...specs.map((spec) => ({ from: file, spec, types: true }))];
}

/**
 * The author's file a reference reaches, with the path it is named under, before symbolic links; undefined for the kit's, named
 * as "kit" or a look, and for a file that is not there. A PackError for one that no relative path names.
 */
function ownFile({ from, spec, to, types }: Read) {
	const reached = to === undefined ? undefined : realpathSync(to);
	const local = isRelative(spec);
	if (reached && isKitFile(reached) && !local && !isElsewhere(spec)) {
		return undefined;
	}
	const named = local ? candidates(resolve(dirname(from), spec), types) : [];
	const path = named.find(
		reached ? (name) => existsSync(name) && realpathSync(name) === reached : isFile,
	);
	const file = path && realpathSync(path);
	if (file ? isKitFile(file) : reached || !local) {
		throw new PackError(
			`${basename(from)} names ${spec}, which another machine would not find: name each file of yours by its own relative path, and the kit as "kit"`,
		);
	}
	return path && file ? { path, file } : undefined;
}

/**
 * Every file of the author's the page reaches, with the path it is named under (one behind a symbolic link stays where it is
 * named), and the references between them.
 */
function follow(page: string, reads: Read[]) {
	const followed = Map.groupBy(reads, ({ from }) => realpathSync(from));
	const named = new Map([[page, page]]);
	const references: Reference[] = [];
	const missing = new Set<string>();
	// The Map's iterator goes on to the files added while it runs.
	for (const [file, at] of named) {
		for (const read of referencesIn(file, followed.get(file) ?? [])) {
			const own = ownFile(read);
			if (own) {
				const name = resolve(dirname(at), relative(dirname(read.from), own.path));
				nameOnce(named, own.file, name);
				references.push({ from: at, spec: read.spec, file: own.file, types: read.types });
			} else if (isRelative(read.spec)) {
				missing.add(`${read.spec} (in ${basename(file)})`);
			}
		}
	}
	return { named, references, missing: [...missing] };
}

/** Names `file` in `named`. A second name for one file fails: each would come back as a file of its own, and a module as two. */
function nameOnce(named: Map<string, string>, file: string, name: string) {
	const had = named.get(file) ?? name;
	if (had !== name) {
		throw new PackError(
			`${shownPath(had)} and ${shownPath(name)} are one file under two names, which would come back as two: name it one way`,
		);
	}
	named.set(file, name);
}

/** What names one file on every system: some fold case, some compose accents. */
export const folded = (path: string) => path.normalize("NFC").toUpperCase().toLowerCase();

/** How many directories above `dir` a reference climbs before it goes down again: 1 for `../talk/a.ts` in talk, which it comes back to. */
function climb(dir: string, { from, spec }: Reference): number {
	const [up = ""] = /^(?:\.\.(?:\/|$))*/.exec(posix.normalize(spec)) ?? [];
	return relative(dir, resolve(dirname(from), up))
		.split(sep)
		.filter((part) => part === "..").length;
}

/**
 * Where the source puts a file: its path from the highest directory a reference climbs to. A directory above the page goes by
 * `page`, since its name is the author's machine's, unless a reference writes it (`../talk/a.ts`).
 */
function layout(page: string, references: Reference[]): (path: string) => string {
	const dir = dirname(page);
	const climbed = Math.max(0, ...references.map((reference) => climb(dir, reference)));
	const root = resolve(dir, ...Array<string>(climbed).fill(".."));
	const above = relative(root, dir).split(sep);
	const written = new Set(references.flatMap(({ spec }) => spec.split("/")));
	const taken = new Set([...written].map(folded));
	let neutral = "page";
	while (taken.has(neutral)) {
		neutral += "-";
	}
	return (path) => {
		const parts = relative(root, path).split(sep);
		const own = parts.findIndex((part, i) => part !== above[i]);
		return parts.map((part, i) => (i < own && !written.has(part) ? neutral : part)).join("/");
	};
}

/** The files `page` (a real path) is made of, as `reads` and the types its code names reach them. */
export function pageFiles(page: string, reads: FileRead[]): PageFiles {
	const { named, references, missing } = follow(
		page,
		reads.map((read) => ({ from: page, types: false, ...read })),
	);
	const hidden = [...named.keys()]
		.map((file) => relative(dirname(page), file))
		.find((path) => path.split(sep).some((part) => part.startsWith(".") && part !== ".."));
	if (hidden !== undefined) {
		throw new PackError(
			`${hidden} is a hidden file or in a hidden directory, which may be private`,
		);
	}
	const place = layout(page, references);
	const files = new Map([...named].map(([file, at]) => [place(at), file]));
	// What makes the source whole: in its own layout, every reference finds the file it found here.
	const lost = references.find(({ from, spec, file, types }) => {
		const found = candidates(posix.join(posix.dirname(place(from)), spec), types);
		return files.get(found.find((path) => files.has(path)) ?? "") !== file;
	});
	if (lost) {
		throw new PackError(
			`${lost.spec} in ${basename(lost.from)} would reach another file, or none, where the source is unpacked`,
		);
	}
	return { entry: place(page), files, missing };
}
