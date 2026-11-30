/**
 * The kit's own heading face (kit/headings/): which of its files a page carries. A page whose frontmatter `display` or look sets
 * the headings' face carries none; any other carries the Latin file, and the Latin Extended-A file only when it holds such a
 * letter, so an English page does not pay for letters it never draws.
 */
import { readFileSync } from "node:fs";
import { lookFile } from "./looks.ts";

/** A letter of kit/headings/latin-ext.css's unicode-range, written as it is or as the escape a bundler makes of it. */
const EXTENDED =
	/[\u0100-\u017f\u0218-\u021b\u1e9e]|\\u(?:01[0-7][0-9a-fA-F]|021[89abAB]|1[eE]9[eE])/;

/** Whether look `name` sets the headings' face itself. */
const lookHeadings = (name: string): boolean =>
	/--font-display\s*:/.test(readFileSync(lookFile(name), "utf8"));

/**
 * The kit:headings/<name>.css files of a page with this frontmatter, whose text (its prerendered HTML and its client code, which
 * may draw a heading later) is `text`.
 */
export function headingFaces(front: { display?: unknown; look?: string }, text: string): string[] {
	if (front.display !== undefined || (front.look !== undefined && lookHeadings(front.look))) {
		return [];
	}
	return ["latin", ...(EXTENDED.test(text) ? ["latin-ext"] : [])];
}
