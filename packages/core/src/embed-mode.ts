/** pack's embed option: what a page shown in a host's iframe (@fig/embed's mountFig) needs changed at pack time. The rest is kit/embed.ts and embed.css. */

export interface PackOptions {
	/** A trusted lesson mounted directly in the host DOM, instead of an HTML document. */
	inline?: boolean;
	/** Packs the page for mountFig: it reports its height and the reader's answers to its host and takes the host's look. */
	embed?: boolean;
	/** With `embed`: "bare" starts without the page's title, contents rail and reader bar; "full", the default, with them. */
	chrome?: "full" | "bare";
}

/** The attributes `<html>` carries for `options`; none for a page that stands alone. */
export const embedAttributes = ({ embed, chrome }: PackOptions): string =>
	embed ? ` data-embed${chrome === "bare" ? ' data-embed-chrome="bare"' : ""}` : "";

const HTML_TAG = /^\s*(?:<!doctype\s+html>\s*)?<html\b([^>]*)>/i;
const BARE_CHROME = /\bdata-embed-chrome="bare"/i;

/** The embed options a packed page was built with, read from its opening `<html>` tag. */
export function readEmbedOptions(html: string): PackOptions {
	const attrs = HTML_TAG.exec(html)?.[1] ?? "";
	if (!/\bdata-embed(?:\s|$|=)/i.test(attrs)) {
		return {};
	}
	return BARE_CHROME.test(attrs) ? { embed: true, chrome: "bare" } : { embed: true };
}

/** A CSS url(), kept as it is, or a length in a height unit of the window; not such a text inside a name (`.h-60vh`, `.h-\[60vh\]`). */
const HEIGHT =
	/url\((?:"[^"]*"|'[^']*'|[^)]*)\)|(?<![\w.#]|[\w-]-|\\.)(\d+(?:\.\d+)?|\.\d+)[sdl]?vh\b/gi;
/** 1vh of the window an embedded page is laid out for: 800 px tall. */
const VH = 8;

/**
 * `css` with every length in vh, svh, lvh or dvh as px of an 800 px window. The iframe is as tall as the page, so a size taken from
 * its window follows the page's own height: a figure held to 60svh would shrink to fit the page around it, and gaps of 40vh would grow it without end.
 * kit/embed.ts does the same to the style attributes the page's code writes.
 */
export const fixWindowHeights = (css: string): string =>
	css.replace(HEIGHT, (whole, n?: string) =>
		n === undefined ? whole : `${+(Number(n) * VH).toFixed(3)}px`,
	);

/**
 * The page's body as `options` ask for it. An embedded page does not scroll in its iframe, so nothing would step a
 * `.scrolly.pinned` and its player would stay hidden: it becomes a plain `.scrolly`, which keeps its player where the page cannot
 * scroll.
 */
export async function embedBody(html: string, { embed }: PackOptions): Promise<string> {
	if (!embed) {
		return html;
	}
	return new HTMLRewriter()
		.on(".scrolly.pinned", {
			element(el) {
				const classes = (el.getAttribute("class") ?? "").split(/\s+/);
				el.setAttribute("class", classes.filter((name) => name !== "pinned").join(" "));
			},
		})
		.transform(new Response(html))
		.text();
}
