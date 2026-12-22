import { escapeHtml, unescapeHtml } from "../escape.ts";

/** Marks left in a formula until all of it is read: after a script, round a fraction (after a root), and in what no line can say. */
const [END, OPEN, CLOSE, UNSAID] = ["\uE000", "\uE001", "\uE002", "\uE003"];
const MARKS = new RegExp(`[${END}${OPEN}${CLOSE}${UNSAID}]`, "gu");
/** Signs a fraction can stand next to and still read as one term. */
const SIGNS = "\\s=≠≈≡<>≤≥+−±→,;⋅×";
/** Where a line would say another formula: a script, fraction or root that runs into the next term, or a fraction into the last. */
const MISREAD = new RegExp(
	`${UNSAID}|${END}\u2061?[\\p{L}\\p{N}^_]|[^([${SIGNS}]\\s*${OPEN}|${CLOSE}\\s*[^)\\].${SIGNS}]`,
	"u",
);

/** A number or one sign, after a ^ or a √; elsewhere also letters that read as one (dt, out), with or without a subscript. */
const ONE_SIGN = /^(?:[\p{N}.,]*|.)$/u;
const ONE_TERM = /^(?:[\p{N}.,]*|.|\p{L}+(?:_[\p{L}\p{N}]+)?)$/u;
/** A formula part as it reads in a line: anything but one term stands in parentheses, so 1 over 2πf is 1/(2πf). */
const part = (text = "", one = ONE_TERM) =>
	one.test(text.replace(MARKS, "")) ? text : `(${text})`;

/** The MathML elements that read in a line as their children do, one after another. */
const JOINED = new Set(["mi", "mn", "mo", "mtext", "mrow", "mstyle", "mpadded"]);
/** How those whose layout says something read in a line, given the texts of their children; a line cannot say the rest. */
const IN_LINE: Record<string, (parts: string[]) => string> = {
	mfrac: ([over, under]) => `${OPEN}${part(over)}/${part(under)}${CLOSE}`,
	msqrt: (parts) => `√${part(parts.join(""), ONE_SIGN)}${CLOSE}`,
	msub: ([base, sub]) => `${base}_${part(sub)}${END}`,
	msup: ([base, sup = ""]) =>
		/^[′″‴]+$/.test(sup) ? `${base}${sup}` : `${base}^${part(sup, ONE_SIGN)}${END}`,
	msubsup: ([base, sub, sup]) => `${base}_${part(sub)}^${part(sup, ONE_SIGN)}${END}`,
	mspace: () => " ",
};
/** How the MathML element `el` reads in a line; the white space a page's own MathML has between elements is no child. */
function inLine(el: HTMLRewriterTypes.Element): (parts: string[]) => string {
	// A fraction whose line has no thickness is a binomial.
	const say = el.hasAttribute("linethickness") ? undefined : IN_LINE[el.tagName];
	const rest = JOINED.has(el.tagName) ? "" : UNSAID;
	return (parts) =>
		say ? say(parts.filter((text) => !/^\s+$/.test(text))) : parts.join("") + rest;
}

/**
 * Makes `rewriter` call `read` with the text of each element `selector` matches, as a reader takes it in, where plain text is all
 * there is room for (the page's <title>, a Question's name): the rendered text on one line, a formula with the signs its layout
 * stands for (V_out, a/b), or as its TeX source (data-tex) where that would misstate it (a matrix, 1/2x), a line break as a space
 * and no footnote number.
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
		.on("math", {
			element(el) {
				const tex = unescapeHtml(el.getAttribute("data-tex") ?? "");
				gather(el, (parts) => {
					const line = parts.join("");
					return (MISREAD.test(line) && tex) || line.replace(MARKS, "");
				});
			},
		})
		.on("math *", { element: (el) => gather(el, inLine(el)) });
}

const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"];
/** What the text of a heading's elements misreads. */
const SPECIAL = ["math", "br", "[data-footnote-ref]"];

/**
 * The page's HTML with its text on each heading that holds a formula, a line break or a footnote number (data-plain), for
 * whatever names the heading (the navigation, search, a reply), where the text of its elements would read "at H1+H22 m1".
 */
export async function plainHeadings(html: string): Promise<string> {
	const texts: (string | undefined)[] = [];
	let special = false;
	await onHeadingText(new HTMLRewriter(), HEADINGS.join(), (text) => {
		texts.push(special ? text : undefined);
		special = false;
	})
		.on(HEADINGS.flatMap((h) => SPECIAL.map((el) => `${h} ${el}`)).join(), {
			element() {
				special = true;
			},
		})
		.transform(new Response(html))
		.text();
	return new HTMLRewriter()
		.on(HEADINGS.join(), {
			element(el) {
				const text = texts.shift();
				if (text !== undefined) {
					el.setAttribute("data-plain", escapeHtml(text));
				}
			},
		})
		.transform(new Response(html))
		.text();
}
