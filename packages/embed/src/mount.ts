/** The host's side of an embedded page: an iframe that takes the page's height, follows the host's look and reports what the reader does. */
import {
	type FigAnswerEvent,
	type FigChrome,
	type FigFrameEvent,
	type FigHostCommand,
	type FigReplyDetail,
	type FigScheme,
	isCssTokenName,
	isFigFrameEvent,
} from "./bridge.ts";

/**
 * The page to show: its HTML, or where it is served. `html` wins when both are given. The answers a page keeps for the reader's
 * return are stored by its address, and every page given as `html` has the same one: pass `id` in options (or mount by `url`)
 * when a host shows several figs so their saved answers stay separate.
 */
export interface FigSource {
	html?: string;
	url?: string;
}

export interface MountFigOptions {
	/** Storage key for an embedded page given as `html`, so several inline figs on one host keep their saved answers apart. */
	id?: string;
	/** "auto" follows the device. Left out, the page keeps its own scheme. */
	scheme?: FigScheme;
	/** Kit tokens to set in the page, such as `{ "--accent": "#06c" }`. */
	tokens?: Record<string, string>;
	chrome?: FigChrome;
	/** The iframe's accessible name; the page's title when left out. */
	title?: string;
	/** The least height in px, and the height until the page reports its own; 120 by default. */
	minHeight?: number;
	/**
	 * The iframe's sandbox attribute; none by default, so a page given as `html` runs with the host's origin. Give "allow-scripts" for a
	 * page you did not make: it then has an origin of its own and keeps no answers.
	 */
	sandbox?: string;
	onReady?: (info: { height: number; title: string }) => void;
	onResize?: (height: number) => void;
	onAnswer?: (answer: FigAnswerEvent) => void;
	onReply?: (detail: FigReplyDetail) => void;
	onNavigate?: (hash: string) => void;
}

export interface MountedFig {
	iframe: HTMLIFrameElement;
	setScheme(scheme: FigScheme): void;
	/** Sets these tokens over those set before; an empty value gives a token back to the page. */
	setTokens(tokens: Record<string, string>): void;
	setChrome(chrome: FigChrome): void;
	/** Removes the iframe and stops listening. */
	destroy(): void;
}

const DEFAULT_MIN_HEIGHT = 120;

const HTML_OPEN = /^(\s*(?:<!doctype\s+html>\s*)?<html\b[^>]*?)(>)/i;
const KEEP_KEY_ATTR = /\sdata-keep-key=(?:"[^"]*"|'[^']*'|[^\s>]+)/i;
const escapeAttr = (text: string) =>
	text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** Stamps `data-keep-key` onto the document's opening `<html>` tag so `kit/keep.ts` isolates this inline fig's saved state. */
function withKeepKey(html: string, id: string): string {
	return html.replace(
		HTML_OPEN,
		(_, open: string, close: string) =>
			`${open.replace(KEEP_KEY_ATTR, "")} data-keep-key="${escapeAttr(id)}"${close}`,
	);
}

function createFrame(source: FigSource | string, options: MountFigOptions, minHeight: number) {
	const iframe = document.createElement("iframe");
	Object.assign(iframe.style, {
		width: "100%",
		border: "0",
		display: "block",
		overflow: "hidden",
		height: `${minHeight}px`,
	});
	iframe.title = options.title ?? "";
	if (options.sandbox !== undefined) {
		iframe.setAttribute("sandbox", options.sandbox);
	}
	const { html, url } = typeof source === "string" ? { html: source } : source;
	if (html !== undefined) {
		iframe.srcdoc = options.id ? withKeepKey(html, options.id) : html;
	} else if (url !== undefined) {
		iframe.src = url;
	} else {
		throw new Error("mountFig: give the page's html or its url");
	}
	return iframe;
}

/**
 * What the host has asked of the page. It is sent once the page is ready, whole again if the page loads again, and each later change
 * as it is made.
 */
function hostSettings(iframe: HTMLIFrameElement, options: MountFigOptions) {
	let ready = false;
	let scheme = options.scheme;
	const tokens: Record<string, string> = {};
	const chrome: FigChrome = { ...options.chrome };
	// A page given as html has no URL of its own and a sandboxed one no origin, so no target origin would name them.
	const send = (command: FigHostCommand) => {
		if (ready) {
			iframe.contentWindow?.postMessage(command, "*");
		}
	};
	const setTokens = (given: Record<string, string>) => {
		const named = Object.fromEntries(
			Object.entries(given).filter(([name]) => isCssTokenName(name)),
		);
		Object.assign(tokens, named);
		send({ type: "fig:tokens", tokens: named });
	};
	setTokens(options.tokens ?? {});
	return {
		setTokens,
		setScheme(next: FigScheme) {
			scheme = next;
			send({ type: "fig:scheme", scheme });
		},
		setChrome(next: FigChrome) {
			Object.assign(chrome, next);
			send({ type: "fig:chrome", ...chrome });
		},
		sendAll() {
			ready = true;
			if (scheme) {
				send({ type: "fig:scheme", scheme });
			}
			if (Object.keys(tokens).length) {
				send({ type: "fig:tokens", tokens });
			}
			if (Object.keys(chrome).length) {
				send({ type: "fig:chrome", ...chrome });
			}
		},
	};
}

/**
 * Shows a page packed with `embed: true` in `container`, as tall as its content. A page packed without it shows too, but at the
 * least height and silent.
 */
export function mountFig(
	container: HTMLElement,
	source: FigSource | string,
	options: MountFigOptions = {},
): MountedFig {
	const minHeight = options.minHeight ?? DEFAULT_MIN_HEIGHT;
	const iframe = createFrame(source, options, minHeight);
	const { sendAll, ...setters } = hostSettings(iframe, options);

	const setHeight = (height: number) => {
		iframe.style.height = `${Math.max(minHeight, Math.ceil(height))}px`;
	};
	const receive = (event: FigFrameEvent) => {
		switch (event.type) {
			case "fig:ready":
				sendAll();
				iframe.title = options.title ?? event.title;
				setHeight(event.height);
				return options.onReady?.({ height: event.height, title: event.title });
			case "fig:resize":
				setHeight(event.height);
				return options.onResize?.(event.height);
			case "fig:answer":
				return options.onAnswer?.(event);
			case "fig:reply":
				return options.onReply?.(event.detail);
			case "fig:navigate":
				return options.onNavigate?.(event.hash);
		}
	};
	const onMessage = (event: MessageEvent<unknown>) => {
		if (event.source === iframe.contentWindow && isFigFrameEvent(event.data)) {
			receive(event.data);
		}
	};
	window.addEventListener("message", onMessage);
	container.append(iframe);

	return {
		iframe,
		...setters,
		destroy() {
			window.removeEventListener("message", onMessage);
			iframe.remove();
		},
	};
}
