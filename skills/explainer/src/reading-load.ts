/**
 * The reading load of the light-desktop overview as it arrives, measured on the rendered DOM: the words a reader sees on the first
 * screen and on load, the number of sections, and per section (per topic where its ### headings group it) the words outside a
 * figure, table, diagram or code and whether one is in it. Words count only where text paints: closed folds, hidden views, `display: none`, screen-reader-only text and the kit's
 * own controls (reply bar, Question choices, Explore controls, contents rail) are out.
 */
import { IN_CLOSED_FOLD_JS } from "./page-js.ts";

/**
 * Bare words a section or topic with no figure, table, diagram or code may hold before check warns: about 150 words read as a wall (#286),
 * with room for a closing basis section (electricity-mix's Sources holds 153; no other example passes 98).
 */
export const BARE_WORDS_LIMIT = 175;

/**
 * Evidence: what a figure, table, diagram or code block is made of (Chart, Plot, Mermaid and schematic drawings, SVG, images, tables,
 * code blocks, formulas, stats, Records). A `.fig` or `figure` wrapper alone is no evidence: Controls renders a `.fig` of controls.
 */
const VISUAL =
	"svg, canvas, img, video, table, pre, math, .chart, .mermaid, .schematic, .stats, .records, .tree, .board";

/** The kit's own controls: a question's choices and legend, buttons, the contents rail, the reply bar. Not words of the page. */
const CHROME =
	"legend, button, label, nav, dialog, .reply-bar, .toolbar, .facets, .controls, .controls-state, .seg, .plot-strip";

/** Headings name a section; they count as words on load but not as its prose. */
const HEADINGS = "h1, h2, h3, h4, h5, h6";

/** Where an h3 starts no topic: a fold, as in the contents rail, and a figure, whose title it is. */
const NO_TOPIC = `details, figure, .fig, ${VISUAL}, ${CHROME}`;

/** Blocks that stand side by side: a figure in one is in sight of the words in it. */
const SIDE_BY_SIDE = ".beside, .cols";

/** What one heading covers: a section, or in a section grouped by ### headings one topic, or what stands before the first. */
export interface SectionLoad {
	/** Where it is, for a report: `section 2 "Costs"`, `section 2 "Costs", topic 1 "Rent"`. */
	place: string;
	/** Words outside every figure, table, diagram, code block, heading and piece of chrome. */
	words: number;
	/** Whether a figure, table, diagram or code block shows in it, or beside it. */
	visual: boolean;
	/** Its words with none in sight: all or none of them, but for a part that ends beside the next topic's figure, the words before that row. */
	unseen: number;
}

export interface ReadingLoad {
	firstScreenWords: number;
	loadWords: number;
	sections: number;
	/** Per section or topic that shows anything, in document order. */
	bare: SectionLoad[];
}

