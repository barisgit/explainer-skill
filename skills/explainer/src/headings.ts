/**
 * The kit's own heading face (kit/headings/): which of its files a page carries. A page whose frontmatter `display` or look sets
 * the headings' face carries none; any other carries the Latin file, the Latin Extended-A file only when it holds such a
 * letter, and the italic of each only when a heading marks an accent phrase with an em, so a page does not pay for letters it
 * never draws.
 */
import { readFileSync } from "node:fs";
import { lookFile } from "./looks.ts";

/** A letter of kit/headings/latin-ext.css's unicode-range, written as it is or as the escape a bundler makes of it. */
const EXTENDED =
	/[\u0100-\u017f\u0218-\u021b\u1e9e]|\\u(?:01[0-7][0-9a-fA-F]|021[89abAB]|1[eE]9[eE])/;

/** An em inside an h1 or h2 of the prerendered page: the accent phrase, which the kit sets in italic. */
const ACCENT_PHRASE = /<h[12]\b[^>]*>(?:(?!<\/h[12]>)[\s\S])*?<em\b/;

/** Whether look `name` sets the headings' face itself. */
const lookHeadings = (name: string): boolean =>
	/--font-display\s*:/.test(readFileSync(lookFile(name), "utf8"));

/**
 * The kit:headings/<name>.css files of a page with this frontmatter, whose text (its prerendered HTML and its client code, which
 * may draw a heading later) is `text`. A heading that client code draws with an em of its own stays upright in the accent.
 * A page that overrides --font-display in its own CSS still carries these files: nothing reads its CSS for that. Its em stays
 * upright when its face has no italic, since the body sets font-synthesis: none.
 */
export function headingFaces(front: { display?: unknown; look?: string }, text: string): string[] {
	if (front.display !== undefined || (front.look !== undefined && lookHeadings(front.look))) {
		return [];
	}
	const subsets = ["latin", ...(EXTENDED.test(text) ? ["latin-ext"] : [])];
	return ACCENT_PHRASE.test(text)
		? [...subsets, ...subsets.map((subset) => `${subset}-italic`)]
		: subsets;
}
