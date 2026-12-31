/**
 * `dev`: serves an .mdx page while it is written. The page is packed in memory, packed again on each change in its directory or
 * in one a file it reads lies in, and open tabs reload; a pack that fails shows its error over the last page that packed. It
 * writes no file. What it says goes to stderr.
 */
import { readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { CORE_ROOT, type FileRead, pack } from "@fig/core";
import { escapeHtml } from "@fig/core/internal/escape.ts";
import { cleanUpOnSignal } from "@fig/core/internal/on-signal.ts";
import { ListenError, listen, networkNote, readerOrigin } from "@fig/core/internal/reply/serve.ts";
import { watchDirs } from "@fig/core/internal/watch-dirs.ts";

export interface DevOptions {
	/** The address to listen on; 127.0.0.1 keeps it to this machine. */
	host: string;
	port: number;
}

export interface DevServer {
	server: ReturnType<typeof Bun.serve>;
	url: string;
	close: () => Promise<void>;
}

const EVENTS = "/__fig_dev";

/**
 * The script a served page listens with. `build` names what it was served as: the server says its own on every connection, so a
 * tab that missed a reload (it was still loading, or the server restarted) catches up. EventSource also fires "error", without
 * data, when it loses the connection. The overlay is in a shadow tree, so neither it nor the page restyles the other.
 */
const devScript = (build: string) => `<script>(() => {
	const source = new EventSource("${EVENTS}");
	source.addEventListener("build", (e) => { if (e.data !== ${JSON.stringify(build)}) location.reload(); });
	source.addEventListener("reload", () => location.reload());
	let overlay;
	source.addEventListener("error", (e) => {
		if (typeof e.data !== "string") return;
		const page = document.getElementById("fig-dev-error");
		if (page) { page.textContent = e.data; return; }
		overlay?.remove();
		overlay = document.createElement("div");
		overlay.style.cssText = "position:fixed;inset:0 0 auto;z-index:2147483647";
		const root = overlay.attachShadow({ mode: "open" });
		const style = document.createElement("style");
		style.textContent = "section{display:flex;gap:16px;align-items:start;max-height:50vh;overflow:auto;padding:12px 16px;background:#7f1d1d;color:#fff;font:14px/1.5 ui-monospace,monospace}pre{flex:1;min-width:0;margin:0;font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}button{padding:4px 12px;border:1px solid;border-radius:6px;background:none;color:inherit;font:inherit;cursor:pointer}";
		const box = document.createElement("section");
		box.setAttribute("role", "alert");
		const text = document.createElement("pre");
		text.textContent = e.data;
		const close = document.createElement("button");
		close.textContent = "Dismiss";
		close.onclick = () => overlay.remove();
		box.append(text, close);
		root.append(style, box);
		document.body.append(overlay);
	});
})();</script>`;

/** What `/` serves while the page has never packed. */
const errorPage = (name: string, message: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(name)}: pack failed</title>
<style>:root{color-scheme:light dark}body{max-width:80ch;margin:48px auto;padding:0 16px;font:16px/1.5 system-ui,sans-serif}h1{font-size:20px}pre{font:14px/1.5 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere}</style></head>
<body><h1>${escapeHtml(name)} did not pack</h1><pre id="fig-dev-error">${escapeHtml(message)}</pre><p>This page reloads when it does.</p></body></html>`;

/** `html` with the dev script as the last thing in its body. */
function withScript(html: string, build: string): string {
	const end = html.lastIndexOf("</body>");
	const at = end < 0 ? html.length : end;
	return html.slice(0, at) + devScript(build) + html.slice(at);
}

/** One server-sent event; each line of `data` is a field of its own, which the browser joins again. */
const sseEvent = (name: string, data: string) =>
	`event: ${name}\n${data
		.split(/\r\n|\r|\n/)
		.map((line) => `data: ${line}\n`)
		.join("")}\n`;

const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
const isDirectory = (path: string) =>
	statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;

/** The directories of the author's files a pack read. */
const readDirs = (page: string, reads: FileRead[]) =>
	reads
		.map(({ from = page, spec, to }) => dirname(to ?? resolve(dirname(from), spec)))
		.filter((dir) => !`${dir}${sep}`.startsWith(`${CORE_ROOT}${sep}`));

/** A file as a page, its modules or its CSS name one: an import, a src, a Markdown image or link, a url() or the look. */
const NAMED = /(?:\b(?:from|import)\s*|\bsrc=|\burl\(\s*|\]\(|^look:\s*)["']?([^"'()\s]+)/gm;

/**
 * The directories of the files `page` names, followed as written: known before a pack, and when it fails, which says nothing of
 * what it read. A name too many only watches a directory too many.
 */
function namedDirs(page: string): string[] {
	const dirs = new Set([dirname(page)]);
	const files = new Set([page]);
	for (const file of files) {
		const code = isFile(file) ? readFileSync(file, "utf8") : "";
		for (const [, spec = ""] of code.matchAll(NAMED)) {
			if (/^(?:[a-z]+:|#|\/\/)/i.test(spec)) {
				continue;
			}
			const path = resolve(dirname(file), spec);
			dirs.add(dirname(path));
			if (isDirectory(path)) {
				dirs.add(path);
			}
			const found = [
				path,
				`${path}.ts`,
				`${path}.tsx`,
				`${path}.js`,
				`${path}.jsx`,
				`${path}.mjs`,
				join(path, "index.ts"),
				join(path, "index.tsx"),
				join(path, "index.js"),
				join(path, "index.jsx"),
				join(path, "index.mjs"),
			].find(isFile);
			if (found && /\.(?:mdx|css|[cm]?[jt]sx?)$/.test(found)) {
				dirs.add(dirname(found));
				files.add(found);
			}
		}
	}
	return [...dirs];
}

/** The open tabs' event streams; `greeting` is what a tab gets when it connects. */
function eventStreams(greeting: () => string) {
	const clients = new Set<ReadableStreamDefaultController<string>>();
	return {
		connect() {
			let client: ReadableStreamDefaultController<string> | undefined;
			const stream = new ReadableStream<string>({
				start(controller) {
					client = controller;
					clients.add(controller);
					controller.enqueue(greeting());
				},
				cancel() {
					if (client) {
						clients.delete(client);
					}
				},
			});
			return new Response(stream.pipeThrough(new TextEncoderStream()), {
				headers: { "content-type": "text/event-stream", "cache-control": "no-store" },
			});
		},
		send(event: string) {
			for (const client of clients) {
				client.enqueue(event);
			}
		},
		close() {
			for (const client of clients) {
				client.close();
			}
			clients.clear();
		},
	};
}

/** The page as last packed, its error when that failed, and the tabs that follow it. */
function devPage(path: string) {
	const name = basename(path);
	const started = Date.now().toString(36);
	let builds = 0;
	let html: string | undefined;
	let error: string | undefined;
	const build = () => `${started}-${builds}`;
	const streams = eventStreams(
		() => sseEvent("build", build()) + (error === undefined ? "" : sseEvent("error", error)),
	);
	return {
		streams,
		html: () => withScript(html ?? errorPage(name, error ?? ""), build()),
		packed(next: string) {
			// A change that leaves the page as it is (an artifact written beside it) keeps the reader's place.
			if (next !== html || error !== undefined) {
				html = next;
				error = undefined;
				builds++;
				streams.send(sseEvent("reload", build()));
			}
		},
		failed(message: string) {
			error = message;
			streams.send(sseEvent("error", message));
		},
	};
}

/** Packs `mdxPath`, serves it and follows its files; throws ListenError when it cannot listen. */
export async function startDevServer(
	mdxPath: string,
	{ host, port }: DevOptions,
): Promise<DevServer> {
	const path = resolve(mdxPath);
	const page = devPage(path);
	let closed = false;
	let read: string[] = [];
	const repack = async () => {
		if (closed) {
			return;
		}
		// Watching before reading, so a change during the pack is packed after it.
		watching.restart([...namedDirs(path), ...read]);
		const start = performance.now();
		const took = () => `${Math.round(performance.now() - start)} ms`;
		try {
			const { html, warnings, reads } = await pack(path);
			if (!closed) {
				read = readDirs(path, reads);
				watching.add(read);
				console.error(
					[`packed ${mdxPath} in ${took()}`, ...warnings.map((w) => `warning: ${w}`)].join("\n"),
				);
				page.packed(html);
			}
		} catch (e) {
			// A file caught halfway through a save can fail in more ways than a PackError; the next change packs again.
			const message = e instanceof Error ? e.message : String(e);
			if (!closed) {
				console.error(`pack failed after ${took()}:\n${message}`);
				page.failed(message);
			}
		}
	};
	let queue: Promise<void> = Promise.resolve();
	const enqueue = () => {
		queue = queue.then(repack);
		return queue;
	};
	const watching = watchDirs(enqueue);
	const fetch = (
		request: Request,
		server: { timeout(request: Request, seconds: number): void },
	) => {
		const { pathname } = new URL(request.url);
		if (pathname === EVENTS) {
			server.timeout(request, 0);
			return page.streams.connect();
		}
		return pathname === "/"
			? new Response(page.html(), {
					headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
				})
			: new Response("Not found\n", { status: 404 });
	};
	await enqueue();
	let server: ReturnType<typeof Bun.serve>;
	try {
		server = listen(host, port, fetch);
	} catch (e) {
		closed = true;
		watching.close();
		throw e;
	}
	return {
		server,
		url: `${readerOrigin(host, server.port ?? port)}/`,
		close: async () => {
			closed = true;
			watching.close();
			page.streams.close();
			await server.stop(true);
			await queue;
		},
	};
}

/** Runs the dev server until a signal stops it; returns the exit code when it cannot listen. */
export async function dev(mdxPath: string, options: DevOptions): Promise<number> {
	let running: DevServer;
	try {
		running = await startDevServer(mdxPath, options);
	} catch (e) {
		if (!(e instanceof ListenError)) {
			throw e;
		}
		console.error(`error: ${e.message}`);
		return 1;
	}
	cleanUpOnSignal(running.close);
	console.error(
		[
			`serving ${mdxPath} at ${running.url}`,
			...networkNote(options.host, "read the page"),
			"the page reloads when its files change; Ctrl-C stops",
		].join("\n"),
	);
	await new Promise(() => {});
	return 0;
}
