/**
 * `serve`: the reply handler on Bun.serve with file storage, for one packed page. It publishes the file (a new version only when
 * it changed), serves it at one URL across versions, republishes it whenever the file changes, and prints each reply on stdout as
 * it arrives; with `wait`, only the next one, then it stops. It serves its own page only, though the data directory may keep
 * others. What it says about itself goes to stderr. `serveHub` does the same for several pages, or a directory of them, behind
 * one index page.
 */
import { existsSync, readdirSync, statSync, watch } from "node:fs";
import { readFile } from "node:fs/promises";
import { hostname, networkInterfaces } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import {
	hasEndpointSlot,
	PAGE_ID,
	pagePath,
	publish,
	type ReplyStorage,
	repliesPath,
	replyHandler,
	type StoredReply,
	UNSENDABLE,
} from "@fig/embed";
import { escapeHtml, unescapeHtml } from "../escape.ts";
import { cleanUpOnSignal } from "../on-signal.ts";
import { watchDirs } from "../watch-dirs.ts";
import { fileStorage, replyFiles } from "./file-storage.ts";

export interface ServeOptions {
	id: string;
	/** The address to listen on; 127.0.0.1 keeps it to this machine. */
	host: string;
	port: number;
	data: string;
	wait: boolean;
}

/**
 * `text` safe for a terminal: control characters (escape sequences that could clear the screen or forge a reply's header) and
 * the Unicode line and paragraph separators (which some readers of the output break lines at) are written as \u codes, and so
 * are line breaks where `lines` is false. The kept .md and .json files stay as sent.
 */
function printable(text: string, lines: boolean): string {
	const control = (code: number) =>
		(code < 0x20 && !(lines && (code === 0x09 || code === 0x0a))) ||
		(code >= 0x7f && code <= 0x9f) ||
		code === 0x2028 ||
		code === 0x2029;
	return [...text]
		.map((c) => {
			const code = c.charCodeAt(0);
			return control(code) ? `\\u${code.toString(16).padStart(4, "0")}` : c;
		})
		.join("");
}

/**
 * The lines stdout gets for a reply: a header at the line start (who sent it on what, where its Markdown is kept), then the
 * Markdown with every line indented two spaces, so no line a reader writes can read as a header.
 */
function replyText(data: string, reply: StoredReply): string {
	const version = reply.version === null ? " (a copy: no version)" : ` version ${reply.version}`;
	const reader = reply.reader ? ` from ${printable(reply.reader, false)}` : "";
	const head = `reply ${reply.id} on ${reply.page}${version}${reader} at ${reply.time}: ${replyFiles(data, reply).md}`;
	const body = printable(reply.reply.markdown, true)
		.replace(/\n$/, "")
		.split("\n")
		.map((line) => (line ? `  ${line}` : ""))
		.join("\n");
	return `${head}\n\n${body}\n`;
}

/**
 * Publishes `file` as page `id`, one publication at a time, so a slow read never publishes over a newer one and two publishes
 * never take one version. Each call reads the file when its turn comes; a failed one is reported on stderr and leaves the
 * version served and the calls after it as they were.
 */
function publisher(file: string, storage: ReplyStorage, id: string) {
	let queue: Promise<unknown> = Promise.resolve();
	return (): Promise<{ version: number; changed: boolean }> => {
		const run = queue.then(async () => publish(storage, id, await readFile(file, "utf8")));
		queue = run.catch(() => {});
		return run;
	};
}

/**
 * Whether a watch event naming `changed` may be a change to the file named `name`: a platform may give no name (null), and then
 * any file may have changed; reading it again costs little, since publish skips unchanged HTML.
 */
export const watchedChange = (changed: string | null, name: string) =>
	changed === null || changed === name;

/** Calls `onChange` shortly after each change to `file` (an editor or pack may write it in several steps). */
function watchFile(file: string, onChange: () => void) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const name = basename(file);
	// The directory, not the file: an editor that saves by replacing the file would end a watch on the file itself.
	return watch(dirname(file), (_event, changed) => {
		if (watchedChange(changed, name)) {
			clearTimeout(timer);
			timer = setTimeout(onChange, 150);
		}
	});
}

/**
 * `storage` taking one new reply, for `serve --wait`: replies are admitted one at a time, each checked and committed before
 * the next is looked at. Once one is stored, a retry of it still gets its receipt (200), and any other reply is refused (the
 * handler answers 503), so it stays with its reader, who can send it again, rather than being stored and never printed. A
 * repeated id or a write that fails leaves the place free.
 */
