/* What the story geometry's rules share (stories/geometry.ts): the findings and guides they collect, and how they read a box. */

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

export interface Placed {
	el: Element;
	r: DOMRect;
}

export const TOL = 0.5;
export const STEP = 4;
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
