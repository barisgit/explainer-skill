/**
 * The source a packed page carries, so the page can be changed without its author's folder (#246): the author's files it is made
 * of (page-files.ts), compressed in one inert element. `embedSource` writes it for `pack`; `readSource` and `writeSource` are
 * `unpack`. The page may come from anyone, so nothing it names is written outside the target directory.
 */
import { createHash } from "node:crypto";
import {
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { type PackOptions, readEmbedOptions } from "./embed-mode.ts";
import { SOURCE_ID } from "./ids.ts";
import { cleanUpOnSignal } from "./on-signal.ts";
import { PackError } from "./pack-error.ts";
import { type FileRead, folded, pageFiles } from "./page-files.ts";
import { VERSION } from "./paths.ts";

/** The shape of what the element holds; a change that this kit would misread raises it. */
const FORMAT = 1;
/** The most a page's source may come to, unpacked: a small file can hold far more than a disk does. */
const MAX_BYTES = 100 * 1024 * 1024;
/** The most files and folders it may have, which take room and time however little they hold. */
const MAX_ENTRIES = 2000;

/** What the element holds, as plain JSON: enough to say which kit reads the rest, which is Source as JSON, compressed. */
interface Envelope {
	format: number;
	/** The VERSION that packed the page. */
	kit: string;
	gzip: string;
}

/** A file as the source carries it: its text, its bytes, or the SHA-256 of bytes the page already holds in a data: URI. */
type Carried = { text: string } | { base64: string } | { dataUri: string };

interface Source {
	/** The page's own path in `files`. */
	entry: string;
	/** By path, with `/` between names. */
	files: Record<string, Carried>;
}

/** What `unpack` found in a page. */
export interface PageSource {
	kit: string;
	entry: string;
	files: Map<string, Buffer>;
	/** Present when the page was packed with `--embed`. */
	options?: PackOptions;
}

/** A path from the page as messages show it: quoted, with no character that could act on a terminal. */
const quoted = (path: string) =>
	JSON.stringify(path).replace(
		/[\p{Cc}\p{Cf}]/gu,
		(char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
	);
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const megabytes = (bytes: number) => `${Math.ceil(bytes / 1024 / 1024)} MB`;

/**
 * A part of a path no file may have: a parent or the directory itself, a hidden name (`.git`), a colon or backslash (Windows
 * reads a drive or a directory in them), or a control or invisible character, which would hide what a name says.
 */
const UNSAFE_PART = /^$|^\.|[:\\\p{Cc}\p{Cf}\u2028\u2029]/u;
/** A name Windows does not take: a device's (`NUL`, `aux.txt`), one that ends in a dot or a space, which it drops, or a character it keeps. */
const NOT_ON_WINDOWS =
	/^(?:con|prn|aux|nul|(?:com|lpt)[1-9\u00b9\u00b2\u00b3]|con(?:in|out)\$) *(?:\.|$)|[. ]$|[<>"|?*]/i;
/** The longest name the usual file systems take, in bytes. */
const MAX_NAME = 255;

/** Why some system would not take `path` as it is. */
function pathProblem(path: string): string | undefined {
	const parts = path.split("/");
	if (parts.some((part) => UNSAFE_PART.test(part))) {
		return `the path ${quoted(path)} leaves its directory or has a name that starts with a dot or holds a colon, a backslash or an invisible character`;
	}
	if (parts.some((part) => NOT_ON_WINDOWS.test(part))) {
		return `the path ${quoted(path)} has a name Windows does not take: a device's (con, aux), one that ends in a dot or a space, or one with any of <>"|?*`;
	}
	return parts.some((part) => Buffer.byteLength(part) > MAX_NAME)
		? `the path ${path.slice(0, 40)}... has a name of over ${MAX_NAME} bytes`
		: undefined;
}

/** Why some system would not take these paths together, or why no source has as many. */
export function pathsProblem(paths: Iterable<string>): string | undefined {
	const taken = new Map<string, string>();
	for (const path of paths) {
		const problem = pathProblem(path);
		if (problem) {
			return problem;
		}
		const parts = path.split("/");
		for (const end of parts.keys()) {
			// A directory's name ends with a slash, so a file and a directory of one name differ too.
			const name = parts.slice(0, end + 1).join("/") + (end < parts.length - 1 ? "/" : "");
			const key = folded(name.replace(/\/$/, ""));
			const had = taken.get(key) ?? name;
			if (had !== name) {
				return `${quoted(had)} and ${quoted(name)} cannot both be there on every system`;
			}
			taken.set(key, name);
			if (taken.size > MAX_ENTRIES) {
				return `its files and folders come to over ${MAX_ENTRIES}, more than a page carries`;
			}
		}
	}
	return undefined;
}

/** Why these files cannot be a source, to `pack` and `unpack` alike: their paths, or too many bytes. */
function filesProblem(files: Map<string, Buffer>): string | undefined {
	const bytes = [...files.values()].reduce((sum, { length }) => sum + length, 0);
	return (
		pathsProblem(files.keys()) ??
		(bytes > MAX_BYTES
			? `its files come to ${megabytes(bytes)}, over the ${megabytes(MAX_BYTES)} a page carries`
			: undefined)
	);
}

/** The files the page holds in base64 data: URIs, by digest: `pack` and `unpack` read them the same way, so a reference is exact. */
const inlinedFiles = (html: string) =>
	new Map(
		[...html.matchAll(/;base64,([\w+/]+=*)/g)].map(([, data = ""]) => {
			const bytes = Buffer.from(data, "base64");
			return [digest(bytes), bytes] as const;
		}),
	);

function carried(bytes: Buffer, inlined: Map<string, Buffer>): Carried {
	const sha256 = digest(bytes);
	if (inlined.has(sha256)) {
		return { dataUri: sha256 };
	}
	const text = bytes.toString("utf8");
	return Buffer.from(text).equals(bytes) ? { text } : { base64: bytes.toString("base64") };
}

/** gzip that comes out the same on every system: the header's one byte that names the system says "unknown". */
function gzip(text: string): Buffer {
	const bytes = gzipSync(text, { level: 9 });
	bytes[9] = 255;
	return bytes;
}

/** The element for `files`, whose text is JSON that holds no `<`, so nothing in it can end or alter the script. */
function sourceElement(entry: string, files: Map<string, Buffer>, html: string): string {
	const inlined = inlinedFiles(html);
	const source: Source = {
		entry,
		files: Object.fromEntries(
			[...files]
				.map(([path, bytes]) => [path, carried(bytes, inlined)] as const)
				.sort(([a], [b]) => (a < b ? -1 : 1)),
		),
	};
	const envelope: Envelope = {
		format: FORMAT,
		kit: VERSION,
		gzip: gzip(JSON.stringify(source)).toString("base64"),
	};
	return `<script type="application/json" id="${SOURCE_ID}">${JSON.stringify(envelope)}</script>\n`;
}

/**
 * The packed page with the source of `page` in it, last in its body, and the lines `pack` prints about that. A page whose files
 * could not be unpacked and packed again elsewhere stays without, and the line is a warning that says why.
 */
export async function embedSource(
	html: string,
	page: string,
	reads: FileRead[],
): Promise<{ html: string; note: string }> {
	try {
		const { entry, files, missing } = pageFiles(realpathSync(page), reads);
		const contents = new Map([...files].map(([path, file]) => [path, readFileSync(file)]));
		const problem = filesProblem(contents);
		if (problem) {
			throw new PackError(problem);
		}
		const element = sourceElement(entry, contents, html);
		const end = html.lastIndexOf("</body>");
		const packed = html.slice(0, end) + element + html.slice(end);
		// The page's own markup could still hide the element from unpack (a stray </body>), so unpack's reader has the last word.
		await readSource(packed);
		const size = `${files.size} file${files.size === 1 ? "" : "s"}, ${Math.ceil(element.length / 1024)} KB`;
		return {
			html: packed,
			note: [
				`embedded the page's source (${size}): readers receive every file it imports whole, unused data and comments included; --no-source leaves it out`,
				...missing.map(
					(name) =>
						`warning: the source lacks ${name}, which is not there, so it will not typecheck`,
				),
			].join("\n"),
		};
	} catch (e) {
		if (!(e instanceof PackError)) {
			throw e;
		}
		return {
			html,
			note: `warning: the page's source is not embedded, so unpack cannot give it back: ${e.message}`,
		};
	}
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === "object" && !Array.isArray(value);

const damaged = (what: string) => new PackError(`its source is damaged: ${what}`);

/** `text` as JSON, or as undefined when it is none. */
function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/** The text of the page's source element, where `pack` writes it, or undefined when it has none. */
async function sourceText(html: string): Promise<string | undefined> {
	const found: string[] = [];
	let named = 0;
	await new HTMLRewriter()
		.on(`[id="${SOURCE_ID}"]`, { element: () => void named++ })
		.on(`body > script#${SOURCE_ID}[type="application/json"]`, {
			text: (chunk) => void found.push(chunk.text),
		})
		.transform(new Response(html))
		.text();
	if (named > 1) {
		throw new PackError(
			`${named} of its elements have the id ${SOURCE_ID}, where pack writes one, so do not trust this page`,
		);
	}
	return found.length ? found.join("") : undefined;
}

/** What the envelope in `text` holds, with the kit version that packed it. */
function opened(text: string): { kit: string; source: Record<string, unknown> } {
	const envelope = parsed(text);
	if (!isRecord(envelope)) {
		throw damaged("it is not whole, so the file may be cut short");
	}
	const { format, kit, gzip: data } = envelope;
	if (typeof format !== "number" || typeof kit !== "string" || !/^[\w.+-]{1,40}$/.test(kit)) {
		throw damaged("it names no format or kit version");
	}
	if (format !== FORMAT) {
		throw new PackError(
			`its source is in format ${format} and this kit (${VERSION}) reads format ${FORMAT}: ${format > FORMAT ? `update the skill to ${kit} or newer` : `unpack it with kit ${kit}, which packed it`}`,
		);
	}
	let json: Buffer;
	try {
		json = gunzipSync(Buffer.from(String(data), "base64"), { maxOutputLength: MAX_BYTES });
	} catch (e) {
		throw e instanceof Error && "code" in e && e.code === "ERR_BUFFER_TOO_LARGE"
			? new PackError(`its source comes to over ${megabytes(MAX_BYTES)}, more than a page carries`)
			: damaged("it does not decompress, so the file was changed or cut short");
	}
	const source = parsed(json.toString("utf8"));
	if (!isRecord(source)) {
		throw damaged("it holds no files");
	}
	return { kit, source };
}

/** One carried file's bytes; `inlined` finds the ones the page holds in its data: URIs. */
function carriedBytes(
	path: string,
	file: unknown,
	kit: string,
	inlined: () => Map<string, Buffer>,
): Buffer {
	const { text, base64, dataUri } = isRecord(file) ? file : {};
	if (typeof text === "string") {
		return Buffer.from(text);
	}
	if (typeof base64 === "string") {
		return Buffer.from(base64, "base64");
	}
	if (typeof dataUri !== "string") {
		throw new PackError(
			`it carries ${quoted(path)} in a way this kit (${VERSION}) does not read: unpack it with kit ${kit}, which packed it`,
		);
	}
	const bytes = inlined().get(dataUri);
	if (!bytes) {
		throw damaged(`the page no longer holds ${quoted(path)}`);
	}
	return bytes;
}

/** The source `html` carries; a PackError says what is wrong with a page that has none, a damaged one or one this kit cannot read. */
export async function readSource(html: string): Promise<PageSource> {
	const text = await sourceText(html);
	if (text === undefined) {
		throw new PackError(
			"it carries no source: it was packed with --no-source or by an older kit, or it is cut short. Ask its author for the page's folder",
		);
	}
	const { kit, source } = opened(text);
	const { entry, files } = source;
	if (typeof entry !== "string" || !isRecord(files) || !Object.hasOwn(files, entry)) {
		throw damaged("it does not hold the page itself");
	}
	let found: Map<string, Buffer> | undefined;
	const inlined = () => {
		found ??= inlinedFiles(html);
		return found;
	};
	const contents = new Map(
		Object.entries(files).map(([path, file]) => [path, carriedBytes(path, file, kit, inlined)]),
	);
	const problem = filesProblem(contents);
	if (problem) {
		throw new PackError(`pack writes no such source, so do not trust this page: ${problem}`);
	}
	const options = readEmbedOptions(html);
	return { kit, entry, files: contents, ...(options.embed ? { options } : {}) };
}

/** Whether a file is at `path` below `dir` already; a PackError when none can be, for what is there or on the way to it. */
function isTaken(dir: string, path: string): boolean {
	const parts = path.split("/");
	for (const end of parts.keys()) {
		const at = join(dir, ...parts.slice(0, end + 1));
		// A symbolic link counts as itself, not as what it points to.
		const found = lstatSync(at, { throwIfNoEntry: false });
		if (!found) {
			return false;
		}
		if (found.isDirectory() === (end === parts.length - 1)) {
			const what = found.isDirectory()
				? "a directory"
				: found.isSymbolicLink()
					? "a symbolic link"
					: "not a directory";
			throw new PackError(`${at} is ${what}: use another directory (-o)`);
		}
	}
	return true;
}

/** Writes the files whole below `stage`. */
function stageFiles(files: Map<string, Buffer>, stage: string) {
	for (const [path, bytes] of files) {
		const at = join(stage, "new", path);
		mkdirSync(dirname(at), { recursive: true });
		writeFileSync(at, bytes, { flag: "wx" });
	}
}

/** Renames a staged file into `dir`, the one it replaces into `stage`; each step adds what takes it back to `undo`. */
function moveIn(path: string, dir: string, stage: string, undo: (() => void)[]) {
	// Resolved, since Bun on Windows fails to make a ".." that is there.
	const at = resolve(dir, path);
	const made = mkdirSync(dirname(at), { recursive: true });
	if (made) {
		undo.push(() => rmSync(made, { recursive: true }));
	}
	if (isTaken(dir, path)) {
		const old = join(stage, String(undo.length));
		renameSync(at, old);
		undo.push(() => renameSync(old, at));
	}
	renameSync(join(stage, "new", path), at);
	undo.push(() => rmSync(at));
}

/**
 * Writes the files below `dir`, which is made when missing: all of them, or none. Nothing goes through a symbolic link in it, and
 * a file already there is a PackError unless `force`, which replaces the file, not what a link names.
 */
export function writeSource(files: Map<string, Buffer>, dir: string, force: boolean) {
	if (existsSync(dir) && !statSync(dir).isDirectory()) {
		throw new PackError(`${dir} is not a directory`);
	}
	const taken = [...files.keys()].filter((path) => isTaken(dir, path));
	if (taken.length && !force) {
		throw new PackError(
			`${dir} already has ${taken.join(", ")}: use another directory (-o), or --force to replace ${taken.length === 1 ? "it" : "them"}`,
		);
	}
	// Written whole beside where the files go, on the same file system, so that only renames are left to do there.
	let near = resolve(dir);
	while (!existsSync(near)) {
		near = dirname(near);
	}
	// A signal with a listener waits until synchronous code is done, as all of this is, so it finds every file in place, or none.
	cleanUpOnSignal(async () => {});
	const stage = mkdtempSync(join(near, ".unpack-"));
	const undo: (() => void)[] = [];
	try {
		stageFiles(files, stage);
		for (const path of files.keys()) {
			moveIn(path, dir, stage, undo);
		}
	} catch (e) {
		// Should this fail as well, the stage stays, with the files not put back.
		for (const back of undo.reverse()) {
			back();
		}
		rmSync(stage, { recursive: true });
		throw e;
	}
	rmSync(stage, { recursive: true });
}