export function oneReply(storage: ReplyStorage): ReplyStorage {
	let taken: string | undefined;
	let queue: Promise<unknown> = Promise.resolve();
	return {
		...storage,
		addReply: (reply) => {
			const admitted = queue.then(async () => {
				if (taken !== undefined && reply.id !== taken) {
					throw new Error("serve --wait has its reply");
				}
				const kept = await storage.addReply(reply);
				if (kept.created) {
					taken = reply.id;
				}
				return kept;
			});
			queue = admitted.catch(() => {});
			return admitted;
		},
	};
}

/** Whether `host` is an address for every interface (0.0.0.0, ::), which no reader can open. */
const anyAddress = (host: string) => host === "0.0.0.0" || host === "::" || host === "[::]";

/**
 * The origin a reader opens for a server listening on `host`: the host itself, or for an any-address this machine's first
 * network IPv4 address (the hostname when it has none).
 */
export function readerOrigin(host: string, port: number): string {
	let name = host;
	if (anyAddress(host)) {
		const lan = Object.values(networkInterfaces())
			.flat()
			.find((a) => a && a.family === "IPv4" && !a.internal);
		name = lan?.address ?? hostname();
	}
	return `http://${name.includes(":") && !name.startsWith("[") ? `[${name}]` : name}:${port}`;
}

/** What a server on `host` says when more than this machine reaches it: anyone may do what `can` says. */
export const networkNote = (host: string, can: string): string[] =>
	host === "127.0.0.1" || host === "localhost" || host === "::1"
		? []
		: [
				`listening on ${host}: anyone who reaches this address can ${can} (no accounts), so keep it to a trusted network`,
			];

/** Why a server did not start: its address or port cannot be listened on. */
export class ListenError extends Error {}

/** Bun.serve on `host` and `port`; throws ListenError when they are taken or not this machine's. */
export function listen(
	host: string,
	port: number,
	fetch: (request: Request, server: Bun.Server<undefined>) => Response | Promise<Response>,
): ReturnType<typeof Bun.serve> {
	try {
		return Bun.serve({ hostname: host, port, fetch });
	} catch (e) {
		throw new ListenError(
			`cannot listen on ${host} port ${port} (${reason(e)}); is another serve running? Pass --port, or a --host this machine has`,
		);
	}
}

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Serves `file` as page `id` until stopped (or, with `wait`, until the next reply); returns the exit code. */
export async function serve(
	file: string,
	{ id, host, port, data, wait }: ServeOptions,
): Promise<number> {
	const files = fileStorage(data);
	let next: (() => void) | undefined;
	const replied = new Promise<void>((resolve) => {
		next = resolve;
	});
	const handle = replyHandler(wait ? oneReply(files) : files, {
		onReply: (reply) => {
			console.log(replyText(data, reply));
			next?.();
		},
	});
	// This page's routes only, and only once it is published: other pages kept in the data directory stay unserved, and their
	// replies are not taken.
	const routes = new Set([pagePath(id), repliesPath(id)]);
	let ready = false;
	const fetch = (request: Request) =>
		ready && routes.has(new URL(request.url).pathname)
			? handle(request)
			: new Response("Not found\n", { status: 404 });
	// Listening before publishing: a serve that cannot listen (another serves this port) changes nothing that one serves.
	let server: ReturnType<typeof Bun.serve>;
	try {
		server = listen(host, port, fetch);
	} catch (e) {
		console.error(`error: ${reason(e)}`);
		return 1;
	}
	const republish = publisher(file, files, id);
	// Watching before the first read: a change between the two is published after it.
	const watcher = watchFile(file, () => {
		republish().then(
			({ version, changed }) => changed && console.error(`published ${id} version ${version}`),
			(e) =>
				console.error(
					`error: ${file} not published (${reason(e)}); still serving the last version`,
				),
		);
	});
	let version: number;
	try {
		({ version } = await republish());
	} catch (e) {
		watcher.close();
		await server.stop(true);
		console.error(`error: ${file}: ${reason(e)}`);
		return 2;
	}
	ready = true;
	const origin = readerOrigin(host, server.port ?? port);
	console.error(
		[
			`serving ${id} version ${version} at ${origin}${pagePath(id)}`,
			...networkNote(host, "read the page and post replies"),
			`replies are kept in ${data}/${id}; a copy opened elsewhere posts with replyTo: ${origin}${repliesPath(id)}`,
			wait
				? "waiting for the next reply"
				: "printing each reply as it arrives; the page republishes when the file changes; Ctrl-C stops",
		].join("\n"),
	);
	if (!wait) {
		await new Promise(() => {});
	}
	await replied;
	watcher.close();
	// Graceful: the request that delivered the reply still gets its response.
	await server.stop();
	return 0;
}

