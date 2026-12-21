/* Story geometry: what a person cannot see by clicking, measured on the kit's controls in a story page. build/stories.ts runs
   storyGeometry after check on every story, at a desktop and a phone width, and fails on any finding. It reads the kit's own
   selectors, never an author's markup, and holds the kit to the alignment rules in AGENTS.md (Design foundation):
     row     controls in one line of a kit row share one height and one centre axis, their gaps steps of the spacing scale,
             and the line starts at the row's content edge (a ghost button by its text, a toggle by its box);
     field   a field's caption is above its control at its start edge, on the scale; its value at the control's end, on the
             caption's line;
     column  sliders stacked in one container share their start and end;
     nest    a cell in a tray has the tray's corner less its inset, the same inset on both axes;
     fold    a fold's body starts at its summary's text edge;
     text    a control's one line of text has its capitals centred on the control's axis (the cap height's middle, not the
             line box's);
     lab     a Sim lab's transport row, caption and readout start at its canvas's start edge plus the inset the story states (data-inset on a wrapper), and its
             panel (beside it) and readout at the canvas's top plus the inset, so the
             drawing, the row under it and the panel stand on the same edges (the drawn plot's own margin is the author's);
     story   the controls story's own frame: the states drawn side by side in one line share the control's axis and their
             captions' top.
   With draw set, it also draws the guides it measured (green where they hold, red where they do not) over the page, for shots.
   build/story-geometry.ts strips the exports and evaluates the file in the page, with figure-geometry.ts (what stands in a figure:
   code, a stage's readout, faded parts), so both stay modules of plain functions. */

export interface Finding {
	rule: string;
	where: string;
	detail: string;
}

interface Guide {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
	ok: boolean;
}

export interface Run {
	findings: Finding[];
	guides: Guide[];
}

interface Placed {
	el: Element;
	r: DOMRect;
}

export const TOL = 0.5;
export const STEP = 4;
const CONTROL = [
	".btn",
	".reset",
	".expand",
	".back",
	".seg",
	'[role="tablist"]',
	".toggle",
	"select",
	'input[type="text"]',
	'input[type="number"]',
	'input[type="search"]',
	'input[type="date"]',
	'input[type="range"]',
].join(", ");
const ROWS = [
	".controls",
	".player",
	".toolbar",
	".numeric-entry",
	".sim-presets",
	".reply-actions",
	".reply-buttons",
	".records > .facets > fieldset",
].join(", ");

export const px = (n: number) => `${Math.round(n * 10) / 10}`;
/** The spacing scale's steps in px (--space-1 to --space-12), and 0. */
const SCALE = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => n * STEP);
export const onScale = (v: number) => SCALE.some((step) => Math.abs(v - step) <= TOL);
export const near = (a: number, b: number) => Math.abs(a - b) <= TOL;

export function shown(el: Element): boolean {
	const r = el.getBoundingClientRect();
	return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
}

/** The element named by the story state, scheme and side it is drawn in, and its own tag and classes. */
function where(el: Element): string {
	const state = el.closest(".story-state, .cx-cell, .cx-row, section");
	const name =
		state?.querySelector(".story-label, .cx-cap, .cx-row-name, h2")?.textContent?.trim() ?? "";
	const scheme = el.closest(".story-dark") ? "dark" : el.closest(".story-light") ? "light" : "";
	const side = el.closest(".cx-side")?.querySelector(".cx-side-name")?.textContent?.trim() ?? "";
	const cls =
		typeof el.className === "string" && el.className.trim()
			? `.${el.className.trim().split(/\s+/).join(".")}`
			: "";
	return [side, scheme, name, `${el.tagName.toLowerCase()}${cls}`].filter(Boolean).join(" / ");
}

export function find(run: Run, rule: string, el: Element, detail: string) {
	run.findings.push({ rule, where: where(el), detail });
}

export function guide(run: Run, [x1, y1, x2, y2]: [number, number, number, number], ok: boolean) {
	run.guides.push({ x1, y1, x2, y2, ok });
}

/** The box inside an element's border and padding, on the inline axis. */
export function content(el: Element): { left: number; right: number } {
	const r = el.getBoundingClientRect();
	const s = getComputedStyle(el);
	const n = (p: string) => Number.parseFloat(s.getPropertyValue(p)) || 0;
	return {
		left: r.left + n("border-left-width") + n("padding-left"),
		right: r.right - n("border-right-width") - n("padding-right"),
	};
}

