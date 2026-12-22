/* Story geometry's rules for what stands in a figure (stories/geometry.ts names them): code, a field or a list straight in it,
   a stage's readout, the labels under a plot's columns, faded parts. */
import {
	content,
	find,
	guide,
	near,
	onScale,
	px,
	type Run,
	STEP,
	shown,
	TOL,
} from "./geometry-base.ts";

/** The least inset a panel keeps between its edge and its text, in px (--space-3). */
const PANEL_INSET = 3 * STEP;

export function codes(run: Run) {
	for (const pre of [...document.querySelectorAll("pre")].filter(shown)) {
		const r = pre.getBoundingClientRect();
		const c = content(pre);
		const ok = [c.left - r.left, r.right - c.right].every((v) => v >= PANEL_INSET && onScale(v));
		guide(run, [c.left, r.top, c.left, r.bottom], ok);
		if (!ok) {
			find(
				run,
				"code",
				pre,
				`text ${px(c.left - r.left)} px from its panel's start, ${px(r.right - c.right)} px from its end`,
			);
		}
		const [head, line] = [
			pre.querySelector(":scope > .code-head > *"),
			pre.querySelector(":scope > code"),
		];
		if (head && line && shown(head)) {
			const off = head.getBoundingClientRect().left - line.getBoundingClientRect().left;
			if (!near(off, 0)) {
				find(run, "code", head, `head starts ${px(off)} px from the code's start`);
			}
		}
	}
}

/** A field or a plain list straight in a figure: its text or markers inside its box, on the figure's edge as its controls and
    caption are, and clear of what is next to it. */
export function figureParts(run: Run) {
	const parts = ".fig > :is(select, textarea, :is(ul, ol):not([class], [data-captions]))";
	for (const el of [...document.querySelectorAll(parts)].filter(shown)) {
		const r = el.getBoundingClientRect();
		const inset = content(el).left - r.left;
		if (inset < PANEL_INSET - TOL) {
			find(run, "figure", el, `text ${px(inset)} px from its start`);
		}
		const row = el.parentElement?.querySelector(
			":scope > :is(.controls, .player, [data-captions], figcaption)",
		);
		const off = row ? r.left - content(row).left : 0;
		guide(run, [r.left - off, r.top, r.left - off, r.bottom], near(off, 0));
		if (!near(off, 0)) {
			find(run, "figure", el, `starts ${px(off)} px from the figure's edge`);
		}
		const [before, after] = [el.previousElementSibling, el.nextElementSibling];
		const gaps = [
			before && r.top - before.getBoundingClientRect().bottom,
			after && after.getBoundingClientRect().top - r.bottom,
		].filter((gap) => gap !== null);
		if (gaps.some((gap) => gap < PANEL_INSET - TOL)) {
			find(run, "figure", el, `${gaps.map(px).join(" and ")} px from what is next to it`);
		}
	}
}

export function stages(run: Run) {
	for (const readout of document.querySelectorAll("[data-stage] > [data-readout]")) {
		const stage = readout.parentElement;
		if (!(stage && shown(readout))) {
			continue;
		}
		const [r, s] = [readout.getBoundingClientRect(), stage.getBoundingClientRect()];
		const [left, top] = [r.left - s.left, r.top - s.top];
		const inside = r.right <= s.right - left + TOL && r.bottom <= s.bottom + TOL;
		const ok = inside && [left, top].every((v) => v > 0 && onScale(v));
		guide(run, [r.left, s.top, r.left, r.bottom], ok);
		if (!ok) {
			find(
				run,
				"stage",
				readout,
				`${px(left)} px in and ${px(top)} px down a stage ${px(s.width)} by ${px(s.height)} px`,
			);
		}
	}
}

interface Span {
	left: number;
	right: number;
}

/** Where a strip label's text stands: its own box, or for a short form, which is generated and has none, its width about the
    middle of the label, where the label's grid puts it. */
function stripText(label: Element): Span | null {
	const full = label.querySelector(":scope > .full");
	if (full && shown(full)) {
		return full.getBoundingClientRect();
	}
	const width = Number.parseFloat(getComputedStyle(label, "::after").width);
	const { left, right } = content(label);
	const middle = (left + right) / 2;
	return width > 0 ? { left: middle - width / 2, right: middle + width / 2 } : null;
}

/** The chosen cell holds its text, inside the plot and clear of the other texts. */
function chosenCell(run: Run, cell: Element, text: Span, plot: Span, others: Span[]) {
	const r = cell.getBoundingClientRect();
	const inset = Math.min(text.left - r.left, r.right - text.right);
	const held = inset >= STEP - TOL && r.left >= plot.left - TOL && r.right <= plot.right + TOL;
	const covers = others.some((o) => o.left < r.right - TOL && o.right > r.left + TOL);
	guide(run, [r.left, r.top, r.right, r.top], held && !covers);
	if (!held) {
		const over = Math.max(plot.left - r.left, r.right - plot.right);
		find(run, "strip", cell, `text ${px(inset)} px inside its cell, ${px(over)} px past the plot`);
	}
	if (covers) {
		find(run, "strip", cell, "covers another label's text");
	}
}

/** How far a label's text stands off its column's `middle`: 0 where its box (the cell's when chosen, else the text and its
    border) is against the plot's edge, which moves it in. */
function offColumn(text: Span, box: Span, plot: Span, middle: number): number {
	const edge = 1 + TOL;
	const atEdge = box.left <= plot.left + edge || box.right >= plot.right - edge;
	return atEdge ? 0 : (text.left + text.right) / 2 - middle;
}

export function strips(run: Run) {
	for (const strip of [...document.querySelectorAll(".plot-strip")].filter(shown)) {
		const plot = content(strip);
		const labels = [...strip.querySelectorAll(":scope > label")];
		const band = (plot.right - plot.left) / labels.length;
		const all = labels
			.map((label, i) => ({ label, text: stripText(label), middle: plot.left + (i + 0.5) * band }))
			.filter((l): l is typeof l & { text: Span } => l.text !== null);
		for (const { label, text, middle } of all) {
			const chosen = label.matches(":has(input:checked)");
			const off = offColumn(text, chosen ? label.getBoundingClientRect() : text, plot, middle);
			if (!near(off, 0)) {
				find(run, "strip", label, `text ${px(off)} px off its column's middle`);
			}
			if (chosen) {
				const others = all.filter((l) => l.label !== label).map((l) => l.text);
				chosenCell(run, label, text, plot, others);
			}
		}
	}
}

export function fades(run: Run) {
	const parts = "[data-ref], [data-step]";
	const faded = (el: Element) => Number.parseFloat(getComputedStyle(el).opacity) < 1;
	for (const el of [...document.querySelectorAll(parts)].filter((p) => shown(p) && faded(p))) {
		let outer = el.parentElement?.closest(parts);
		while (outer && !faded(outer)) {
			outer = outer.parentElement?.closest(parts);
		}
		if (outer) {
			const own = getComputedStyle(el).opacity;
			const over = getComputedStyle(outer).opacity;
			find(run, "fade", el, `at ${own} inside a part at ${over}: it fades twice`);
		}
	}
}