export interface HubOptions {
	/** The address to listen on; 127.0.0.1 keeps it to this machine. */
	host: string;
	port: number;
	data: string;
}

/** A page the hub serves, at its current version. */
export interface HubPage {
	id: string;
	file: string;
	version: number;
	title: string;
}

export interface HubServer {
	server: ReturnType<typeof Bun.serve>;
	origin: string;
	pages: () => HubPage[];
	close: () => Promise<void>;
}

/** The page id a file's name gives: lowercase, accents dropped, anything else an id cannot hold a hyphen. */
function hubId(file: string): string {
	const id = basename(file, extname(file))
		.normalize("NFKD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[^a-z0-9_-]+/g, "-")
		.replace(/^[-_]+/, "")
		.slice(0, 64)
		.replace(/-+$/, "");
	if (!PAGE_ID.test(id)) {
		throw new Error("its name gives no page id: rename it with letters a-z or digits");
	}
	return id;
}

const titleOf = (html: string) =>
	unescapeHtml(/<title>([^<]*)<\/title>/i.exec(html)?.[1] ?? "").trim();

const isHtml = (path: string) => extname(path).toLowerCase() === ".html";

/** The .html files straight in `dir`, by name; none while a build has it removed. */
const htmlFiles = (dir: string) =>
	(existsSync(dir) ? readdirSync(dir) : [])
		.filter(isHtml)
		.sort()
		.map((name) => join(dir, name))
		.filter((file) => statSync(file, { throwIfNoEntry: false })?.isFile());

/**
 * The pages of `named` files and of whatever .html files `dirs` hold, published to `storage`. `sync` brings them up to date, one
 * run at a time. The first run throws on a page that cannot be served; a later one reports it on stderr, once, and leaves the
 * version served. Two files whose names give one id are refused rather than numbered, since a number would depend on what else
 * is there, and an id's versions and replies outlive the run.
 */
function hubPages(named: string[], dirs: string[], storage: ReplyStorage) {
	const pages = new Map<string, HubPage>();
	const said = new Map<string, string>();
	const say = (file: string, message: string) => {
		if (said.get(file) !== message) {
			said.set(file, message);
			console.error(message);
		}
	};
	const isServed = (file: string) => [...pages.values()].some((page) => page.file === file);
	/** What to publish `file` as, with its id claimed in `ids`; undefined for a file in a directory that is no page of ours. */
	const read = async (file: string, ids: Map<string, string>) => {
		const html = await readFile(file, "utf8");
		if (!hasEndpointSlot(html)) {
			if (named.includes(file) || isServed(file)) {
				throw new Error(UNSENDABLE);
			}
			say(file, `skipped ${file}: ${UNSENDABLE}`);
			return undefined;
		}
		const id = hubId(file);
		const owner = ids.get(id) ?? file;
		if (owner !== file) {
			throw new Error(`${owner} is already page "${id}": rename one of them`);
		}
		ids.set(id, file);
		return { id, file, html };
	};
	const dropGone = (files: Set<string>) => {
		for (const { id, file } of [...pages.values()]) {
			if (!files.has(file)) {
				pages.delete(id);
				console.error(`${file} is gone: ${id} is no longer served, its replies are kept`);
			}
		}
	};
	const run = async (first: boolean) => {
		const files = new Set([...named, ...dirs.flatMap(htmlFiles)]);
		dropGone(files);
		const attempt = async <T>(file: string, work: () => Promise<T>): Promise<T | undefined> => {
			try {
				return await work();
			} catch (e) {
				if (first) {
					throw new Error(`${file}: ${reason(e)}`);
				}
				const kept = isServed(file) ? "; still serving the last version" : "";
				say(file, `error: ${file} not published (${reason(e)})${kept}`);
				return undefined;
			}
		};
		// All read before any is published, so a hub that refuses to start has published nothing.
		const ids = new Map([...pages.values()].map(({ id, file }) => [id, file]));
		const ready: { id: string; file: string; html: string }[] = [];
		for (const file of files) {
			const page = await attempt(file, () => read(file, ids));
			if (page) {
				ready.push(page);
			}
		}
		for (const { id, file, html } of ready) {
			await attempt(file, async () => {
				const { version, changed } = await publish(storage, id, html);
				const added = !pages.has(id);
				pages.set(id, { id, file, version, title: titleOf(html) || id });
				said.delete(file);
				if (!first && (changed || added)) {
					console.error(`published ${id} version ${version}`);
				}
			});
		}
	};
	let queue: Promise<unknown> = Promise.resolve();
	return {
		list: () => [...pages.values()].sort((a, b) => (a.id < b.id ? -1 : 1)),
		sync: (first = false): Promise<void> => {
			const synced = queue.then(() => run(first));
			queue = synced.catch(() => {});
			return synced;
		},
		settled: () => queue,
	};
}

/** The hub's index: every page by title, with its id and version. */
function hubIndex(pages: HubPage[]): Response {
	const items = pages
		.map(
			({ id, title, version }) =>
				`<li><a href="${pagePath(id)}">${escapeHtml(title)}</a> <span>${id} · version ${version}</span></li>`,
		)
		.join("\n");
	return new Response(
		`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Pages</title><link rel="icon" href="data:,">
<style>:root{color-scheme:light dark}body{max-width:66ch;margin:48px auto;padding:0 16px;font:16px/1.5 system-ui,sans-serif}h1{font-size:24px}ul{margin:0;padding:0;list-style:none}li{padding:12px 0;border-top:1px solid light-dark(#ddd,#333)}span{display:block;font-size:13px;color:light-dark(#555,#aaa)}</style></head>
<body><h1>Pages</h1>
${items ? `<ul>\n${items}\n</ul>` : "<p>No pages yet.</p>"}
</body></html>
`,
		{ headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
	);
}

/**
 * Serves the packed pages `targets` name, files or directories, each at its own URL with an index at `/`, and publishes them
 * again as their files change. Prints each reply on stdout. Throws ListenError when it cannot listen, and an Error naming the
 * file for a page it cannot serve.
 */
export async function startHubServer(
	targets: string[],
	{ host, port, data }: HubOptions,
): Promise<HubServer> {
	const paths = [...new Set(targets.map((target) => resolve(target)))];
	const dirs = paths.filter((path) => statSync(path).isDirectory());
	const named = paths.filter((path) => !dirs.includes(path));
	const files = fileStorage(data);
	const pages = hubPages(named, dirs, files);
	const handle = replyHandler(files, { onReply: (reply) => console.log(replyText(data, reply)) });
	// Only the pages the hub lists: others kept in the data directory stay unserved, and their replies are not taken.
	const fetch = (request: Request) => {
		const { pathname } = new URL(request.url);
		if (pathname === "/") {
			return hubIndex(pages.list());
		}
		return pages.list().some(({ id }) => pathname === pagePath(id) || pathname === repliesPath(id))
			? handle(request)
			: new Response("Not found\n", { status: 404 });
	};
	// As in serve: listening before publishing, and watching before the first read.
	const server = listen(host, port, fetch);
	const sync = (first = false) => {
		// A served directory's parent too: a build that removes the directory and makes it again is followed there.
		watching.restart([...dirs, ...paths.map((path) => dirname(path))]);
		return pages.sync(first);
	};
	const watching = watchDirs(
		() => {
			sync().catch((e) => console.error(`error: ${reason(e)}; still serving the last versions`));
		},
		(path) => isHtml(path) || paths.includes(path),
	);
	const close = async () => {
		watching.close();
		await server.stop(true);
		await pages.settled();
	};
	try {
		await sync(true);
	} catch (e) {
		await close();
		throw e;
	}
	return { server, origin: readerOrigin(host, server.port ?? port), pages: pages.list, close };
}

/** Runs the hub until a signal stops it; returns the exit code when it cannot start. */
export async function serveHub(targets: string[], options: HubOptions): Promise<number> {
	let hub: HubServer;
	try {
		hub = await startHubServer(targets, options);
	} catch (e) {
		console.error(`error: ${reason(e)}`);
		return e instanceof ListenError ? 1 : 2;
	}
	cleanUpOnSignal(hub.close);
	const pages = hub.pages();
	console.error(
		[
			`serving ${pages.length} page${pages.length === 1 ? "" : "s"} at ${hub.origin}/`,
			...pages.map(({ id, version }) => `  ${id} version ${version}: ${hub.origin}${pagePath(id)}`),
			...networkNote(options.host, "read the pages and post replies"),
			`replies are kept in ${options.data}/<page id>`,
			"printing each reply as it arrives; a page republishes when its file changes; Ctrl-C stops",
		].join("\n"),
	);
	await new Promise(() => {});
	return 0;
}