/** Where an item visibly starts: a ghost button by its text, a toggle by its box, anything else by its box. */
function start(item: Element): number {
	if (item.matches(".reset, .expand, .back, .player > [data-reset]:not(.compact > *)")) {
		return content(item).left;
	}
	const box = item.matches(".toggle") ? item.querySelector("input") : null;
	return (box ?? item).getBoundingClientRect().left;
}

/** The control an item of a row is: itself, or a field's control. */
function controlOf(item: Element): Element | null {
	if (item.matches(CONTROL)) {
		return item;
	}
	return item.matches(".field") ? item.querySelector(`:scope > :is(${CONTROL})`) : null;
}

/** A text's centre: the middle of its first line box. */
function textMiddle(el: Element): number | null {
	const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
		acceptNode: (node) =>
			node.textContent?.trim() && node.parentElement?.checkVisibility() ? 1 : 2,
	});
	const text = walk.nextNode();
	if (!text) {
		return null;
	}
	const range = document.createRange();
	range.selectNodeContents(text);
	const [line] = range.getClientRects();
	return line ? (line.top + line.bottom) / 2 : null;
}

/** Items grouped into the lines a wrapping row lays them in (overlapping on the block axis), each in inline order. */
function lines(items: Element[]): Placed[][] {
	const sorted = items
		.map((el) => ({ el, r: el.getBoundingClientRect() }))
		.sort((a, b) => a.r.top - b.r.top);
	const out: Placed[][] = [];
	let bottom = Number.NEGATIVE_INFINITY;
	for (const item of sorted) {
		const last = out.at(-1);
		if (last && item.r.top < bottom - TOL) {
			last.push(item);
			bottom = Math.max(bottom, item.r.bottom);
		} else {
			out.push([item]);
			bottom = item.r.bottom;
		}
	}
	return out.map((line) => line.sort((a, b) => a.r.left - b.r.left));
}

function lineEdge(run: Run, line: Placed[], edge: number) {
	const [first] = line;
	if (!first) {
		return;
	}
	const at = start(first.el);
	const ok = near(at, edge);
	guide(run, [edge, first.r.top - 4, edge, first.r.bottom + 4], ok);
	if (!ok) {
		find(run, "row", first.el, `starts ${px(at - edge)} px from the row's edge`);
	}
}

function lineAxis(run: Run, line: Placed[]) {
	const controls = line
		.map(({ el }) => controlOf(el))
		.filter((el): el is Element => el !== null && shown(el));
	const boxes = controls.map((el) => el.getBoundingClientRect());
	const [lead] = boxes;
	if (!lead || controls.length < 2) {
		return;
	}
	const axis = (lead.top + lead.bottom) / 2;
	let ok = true;
	for (const [i, b] of boxes.entries()) {
		const el = controls[i] as Element;
		if (!near(b.height, lead.height)) {
			ok = false;
			find(run, "row", el, `${px(b.height)} px tall beside ${px(lead.height)} px`);
		}
		if (!near((b.top + b.bottom) / 2, axis)) {
			ok = false;
			find(run, "row", el, `centre ${px((b.top + b.bottom) / 2 - axis)} px off the line's axis`);
		}
	}
	for (const { el } of line.filter(({ el }) => el.matches("output"))) {
		const mid = textMiddle(el);
		if (mid !== null && !near(mid, axis)) {
			ok = false;
			find(run, "row", el, `text centre ${px(mid - axis)} px off the line's axis`);
		}
	}
	const left = Math.min(...boxes.map((b) => b.left));
	const right = Math.max(...boxes.map((b) => b.right));
	guide(run, [left - 8, axis, right + 8, axis], ok);
}

function pushed(el: Element): boolean {
	return String(el.computedStyleMap().get("margin-left")) === "auto";
}

function lineGaps(run: Run, line: Placed[]) {
	for (const [i, b] of line.entries()) {
		const a = line[i - 1];
		// An auto margin (a Reset, Expand all) puts its control at the line's end on purpose: the space before it is the row's.
		if (a && !pushed(b.el) && !onScale(b.r.left - a.r.right)) {
			find(
				run,
				"row",
				b.el,
				`gap ${px(b.r.left - a.r.right)} px before it, not a step of the spacing scale`,
			);
		}
	}
}

