/* Story geometry for what stands in a figure, measured with geometry.ts's helpers in the same page:
     code    a fence's text starts and ends inside its panel by a step of the scale, at least 12 px, in a figure as out of one,
             and its head starts where its lines do;
     stage   a readout put straight in a stage lies over the drawing, inside its box by the corner's inset;
     fade    a linked or stepped part inside a faded one fades with it, once. */
import {
	content,
	drawGuides,
	type Finding,
	find,
	guide,
	near,
	onScale,
	px,
	type Run,
	STEP,
	shown,
	TOL,
} from "./geometry.ts";

/** The least inset a panel keeps between its edge and its text, in px (--space-3). */
const PANEL_INSET = 3 * STEP;

function codes(run: Run) {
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

function stages(run: Run) {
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

function fades(run: Run) {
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

export function figureGeometry(draw: boolean): Finding[] {
	const run: Run = { findings: [], guides: [] };
	codes(run);
	stages(run);
	fades(run);
	if (draw) {
		drawGuides(run.guides);
	}
	return run.findings;
}