/** Runs in the page: see the module comment. */
export const READING_JS = `(() => {
	const visual = ${JSON.stringify(VISUAL)};
	const chrome = ${JSON.stringify(CHROME)};
	const bareSkip = visual + ", " + chrome + ", " + ${JSON.stringify(HEADINGS)};
	const sideBySide = ${JSON.stringify(SIDE_BY_SIDE)};
	const folded = ${IN_CLOSED_FOLD_JS};
	const ownHeading = (s) => [...s.querySelectorAll(${JSON.stringify(HEADINGS)})].find((h) => h.closest("section") === s);
	const topics = new Map();
	const topicsOf = (s) => {
		if (!topics.has(s)) topics.set(s, ownHeading(s)?.tagName !== "H2" ? [] : [...s.querySelectorAll("h3")].filter((h) => h.closest("section") === s && h.getClientRects().length && !h.closest(${JSON.stringify(NO_TOPIC)})));
		return topics.get(s);
	};
	const follows = (a, b) => a.contains(b) || Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
	// By the element that opens it: a section, or the last topic heading at or before the element.
	const found = new Map();
	const register = (el) => {
		const s = el.closest("section");
		if (!s) return undefined;
		const opens = topicsOf(s).findLast((h) => follows(h, el)) ?? s;
		if (!found.has(opens)) found.set(opens, { opens, section: s, words: 0, unseen: 0, own: false, beside: false });
		return found.get(opens);
	};
	for (const s of document.querySelectorAll("section")) if (s.getClientRects().length && !folded(s)) for (const el of [s, ...topicsOf(s)]) register(el);
	// The outermost row: one inside a figure is the figure's own.
	const rowOf = (el) => {
		let row = null;
		for (let p = el.closest(sideBySide); p; p = p.parentElement?.closest(sideBySide)) row = p;
		return row;
	};
	// Whether a part starts before a row that starts a topic: the figure there is the topic's, on whichever side of the heading.
	const before = (part, row) => Boolean(row) && !row.contains(part.opens) && topicsOf(part.section).some((h) => row.contains(h));
	// Everything in a row with a figure, which the words there have in sight and those before the row have not.
	const beside = new Set();
	// A box a pixel wide is no figure; neither is an icon.
	for (const el of document.querySelectorAll(visual)) {
		const r = el.getBoundingClientRect();
		if (r.width >= 48 && r.height >= 32 && getComputedStyle(el).visibility === "visible" && !folded(el)) {
			const row = rowOf(el);
			if (row && !beside.has(row)) for (const inRow of [row, ...row.querySelectorAll("*")]) beside.add(inRow);
			const part = register(el);
			if (part && !before(part, row)) part.own = true;
		}
	}
	const styles = new Map();
	const styleOf = (el) => { if (!styles.has(el)) styles.set(el, getComputedStyle(el)); return styles.get(el); };
	// Screen-reader-only text: a box of a pixel that hides its overflow, or a legacy clip rect. A clip-path alone (the kit's .band) hides nothing.
	const hidden = (el) => {
		for (let p = el; p && p !== document.body; p = p.parentElement) {
			const style = styleOf(p);
			if (style.clip !== "auto" && style.position === "absolute") return true;
			if (style.overflow !== "visible") { const r = p.getBoundingClientRect(); if (r.width <= 1 || r.height <= 1) return true; }
		}
		return false;
	};
	// The part of the page the reader sees: the viewport cut by every clipping or scrolling ancestor.
	const windows = new Map();
	const windowOf = (el) => {
		if (!windows.has(el)) {
			const style = styleOf(el);
			const up = el.parentElement && el.parentElement !== document.body ? windowOf(el.parentElement) : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
			const own = style.overflowX !== "visible" || style.overflowY !== "visible" ? el.getBoundingClientRect() : up;
			windows.set(el, { left: Math.max(up.left, own.left), top: Math.max(up.top, own.top), right: Math.min(up.right, own.right), bottom: Math.min(up.bottom, own.bottom) });
		}
		return windows.get(el);
	};
	const shows = (r, w) => r.left < w.right && r.right > w.left && r.top < w.bottom && r.bottom > w.top && w.right > w.left && w.bottom > w.top;
	const range = document.createRange();
	let firstScreenWords = 0, loadWords = 0;
	const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const el = node.parentElement;
		const words = (node.nodeValue.match(/\\S+/g) ?? []).length;
		if (!words || !el || el.closest("script, style, noscript, template, " + chrome) || styleOf(el).visibility !== "visible" || folded(node)) continue;
		range.selectNodeContents(node);
		const rects = [...range.getClientRects()].filter((r) => r.width >= 2 && r.height >= 2);
		if (!rects.length || hidden(el)) continue;
		const view = windowOf(el);
		loadWords += words;
		firstScreenWords += (words * rects.filter((r) => shows(r, view)).length) / rects.length;
		const section = register(el);
		if (!section) continue;
		const bare = !el.closest(bareSkip);
		// A row's figure is in sight of the words in the row, and of the whole part unless the row starts the next topic.
		const inSight = beside.has(el);
		if (inSight && !before(section, rowOf(el))) section.own = true;
		if (inSight && bare) section.beside = true;
		if (!bare) continue;
		section.words += words;
		if (!inSight) section.unseen += words;
	}
	const parts = [...found].sort(([a], [b]) => (follows(a, b) ? -1 : 1));
	const sections = [...new Set(parts.map(([, { section }]) => section))];
	const named = (place, h) => {
		const text = h?.textContent.replace(/\\s+/g, " ").trim();
		return text ? place + ' "' + text + '"' : place;
	};
	const placeOf = (opens, s) => {
		const section = named("section " + (sections.indexOf(s) + 1), ownHeading(s));
		const topic = topicsOf(s).indexOf(opens) + 1;
		if (topic) return section + ", " + named("topic " + topic, opens);
		return topicsOf(s).length ? section + ", before its first topic," : section;
	};
	const bare = parts
		// A chapter that opens with its first topic, or a figure before it, has no words of its own to count.
		.filter(([opens, { section, words }]) => opens !== section || words || !topicsOf(section).length)
		.map(([opens, { section, words, unseen, own, beside }]) => ({ place: placeOf(opens, section), words, visual: own || beside, unseen: own ? 0 : unseen }));
	return { firstScreenWords: Math.round(firstScreenWords), loadWords, sections: sections.length, bare };
})()`;

/** One warning per section or topic over BARE_WORDS_LIMIT words with no figure, table, diagram or code in sight, located by its place in the page and its headings. */
export function readingWarnings({ bare }: ReadingLoad): string[] {
	return bare.flatMap((s) =>
		s.unseen > BARE_WORDS_LIMIT
			? [
					`${s.place} has ${s.unseen} words and no figure, table, diagram or code (more than about 150 read as a wall): make its answer a figure, table or diagram and keep the prose to interpreting it`,
				]
			: [],
	);
}

/** The report's lines for the overview on arrival: first screen, load, sections, and the bare words of each section. */
export function readingLines({
	firstScreenWords,
	loadWords,
	sections,
	bare,
}: ReadingLoad): string[] {
	return [
		`Reading load (light desktop overview, on arrival): ${firstScreenWords} words on the first screen, ${loadWords} on load, ${sections} section${sections === 1 ? "" : "s"}`,
		...(bare.length
			? [
					`  bare words per section${bare.length > sections ? " and topic" : ""}: ${bare.map((s) => s.words).join(", ")}`,
				]
			: []),
	];
}
