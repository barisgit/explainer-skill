import { unescapeHtml } from "../escape.ts";
import { runKitPart } from "../kit.ts";
import type { PlacedRecord } from "../ref-states.ts";
import { plainHeadings } from "./heading-text.ts";

/** A block of a record: its level as a heading, 0 for none. */
interface Block {
	level: number;
}

/** The rules search reads a page by (kit/parts/search/text.ts), as this file uses them. */
interface SearchText {
	SKIP: string;
	BLOCKS: string;
	PART: string;
	CELLS: string;
	clean(text: string): string;
	join(
		pieces: { el: Block; cell: unknown; apart: boolean; text: string; node: null }[],
	): { el: Block; text: string }[];
}

/** What the text directly in an element belongs to. */
interface Inside {
	skipped?: boolean;
	part?: Block;
	block?: Block;
	cell?: object;
}

/** The texts of a record's HTML as search reads them in the browser: its blocks, each with its level when it is a heading. */
function linesOf(html: string, { SKIP, BLOCKS, PART, CELLS, clean, join }: SearchText) {
	const pieces: Parameters<SearchText["join"]>[0] = [];
	let inside: Inside = {};
	let apart = false;
	const rewriter = new HTMLRewriter().on("*", {
		element(el) {
			apart ||= el.tagName === "br";
			const around = inside;
			if (el.canHaveContent) {
				el.onEndTag(() => {
					inside = around;
				});
			}
		},
	});
	/** Notes what an element is until its end, which the handler above, being first, has kept what is around it for. */
	const note = (selector: string, what: (tag: string) => Inside) =>
		rewriter.on(selector, {
			element(el) {
				if (el.canHaveContent) {
					inside = { ...inside, ...what(el.tagName) };
				}
			},
		});
	note(BLOCKS, (tag) => ({ block: { level: Number(/^h([1-6])$/.exec(tag)?.[1] ?? 0) } }));
	note(PART, () => ({ part: { level: 0 } }));
	note(CELLS, () => ({ cell: {} }));
	note(SKIP, () => ({ skipped: true }));
	rewriter
		.onDocument({
			text(chunk) {
				const el = inside.part ?? inside.block;
				if (chunk.text && el && !inside.skipped) {
					const text = unescapeHtml(chunk.text);
					pieces.push({ el, cell: inside.cell ?? el, apart, text, node: null });
					apart = false;
				}
			},
		})
		.transform(html);
	return join(pieces).map(({ el, text }) => (el.level ? [clean(text), el.level] : [clean(text)]));
}

/** A record's HTML with the one line that names each heading (data-plain) as the heading's text, as search reads the page's. */
const plainRecord = async (html: string) =>
	new HTMLRewriter()
		.on("[data-plain]", {
			element(el) {
				el.setInnerContent(unescapeHtml(el.getAttribute("data-plain") ?? ""));
			},
		})
		.transform(new Response(await plainHeadings(html)))
		.text();

/**
 * What search finds in the records of the Views the browser fills, by the hash that opens each: the page holds them only as
 * data, whose values may be an answer, an id or an image, so their texts are read from what the View's render drew of them.
 */
export async function recordTexts(records: PlacedRecord[]) {
	const rules = runKitPart("search/text.ts", "SearchText") as SearchText;
	return Object.fromEntries(
		await Promise.all(
			records.map(async ({ place, record }) => [
				place.slice(1),
				linesOf(await plainRecord(record), rules),
			]),
		),
	);
}
