/* Story geometry's rules for what holds text (stories/geometry.ts names them): folds and their Expand all, badges, tree rows. */
import {
	content,
	find,
	guide,
	near,
	type Placed,
	px,
	type Run,
	STEP,
	shown,
	TOL,
} from "./geometry-base.ts";

export function folds(run: Run) {
	for (const details of document.querySelectorAll<HTMLDetailsElement>("details")) {
		const summary = details.querySelector(":scope > summary");
		const body = [...details.childNodes].map(nodeBox).find((b) => b && b.el !== summary);
		if (!(summary && body && details.open && shown(summary)) || details.closest(".tree, .rank")) {
			continue;
		}
		const text = content(summary).left;
		const b = body.r;
		const ok = near(b.left, text);
		guide(run, [text, summary.getBoundingClientRect().top, text, b.bottom], ok);
		if (!ok) {
			find(run, "fold", body.el, `starts ${px(b.left - text)} px from its summary's text`);
		}
	}
}

function textRects(node: Node): DOMRect[] {
	const range = document.createRange();
	range.selectNodeContents(node);
	return [...range.getClientRects()].filter((r) => r.width > 0);
}

/** A shown child node's box, a bare text's too (its first line, reported on the element that holds it). */
function nodeBox(node: Node): Placed | null {
	if (node instanceof Element) {
		return shown(node) ? { el: node, r: node.getBoundingClientRect() } : null;
	}
	const [r] = textRects(node);
	return node.nodeType === Node.TEXT_NODE && node.textContent?.trim() && r && node.parentElement
		? { el: node.parentElement, r }
		: null;
}

/** Expand all stands clear over the block it opens, at least a step of the scale from it. */
export function expanders(run: Run) {
	for (const button of document.querySelectorAll(".fold-all:not(.toolbar > *)")) {
		const next = button.nextElementSibling;
		if (!(next && shown(button) && shown(next))) {
			continue;
		}
		const b = button.getBoundingClientRect();
		const gap = next.getBoundingClientRect().top - b.bottom;
		const ok = gap >= STEP - TOL;
		guide(run, [b.left, b.bottom, b.right, b.bottom], ok);
		if (!ok) {
			find(run, "fold", button, `${px(gap)} px over what follows it`);
		}
	}
}

export function badges(run: Run) {
	for (const el of document.querySelectorAll(".chip, .mark")) {
		const r = el.getBoundingClientRect();
		const texts = [...el.childNodes]
			.filter((n) => n.nodeType === Node.TEXT_NODE)
			.flatMap(textRects);
		if (
			shown(el) &&
			(new Set(texts.map((t) => Math.round(t.bottom))).size > 1 ||
				texts.some((t) => t.right > r.right + TOL))
		) {
			find(run, "badge", el, "breaks over lines or runs out of its box");
		}
	}
	// Generated content has no rects of its own; its used height tells its lines.
	for (const el of document.querySelectorAll("[data-recommended]")) {
		const s = getComputedStyle(el, "::after");
		const box = Number.parseFloat(s.height);
		const line = Number.parseFloat(s.lineHeight);
		if (shown(el) && box > 1.5 * line) {
			find(run, "badge", el, `${px(box)} px tall on a ${px(line)} px line`);
		}
	}
}

export function trees(run: Run) {
	const rows = ".tree summary, .tree-row, .tree-head, .tree > a, .tree details > a";
	for (const row of document.querySelectorAll(rows)) {
		const [label, value, more] = [...row.children].filter(shown);
		if (!(label && value) || more) {
			continue;
		}
		const [a, b] = [label.getBoundingClientRect(), value.getBoundingClientRect()];
		if (b.top >= a.bottom - TOL) {
			find(run, "tree", value, "its one number is under the label, not on its line");
		}
	}
}