function rows(run: Run) {
	for (const row of document.querySelectorAll(ROWS)) {
		if (!shown(row)) {
			continue;
		}
		const items = [...row.children].filter(
			(el) => shown(el) && getComputedStyle(el).position !== "absolute" && !el.matches("legend"),
		);
		for (const line of lines(items)) {
			lineEdge(run, line, content(row).left);
			lineAxis(run, line);
			lineGaps(run, line);
		}
	}
}

function fieldValue(run: Run, field: Element, caption: Element, c: DOMRect) {
	const value = field.querySelector(":scope > output");
	if (!(value && shown(value))) {
		return;
	}
	const v = value.getBoundingClientRect();
	const vMid = textMiddle(value);
	const tMid = textMiddle(caption);
	const ok = near(v.right, c.right) && vMid !== null && tMid !== null && near(vMid, tMid);
	guide(run, [c.right, v.top - 4, c.right, c.bottom + 4], ok);
	if (!ok) {
		find(
			run,
			"field",
			value,
			`value ends ${px(v.right - c.right)} px from the control's end, ${px((vMid ?? 0) - (tMid ?? 0))} px off the caption's line`,
		);
	}
}

/** What a control draws: a range's box less its transparent border, which only widens its target. */
function drawn(el: Element): DOMRect {
	const r = el.getBoundingClientRect();
	if (!el.matches('input[type="range"]')) {
		return r;
	}
	const cs = getComputedStyle(el);
	const [l, rt] = [Number.parseFloat(cs.borderLeftWidth), Number.parseFloat(cs.borderRightWidth)];
	return new DOMRect(r.left + l, r.top, r.width - l - rt, r.height);
}

function fields(run: Run) {
	for (const field of document.querySelectorAll(".field")) {
		const control = controlOf(field);
		const caption = field.querySelector(":scope > span:first-child");
		if (!(control && caption && shown(field) && shown(caption) && shown(control))) {
			continue;
		}
		const c = drawn(control);
		const t = caption.getBoundingClientRect();
		const ok = t.bottom <= c.top + TOL && near(t.left, c.left) && onScale(c.top - t.bottom);
		guide(run, [c.left, t.top - 4, c.left, c.bottom + 4], ok);
		if (!ok) {
			find(
				run,
				"field",
				field,
				`caption ${px(t.left - c.left)} px from the control's start, ${px(c.top - t.bottom)} px above it`,
			);
		}
		fieldValue(run, field, caption, c);
	}
}

function column(run: Run, group: Element[]) {
	const [lead, ...rest] = group.map((el) => el.getBoundingClientRect());
	if (!lead || rest.length === 0) {
		return;
	}
	let ok = true;
	for (const [i, b] of rest.entries()) {
		if (!(near(b.left, lead.left) && near(b.right, lead.right))) {
			ok = false;
			find(
				run,
				"column",
				group[i + 1] as Element,
				`spans ${px(b.left)} to ${px(b.right)} under ${px(lead.left)} to ${px(lead.right)}`,
			);
		}
	}
	const bottom = Math.max(...rest.map((b) => b.bottom));
	guide(run, [lead.left, lead.top, lead.left, bottom], ok);
	guide(run, [lead.right, lead.top, lead.right, bottom], ok);
}

function columns(run: Run) {
	const parents = new Set([...document.querySelectorAll(".field")].map((f) => f.parentElement));
	for (const parent of parents) {
		const ranges = [...(parent?.children ?? [])]
			.filter((el) => el.matches(".field") && shown(el))
			.map((el) => controlOf(el))
			.filter((el): el is Element => el?.matches('input[type="range"]') === true && shown(el));
		const byStart = new Map<number, Element[]>();
		for (const el of ranges) {
			const key = Math.round(el.getBoundingClientRect().left / 40);
			byStart.set(key, [...(byStart.get(key) ?? []), el]);
		}
		for (const group of byStart.values()) {
			column(run, group);
		}
	}
}

/** The corner an element draws: its radius, capped at half its shorter side. */
function corner(el: Element, r: DOMRect): number {
	return Math.min(
		Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0,
		r.height / 2,
		r.width / 2,
	);
}

