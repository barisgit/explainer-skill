import { unescapeHtml } from "../escape.ts";

/** A number, or a name with or without a subscript. */
const ONE_TERM = /^(?:[\p{N}.,]*|\p{L}+(?:_[\p{L}\p{N}]+)?)$/u;
/** A formula part as it reads in a line: anything but one term stands in parentheses, so 1 over 2πf is 1/(2πf). */
const part = (text = "") => (ONE_TERM.test(text) ? text : `(${text})`);
/** What stands over a letter without being a value of its own: a hat, a bar, an arrow. */
const ACCENT = /^[\p{Lm}\p{M}\p{P}\p{S}]$/u;

/** How the MathML elements whose layout says something read in a line, given the texts of their children; the rest join them. */
const IN_LINE: Record<string, (parts: string[]) => string> = {
	mfrac: ([over, under]) => `${part(over)}/${part(under)}`,
	msqrt: (parts) => `√${part(parts.join(""))}`,
	mroot: ([base, index]) => `${part(base)}^(1/${part(index)})`,
	msub: ([base, sub]) => `${base}_${part(sub)}`,
	munder: ([base, under]) => `${base}_${part(under)}`,
	msup: ([base, sup = ""]) => (/^[′″‴]+$/.test(sup) ? `${base}${sup}` : `${base}^${part(sup)}`),
	mover: ([base, over = ""]) => (ACCENT.test(over) ? `${base}${over}` : `${base}^${part(over)}`),
	msubsup: ([base, sub, sup]) => `${base}_${part(sub)}^${part(sup)}`,
	munderover: ([base, under, over]) => `${base}_${part(under)}^${part(over)}`,
	mspace: () => " ",
};

/**
 * Makes `rewriter` call `read` with the text of each element `selector` matches, as a reader takes it in, where plain text is all
 * there is room for (the page's <title>, a Question's name): the rendered text on one line, a formula with the signs its layout
 * stands for (V_out, a/b), a line break as a space and no footnote number.
 */
export function onHeadingText(
	rewriter: HTMLRewriter,
	selector: string,
	read: (text: string) => void,
): HTMLRewriter {
	/** The texts gathered in the heading, then in each open formula element or footnote link inside it. */
	const open: string[][] = [];
	const add = (text: string) => void open.at(-1)?.push(text);
	/** Gathers what `el` holds and hands it, as `say` writes it, to what `el` is in. */
	const gather = (el: HTMLRewriterTypes.Element, say: (parts: string[]) => string) => {
		if (!open.length) {
			return;
		}
		const parts: string[] = [];
		open.push(parts);
		el.onEndTag(() => {
			open.pop();
			add(say(parts));
		});
	};
	return rewriter
		.on(selector, {
			element(el) {
				const parts: string[] = [];
				open.push(parts);
				el.onEndTag(() => {
					open.pop();
					read(parts.join("").replace(/\s+/g, " ").trim());
				});
			},
			text(chunk) {
				if (chunk.text) {
					add(unescapeHtml(chunk.text));
				}
			},
		})
		.on("br", { element: () => add(" ") })
		.on("[data-footnote-ref]", { element: (el) => gather(el, () => "") })
		.on("math *", {
			element: (el) => gather(el, IN_LINE[el.tagName] ?? ((parts) => parts.join(""))),
		});
}
