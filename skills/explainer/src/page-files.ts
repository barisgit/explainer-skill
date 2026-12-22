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
}

const RELATIVE = /^\.\.?(?:\/|$)/;
const isElsewhere = (spec: string) => isAbsolute(spec) || /^file:/i.test(spec);
const isKitFile = (file: string) =>
	[KIT_DIR, join(SKILL_ROOT, "vendor")].some((dir) => file.startsWith(dir + sep));
const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

/** A path as the page or its CSS writes it (`img/a.png`), written as an import would be (`./img/a.png`). */
export const pathSpec = (path: string) =>
	RELATIVE.test(path) || isElsewhere(path) ? path : `./${path}`;

/** What an import may leave out, in the order the bundler tries it; a typechecker finds a .d.ts too. */
const ENDINGS = [".tsx", ".jsx", ".mts", ".ts", ".mjs", ".js", ".cts", ".cjs", ".json", ".d.ts"];
const SCRIPT_ENDING = /\.[cm]?jsx?$/;

/** The files `path` may name, likeliest first: itself, with its ending left out, a script by what it compiles to (`a.js` for a.ts), or a directory's index. */
const candidates = (path: string) => [
	path,
	...ENDINGS.map((ending) => path + ending),
	...(SCRIPT_ENDING.test(path)
		? [".ts", ".tsx", ".mts", ".cts", ".d.ts"].map((ending) => path.replace(SCRIPT_ENDING, ending))
		: []),
	...ENDINGS.map((ending) => posix.join(path, `index${ending}`)),
];

const CODE = /\.[cm]?[jt]sx?$/;
/** Comments and template literals, which may hold what looks like an import. Strings are matched first, so none starts a comment. */
const NOT_CODE =
	/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?\*\/|\/\/[^\n]*|`(?:\\[\s\S]|[^\\`])*`/g;
/** What an import or re-export names, or an import() in code or in a type. Any other string is matched whole, so nothing in it counts. */
const NAMED =
	/(?:(?:^|;)[ \t]*(?:import|export)\b[^"'`;()=]*\bfrom\s*|(?:^|;)[ \t]*import\s*|\bimport\s*\(\s*)(["'])([^"'\n]+)\1|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/gm;

/** A reference with the file it is in. */
type Read = FileRead & { from: string };

/** Every reference `file` makes: the ones pack followed, then the imports of the author's files that the bundler drops, since only their types are used. */
function referencesIn(file: string, followed: Read[]): Read[] {
	if (!CODE.test(file)) {
		return followed;
	}
	const known = new Set(followed.map(({ spec }) => spec));
	const code = readFileSync(file, "utf8").replace(NOT_CODE, (_, string?: string) => string ?? " ");
	const names = [...code.matchAll(NAMED)].map(([, , spec = ""]) => spec);
	return [
		...followed,
		...names
			.filter((spec) => !known.has(spec) && (RELATIVE.test(spec) || isElsewhere(spec)))
			.map((spec) => ({ from: file, spec })),
	];
}

/**
 * The author's file a reference reaches, with the path it is named under, before symbolic links; undefined for the kit's, named
 * as "kit" or a look, and for a file that is not there. A PackError for one that no relative path names.
 */
function ownFile({ from, spec, to }: Read) {
	const reached = to === undefined ? undefined : realpathSync(to);
	const local = RELATIVE.test(spec);
	if (reached && isKitFile(reached) && !local && !isElsewhere(spec)) {
		return undefined;
	}
	const named = local ? candidates(resolve(dirname(from), spec)) : [];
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
				references.push({ from: at, spec: read.spec, file: own.file });
			} else if (RELATIVE.test(read.spec)) {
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
	let neutral = "page";
	while (written.has(neutral)) {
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
		reads.map((read) => ({ from: page, ...read })),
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
	const lost = references.find(({ from, spec, file }) => {
		const found = candidates(posix.join(posix.dirname(place(from)), spec));
		return files.get(found.find((path) => files.has(path)) ?? "") !== file;
	});
	if (lost) {
		throw new PackError(
			`${lost.spec} in ${basename(lost.from)} would reach another file, or none, where the source is unpacked`,
		);
	}
	return { entry: place(page), files, missing };
}