function nests(run: Run) {
	const pairs: [string, string][] = [
		[":not(fieldset) > .seg", ":scope > label > span"],
		['[role="tablist"]', ':scope > [role="tab"]'],
		[".plot-strip", ":scope > label"],
	];
	for (const [outerSel, innerSel] of pairs) {
		for (const outer of document.querySelectorAll(outerSel)) {
			const inner = [...outer.querySelectorAll(innerSel)].find(shown);
			if (!(inner && shown(outer))) {
				continue;
			}
			const o = outer.getBoundingClientRect();
			const i = inner.getBoundingClientRect();
			const [top, left] = [i.top - o.top, i.left - o.left];
			const got = corner(inner, i);
			const ok = near(top, left) && near(got, Math.max(0, corner(outer, o) - top));
			guide(run, [o.left, i.top, i.left + got, i.top], ok);
			if (!ok) {
				find(
					run,
					"nest",
					inner,
					`corner ${px(got)} px at an inset of ${px(left)} by ${px(top)} px in a ${px(corner(outer, o))} px tray`,
				);
			}
		}
	}
}

function folds(run: Run) {
	for (const details of document.querySelectorAll<HTMLDetailsElement>("details")) {
		const summary = details.querySelector(":scope > summary");
		const body = [...details.children].find((el) => el !== summary && shown(el));
		if (!(summary && body && details.open && shown(summary)) || details.closest(".tree, .rank")) {
			continue;
		}
		const text = content(summary).left;
		const b = body.getBoundingClientRect();
		const ok = near(b.left, text);
		guide(run, [text, summary.getBoundingClientRect().top, text, b.bottom], ok);
		if (!ok) {
			find(run, "fold", body, `starts ${px(b.left - text)} px from its summary's text`);
		}
	}
}

const measurer = document.createElement("canvas").getContext("2d");

/** Where a text's capitals are centred: its first line box's baseline less half the font's cap height. */
function capMiddle(el: Element): number | null {
	const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
		acceptNode: (node) =>
			node.textContent?.trim() && node.parentElement?.checkVisibility() ? 1 : 2,
	});
	const text = walk.nextNode();
	if (!text) {
		return null;
	}
	const range = document.createRange();
	range.selectNodeContents(text);
	const [line] = range.getClientRects();
	if (!(line && measurer)) {
		return null;
	}
	measurer.font = getComputedStyle(text.parentElement ?? el).font;
	const box = measurer.measureText("H");
	const baseline = line.top + box.fontBoundingBoxAscent;
	return baseline - box.actualBoundingBoxAscent / 2;
}

function texts(run: Run) {
	const labelled =
		".btn:not(:empty), .reset, .expand, .back, :not(fieldset) > .seg > label > span, [role='tab'], .plot-strip label, .facets button";
	for (const el of document.querySelectorAll(labelled)) {
		if (
			!(shown(el) && el.textContent?.trim()) ||
			Number.parseFloat(getComputedStyle(el).fontSize) === 0
		) {
			continue;
		}
		const r = el.getBoundingClientRect();
		const mid = capMiddle(el);
		if (mid !== null && !near(mid, (r.top + r.bottom) / 2)) {
			find(
				run,
				"text",
				el,
				`capitals centred ${px(mid - (r.top + r.bottom) / 2)} px off the control's axis`,
			);
		}
	}
}

/** The first kit control a cell of the controls story shows, and its caption. */
function cellParts(cell: Element): [Element | null, Element | null] {
	return [
		cell.querySelector(`:scope > .cx-show :is(${CONTROL})`),
		cell.querySelector(":scope > .cx-cap"),
	];
}

function storyLine(run: Run, line: Placed[]) {
	const parts = line.map(({ el }) => cellParts(el));
	const controls = parts.map(([c]) => c).filter((c): c is Element => c !== null && shown(c));
	const caps = parts.map(([, c]) => c).filter((c): c is Element => c !== null);
	// Controls of one height share an axis; a line may show a small control beside a larger one.
	const [lead] = controls.map((c) => c.getBoundingClientRect());
	const axis = lead ? (lead.top + lead.bottom) / 2 : 0;
	const off = controls.filter((c, i) => {
		const b = c.getBoundingClientRect();
		const peer = controls.slice(0, i).find((p) => near(p.getBoundingClientRect().height, b.height));
		const r = peer?.getBoundingClientRect();
		return r !== undefined && !near((b.top + b.bottom) / 2, (r.top + r.bottom) / 2);
	});
	const [cap] = caps.map((c) => c.getBoundingClientRect().top);
	const low = caps.filter((c) => cap !== undefined && !near(c.getBoundingClientRect().top, cap));
	const xs = line.map(({ r }) => r);
	const [left, right] = [Math.min(...xs.map((r) => r.left)), Math.max(...xs.map((r) => r.right))];
	if (lead && controls.length > 1) {
		guide(run, [left, axis, right, axis], off.length === 0);
	}
	if (cap !== undefined && caps.length > 1) {
		guide(run, [left, cap, right, cap], low.length === 0);
	}
	for (const el of off) {
		find(run, "story", el, "off its line's control axis");
	}
	for (const el of low) {
		find(
			run,
			"story",
			el,
			`caption ${px(el.getBoundingClientRect().top - (cap ?? 0))} px off its line's captions`,
		);
	}
}

function story(run: Run) {
	for (const cells of document.querySelectorAll(".cx-cells")) {
		for (const line of lines([...cells.children].filter(shown))) {
			storyLine(run, line);
		}
	}
}

/** The edges a lab's parts start on: its row's first control, its caption's text and its readout's text. */
const LAB_STARTS =
	":scope > .player > :first-child, :scope > figcaption, :scope .sim-corner > [data-readout]";

/** The inset the story says its lab's plot keeps, in px: a wrapper's data-inset="left top" (none: 0). The kit's own value is
    never read, so a kit that stops applying the Sim's inset is a finding. */
function inset(lab: Element, axis: "x" | "y"): number {
	const [left, top] = (lab.closest("[data-inset]")?.getAttribute("data-inset") ?? "0 0").split(" ");
	return Number.parseFloat((axis === "x" ? left : top) ?? "0") || 0;
}

function labStarts(run: Run, lab: Element, c: DOMRect) {
	for (const el of [...lab.querySelectorAll(LAB_STARTS)].filter(shown)) {
		const left = el.matches("figcaption") ? content(el).left : start(el);
		const want = c.left + inset(lab, "x");
		const ok = near(left, want);
		guide(run, [want, c.bottom, left, c.bottom], ok);
		if (!ok) {
			find(
				run,
				"lab",
				el,
				`starts ${px(left - want)} px from where the plot starts (the canvas's start edge and inset)`,
			);
		}
	}
}

/** The readout, and the panel when it stands beside the figure, start at the canvas's top. */
function labTops(run: Run, lab: Element, c: DOMRect) {
	const panel = lab.querySelector(":scope > .sim-panel");
	const beside = panel && panel.getBoundingClientRect().left > c.right;
	for (const el of [lab.querySelector(".sim-corner > [data-readout]"), beside ? panel : null]) {
		if (!(el && shown(el))) {
			continue;
		}
		const r = el.getBoundingClientRect();
		const want = c.top + inset(lab, "y");
		const ok = near(r.top, want);
		guide(run, [c.left, want, r.left, want], ok);
		if (!ok) {
			find(
				run,
				"lab",
				el,
				`starts ${px(r.top - want)} px from where the plot starts (the canvas's top and inset)`,
			);
		}
	}
}

function labs(run: Run) {
	for (const lab of document.querySelectorAll(".sim[data-lab]")) {
		const canvas = lab.querySelector(":scope > [data-stage] > canvas");
		if (canvas && shown(canvas)) {
			const c = canvas.getBoundingClientRect();
			labStarts(run, lab, c);
			labTops(run, lab, c);
		}
	}
}

/** Draws the guides over the page, in page coordinates, so a full-page shot carries them. */
export function drawGuides(guides: Guide[]) {
	const ns = "http://www.w3.org/2000/svg";
	const svg = document.createElementNS(ns, "svg");
	const { scrollWidth, scrollHeight } = document.documentElement;
	svg.setAttribute(
		"style",
		`position:absolute;left:0;top:0;width:${scrollWidth}px;height:${scrollHeight}px;pointer-events:none;z-index:2147483647`,
	);
	for (const g of guides) {
		const line = document.createElementNS(ns, "line");
		for (const [name, value] of [
			["x1", g.x1 + scrollX],
			["y1", g.y1 + scrollY],
			["x2", g.x2 + scrollX],
			["y2", g.y2 + scrollY],
		] as const) {
			line.setAttribute(name, String(value));
		}
		line.setAttribute("stroke", g.ok ? "#0fa968" : "#ff1f4b");
		line.setAttribute("stroke-width", g.ok ? "1" : "2");
		svg.append(line);
	}
	document.body.append(svg);
}

export function storyGeometry(draw: boolean): Finding[] {
	const run: Run = { findings: [], guides: [] };
	rows(run);
	fields(run);
	columns(run);
	nests(run);
	folds(run);
	story(run);
	labs(run);
	texts(run);
	if (draw) {
		drawGuides(run.guides);
	}
	return run.findings;
}
