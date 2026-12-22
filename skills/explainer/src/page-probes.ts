/**
 * What check measures inside the page, as source text for `Runtime.evaluate`: each screen's layout and SVG text (PAGE_JS), the
 * first viewport, the drill-down views it links to, the scroll sweep before the shots and the stepper pass. check.ts drives
 * Chrome through them and turns their results into the report.
 */
import { READABLE_PX } from "./mermaid.ts";
import {
	ELEMENT_NAME_JS,
	IN_CLOSED_FOLD_JS,
	PAGE_ROUTES_JS,
	PAINTS_JS,
	REGION_VISIBLE_JS,
} from "./page-js.ts";

const TINY_TEXT_PX = 9;
const TALL_FIGURE = 1.5;
/** A pinned portrait drawing taller than this share of its window crowds out the section above it. */
const TALL_PIN = 0.75;

/**
 * Page-side function: what to do about an SVG whose smallest text renders at `px`. A diagram or schematic pack drew has a readable minimum
 * width unless page CSS overrides it or an older pack made it; a hand-built SVG can be redrawn for the phone width, or keep the
 * width that brings its text to READABLE_PX, as pack does for diagrams, inside a sideways-scrolling block.
 */
const TINY_TEXT_FIX_JS = `(svg, px) => {
	const drawn = svg.parentElement?.matches(".schematic") ? "schematic" : svg.parentElement?.matches(".mermaid") ? "mermaid" : "";
	if (drawn) {
		return getComputedStyle(svg).getPropertyValue("--" + drawn + "-min")
			? "a page rule makes the diagram narrower than the min-width pack gives it; drop that rule, and the diagram scrolls sideways at a readable size instead"
			: "pack it again: pack now keeps diagram text at ${READABLE_PX} px or more and lays wide flowcharts out top-down on phones";
	}
	const width = Math.ceil((svg.getBoundingClientRect().width * ${READABLE_PX}) / px);
	return "redraw it in a viewBox about 360 wide with 14-unit text, or keep it at min-width: " + width + "px inside a .scroll block, which scrolls sideways";
}`;

/**
 * Page-side function: up to four of `all` that make the page wider than `vw`, the furthest out first, each named. An element does
 * with its box, or with content that leaves its box (a line that cannot break), on the side the window scrolls to: the left on a
 * right-to-left page. One that a box around it cuts or scrolls, that is fixed to the window, folded away or part of an SVG does
 * not; one inside an element listed already is left out unless it reaches further. In a grid or a flex row the one child wider
 * than the row stands for those it stretches or pushes out, else the row does. Each element is measured once and what is found
 * inside it is handed up, so the time grows with the page's size, not its square.
 */
const WIDENERS_JS = `(all, vw) => {
	const tag = ${ELEMENT_NAME_JS};
	// A bare "a" or "p" is hard to find: it takes the nearest id or class around it.
	const name = (el) => {
		const near = el.id || el.classList.length ? null : el.parentElement.closest("[id], [class]");
		return tag(el) + (near ? " in " + tag(near) : "");
	};
	const folded = ${IN_CLOSED_FOLD_JS};
	const cuts = (el) => {
		const s = getComputedStyle(el);
		return s.overflowX !== "visible" || s.contentVisibility !== "visible" || /paint|strict|content/.test(s.contain);
	};
	// Up the boxes that hold it: an absolute one skips the static boxes around it, and what body cuts is the window's to scroll.
	const held = (el) => {
		for (let p = el; p && p !== document.body;) {
			const { position } = getComputedStyle(p);
			if (position === "fixed") return true;
			p = position === "absolute" ? p.offsetParent : p.parentElement;
			if (p && p !== document.body && cuts(p)) return true;
		}
		return folded(el) || Boolean(el.parentElement.closest("svg"));
	};
	const rtl = (el) => getComputedStyle(el).direction === "rtl";
	const mirrored = rtl(document.body);
	// How far from the side the page starts on, wherever the window is scrolled to.
	const reachOf = (left, right) => (mirrored ? vw - left - scrollX : right + scrollX);
	// Content leaves its box at the end of the box's own direction; past the page's start no reader can scroll to it.
	const contentReach = (el, box) => {
		if (el.scrollWidth <= el.clientWidth || cuts(el) || rtl(el) !== mirrored) return 0;
		const scale = box.width / el.offsetWidth || 1;
		const start = box.left + el.clientLeft * scale;
		return reachOf(start + (el.clientWidth - el.scrollWidth) * scale, start + el.scrollWidth * scale);
	};
	const found = [];
	// The furthest reach found inside an element so far.
	const inside = new Map();
	// Children before their parents, so a parent's content counts only where no child already found reaches as far.
	for (const el of [...all].reverse()) {
		const box = el.getBoundingClientRect();
		// What is not drawn has no box, and its zeros are no place.
		const own = el.getClientRects().length ? reachOf(box.left, box.right) : 0;
		const content = contentReach(el, box);
		let within = inside.get(el) ?? 0;
		if (Math.max(own, content) > vw + 1 && !held(el)) {
			const reach = Math.max(own, within >= content - 2 ? 0 : content);
			if (reach > vw + 1) {
				found.push({ el, reach, sticksOut: own > vw + 1 });
				within = Math.max(within, reach);
			}
		}
		if (within > (inside.get(el.parentElement) ?? 0)) inside.set(el.parentElement, within);
	}
	// Found from the page's end: reversed, equal reaches keep the page's order.
	const reaches = new Map(found.map(({ el, reach }) => [el, reach]));
	const nested = ({ el, reach }) => {
		for (let p = el.parentElement; p; p = p.parentElement) if (reaches.get(p) >= reach - 2) return true;
		return false;
	};
	const listed = found.reverse().filter((f) => !nested(f)).sort((a, b) => b.reach - a.reach);
	const inRow = (el) => {
		const s = getComputedStyle(el.parentElement);
		return el.parentElement.children.length > 1 && getComputedStyle(el).position !== "absolute" && (s.display.endsWith("grid") || (s.display.endsWith("flex") && s.flexDirection.startsWith("row")));
	};
	// Each row's children that are wider than it.
	const rows = new Map();
	for (const { el, sticksOut } of listed) {
		const row = el.parentElement;
		if (sticksOut && !rows.has(row) && inRow(el)) rows.set(row, [...row.children].filter((child) => child.getBoundingClientRect().width > row.clientWidth + 1));
	}
	// A grid stretches its children to the widest. The widest itself stays too wide when the columns may shrink: tried on all grids at once.
	const grids = [...rows].filter(([row, wider]) => wider.length > 1 && getComputedStyle(row).display.endsWith("grid")).map(([row, wider]) => ({
		row, wider, room: row.clientWidth, written: row.getAttribute("style"), columns: getComputedStyle(row).gridTemplateColumns.match(/[\\d.]+px/g)?.length ?? 1,
	}));
	for (const { row, columns } of grids) row.style.setProperty("grid-template-columns", "repeat(" + columns + ", minmax(0, 1fr))", "important");
	for (const { row, wider, room, columns } of grids) {
		const still = wider.map((el) => ({ el, width: Math.max(el.getBoundingClientRect().width, cuts(el) ? 0 : el.scrollWidth) }))
			.filter(({ width }) => width > room + 1).sort((a, b) => b.width - a.width).map(({ el }) => el);
		rows.set(row, columns === 1 ? still.slice(0, 1) : still);
	}
	for (const { row, written } of grids) {
		row.setAttribute("style", written ?? "");
		if (written === null) row.removeAttribute("style");
	}
	const blame = ({ el, sticksOut }) => {
		if (!sticksOut) return name(el) + " (its content runs past its box: let it wrap)";
		if (!inRow(el)) return name(el);
		const wider = rows.get(el.parentElement);
		return wider.length === 1 ? name(wider[0]) : name(el.parentElement) + " (its columns do not fit: let them wrap or shrink)";
	};
	const names = new Set();
	for (const f of listed) {
		if (names.size === 4) break;
		names.add(blame(f));
	}
	return [...names];
}`;

/** What PAGE_JS returns; check reports `overflow` with its culprits and `repeated` as problems, the rest as warnings. */
export interface PageReport {
	overflow: boolean;
	culprits: string[];
	scrolls: string[];
	warnings: string[];
	repeated: string[];
}

/**
 * Runs in the page for the current viewport (`narrow`: the phone width). `culprits`: what makes the page wider than
 * the viewport (WIDENERS_JS), empty when nothing does. `scrolls`: containers whose content is wider
 * than their box and scrolls sideways (a wide data table, in a box or as its own box, or equation may, as may an SVG its min-width holds wider than the container's
 * content box, such as a diagram at its readable minimum, except in the pinned `.beside` column). `warnings`: content cut off inside an overflow hidden/clip box
 * (ellipsis truncation excepted), oversized pinned drawing columns, portrait pinned drawings filling most of their window, drawings cut off by a scrolly pin,
 * a missing viewport meta and SVG text rendered under 9 px (narrow only, with the fix TINY_TEXT_FIX_JS
 * names), diagrams and charts (Mermaid, .chart, svg, canvas) taller than 1.5 viewports. Interactive panels (tables, matrices, players
 * with a log) are tall by design and are not measured. SVG text is measured at its on-screen size: font size times the svg's scale to
 * the screen. `repeated`: ids on more than one element, as the page's scripts and `--do` steps left them (problems).
 */
export const PAGE_JS = (narrow: boolean) => `(() => {
	const vw = document.documentElement.clientWidth;
	const name = ${ELEMENT_NAME_JS};
	const scrolls = (el) => { const o = getComputedStyle(el).overflowX; return o === "auto" || o === "scroll"; };
	const shown = ${PAINTS_JS};
	const region = ${REGION_VISIBLE_JS};
	const all = [...document.body.querySelectorAll("*")];
	const wideners = ${WIDENERS_JS};
	const contentWidth = (el) => { const s = getComputedStyle(el); return el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); };
	const heldWide = (svg, el) => shown(svg) && parseFloat(getComputedStyle(svg).minWidth) > contentWidth(el) + 1;
	const wideByDesign = (el) => el.matches("table") || [...el.querySelectorAll("table, math")].some((t) => t.getBoundingClientRect().width > el.clientWidth + 1)
		|| [...el.querySelectorAll("svg")].some((svg) => heldWide(svg, el));
	const tinyFix = ${TINY_TEXT_FIX_JS};
	const pinnedDrawing = (el) => {
		const panel = el.matches(".schematic, .mermaid") && el.closest(".beside > :nth-child(2)");
		return panel && getComputedStyle(panel).position === "sticky";
	};
	// What to try for a drawing's shape, by its kind: a schematic, a sequence diagram (which has one layout), any other diagram.
	const layoutFix = (drawing, [schematic, sequence, diagram]) =>
		(drawing.matches(".schematic") ? schematic : drawing.querySelector(":scope > .pele-sequence") ? sequence : diagram) + ", or split it if it cannot fit";
	const narrowerFix = (el) => {
		if (!el.closest('.beside[data-width="full"]')) return "lay the drawing out again to fit the .beside column, or give it the full width";
		return "the .beside has the full width already, so " + layoutFix(el, ["stack its stages vertically", "give it fewer participants or shorter texts", "lay it out taller (direction TB instead of LR, or parts grouped in subgraphs)"]);
	};
	const inner = all.filter((el) => scrolls(el) && region(el) && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && (pinnedDrawing(el) || !wideByDesign(el)));
	const hides = (el) => { const o = getComputedStyle(el); return (o.overflowX === "hidden" || o.overflowX === "clip") && o.textOverflow !== "ellipsis"; };
	const cut = all.filter((el) => hides(el) && region(el) && el.clientWidth > 1 && el.scrollWidth > el.clientWidth + 1);
	const warnings = cut.slice(0, 6).map((el) => name(el) + " has content cut off: " + el.scrollWidth + "px of content in " + el.clientWidth + "px (overflow " + getComputedStyle(el).overflowX + "): let it wrap or shrink, or move it into a .scroll table");
	const largeBand = 24 * parseFloat(getComputedStyle(document.documentElement).fontSize);
	for (const panel of document.querySelectorAll('.beside[data-width="full"] > :nth-child(2):is(figure, .fig)')) {
		if (getComputedStyle(panel).position !== "sticky" || !panel.previousElementSibling?.matches("ol, ul")) continue;
		// Match the simple drawing figures sized by the full-width .beside rules in 02-layout.css.
		if (panel.querySelector(":scope > :not(h2, h3, figcaption, .mermaid, .schematic, img)")) continue;
		const column = contentWidth(panel);
		const drawings = panel.querySelectorAll(":scope > img, :scope > :is(.schematic, .mermaid) > svg");
		const width = [...drawings].filter(shown).reduce((max, el) => Math.max(max, el.getBoundingClientRect().width), 0);
		if (width > 0 && width < column / 2 && column - width > largeBand) {
			warnings.push(name(panel.parentElement) + ": drawing uses only " + Math.round(width) + "px of its " + Math.round(column) + "px pinned column: repack with the current kit or remove a page rule stretching the column");
		}
	}
	const shorterFix = (svg) => layoutFix(svg.parentElement, ["place its parts along a wider row", "show fewer of its messages", "lay it out wider than tall (direction LR, or parts grouped in subgraphs)"]);
	for (const panel of document.querySelectorAll(".scrolly > [data-stepper] > *")) {
		const style = getComputedStyle(panel);
		if (style.position !== "sticky" || style.overflowY === "visible" || !panel.clientHeight) continue;
		// The panel may scroll through padding alone. Check the visible copy against the pin, not the viewport.
		const top = panel.getBoundingClientRect().top + panel.clientTop;
		const drawing = [...panel.querySelectorAll(":is(.mermaid, .schematic) > svg")].filter(shown).find((svg) => {
			const box = svg.getBoundingClientRect();
			return box.top < top - 1 || box.bottom > top + panel.clientHeight + 1;
		});
		if (drawing) warnings.push(name(panel.parentElement.parentElement) + ": " + name(drawing.parentElement) + " is cut off vertically inside the " + panel.clientHeight + "px pin: " + shorterFix(drawing));
	}
	for (const panel of document.querySelectorAll(".beside > :nth-child(2)")) {
		if (getComputedStyle(panel).position !== "sticky") continue;
		const room = parseFloat(getComputedStyle(panel).maxBlockSize) || innerHeight;
		const drawing = [...panel.querySelectorAll(":is(.mermaid, .schematic) > svg")].filter(shown).find((svg) => {
			const box = svg.getBoundingClientRect();
			return box.height > box.width && box.height > room * ${TALL_PIN};
		});
		if (!drawing) continue;
		const box = drawing.getBoundingClientRect();
		warnings.push(name(panel.parentElement) + ": its pinned drawing is " + Math.round(box.width) + "x" + Math.round(box.height) + " px, taller than wide and filling the " + Math.round(room) + " px window, so its section's first screen shows only part of it: " + shorterFix(drawing));
	}
	if (${narrow} && !document.querySelector('meta[name="viewport"]')) warnings.push('no <meta name="viewport" content="width=device-width, initial-scale=1">: phones lay the page out at desktop width and shrink it');
	if (${narrow}) for (const svg of document.querySelectorAll("svg")) {
		if (!shown(svg)) continue;
		const scale = svg.getScreenCTM()?.a ?? 1;
		const tiny = [...svg.querySelectorAll("text, foreignObject *")]
			.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
			.map((el) => ({ px: parseFloat(getComputedStyle(el).fontSize) * scale, text: el.textContent.trim().slice(0, 24) }))
			.filter((t) => t.px < ${TINY_TEXT_PX}).sort((a, b) => a.px - b.px);
		if (tiny.length) warnings.push(name(svg.parentElement) + " svg: " + tiny.length + " text item(s) render under ${TINY_TEXT_PX} px at " + vw + " px wide (smallest " + tiny[0].px.toFixed(1) + " px, '" + tiny[0].text + "'): " + tinyFix(svg, tiny[0].px));
	}
	const tall = [...document.querySelectorAll(".mermaid, .chart, svg, canvas")].filter((el) => shown(el) && el.getBoundingClientRect().height > innerHeight * ${TALL_FIGURE});
	for (const el of tall.filter((el) => !tall.some((o) => o !== el && o.contains(el)))) {
		const h = el.getBoundingClientRect().height;
		warnings.push(name(el) + " is " + Math.round(h) + " px tall, " + (h / innerHeight).toFixed(1) + " viewports (limit ${TALL_FIGURE}): shrink it, split it or move detail behind a click");
	}
	const ids = new Map();
	for (const el of document.querySelectorAll("[id]")) if (el.id) ids.set(el.id, [...(ids.get(el.id) ?? []), el]);
	const repeated = [...ids].filter(([, els]) => els.length > 1).map(([id, els]) => 'the id "' + id + '" is on ' + els.length + " elements (" + els.map(name).join(", ") + "): scripts, label for, #links and --do steps find only the first; give each its own id");
	return {
		overflow: document.documentElement.scrollWidth > vw + 1, culprits: document.documentElement.scrollWidth > vw + 1 ? wideners([document.body, ...all], vw) : [], warnings, repeated,
		scrolls: inner.slice(0, 6).map((el) => name(el) + " (content " + el.scrollWidth + "px in " + el.clientWidth + "px)" + (pinnedDrawing(el) ? ": " + narrowerFix(el) : "")),
	};
})()`;

/** Runs in the page before any step: the headline, the figures at least partly in the first viewport (outermost only) and the largest list of in-page links in view. */
export const FIRST_SCREEN_JS = `(() => {
	const name = ${ELEMENT_NAME_JS};
	const shown = ${PAINTS_JS};
	const seen = (el) => { if (!shown(el)) return false; const r = el.getBoundingClientRect(); return r.width >= 120 && r.height >= 80 && Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) >= Math.min(200, r.height * 0.4); };
	const found = [...document.querySelectorAll("figure, .fig, .chart, .mermaid, .dg, svg, canvas, img")].filter(seen);
	const outer = found.filter((el) => !found.some((o) => o !== el && o.contains(el)));
	const headline = document.querySelector("h1")?.textContent.replace(/\\s+/g, " ").trim() ?? "";
	const lists = new Map();
	for (const a of document.querySelectorAll('a[href^="#"]')) {
		const r = a.getBoundingClientRect();
		const list = a.closest("ol, ul, nav");
		if (list && shown(a) && r.width > 0 && r.top >= 0 && r.bottom <= innerHeight) lists.set(list, (lists.get(list) ?? 0) + 1);
	}
	return { links: Math.max(0, ...lists.values()), headline: headline.length > 110 ? headline.slice(0, 107) + "..." : headline, figures: outer.map(name) };
})()`;

/**
 * Runs in the page: every drill-down hash the page links to ("#repo/mobile") or declares (static views, data-view="a/b"), in
 * document order, one per route (the part before the first ?, decoded, as views.js compares routes), a link to an anchor in a
 * static view counting as one to the view, which views.js opens for it; view templates nothing links to.
 */
export const DISCOVER_JS = `(() => {
	const names = new Set([...document.querySelectorAll("[data-view]")].map((v) => v.dataset.view));
	const route = (${PAGE_ROUTES_JS})();
	const hashOf = (view) => view.replace(/\\?/g, '%3F');
	const byRoute = new Map([...names].filter((n) => n.includes("/")).map((n) => [route(hashOf(n)).key, '#' + hashOf(n)]));
	const claim = (h) => {
		const {key, name} = route(h);
		if (name && !byRoute.has(key)) byRoute.set(key, "#" + h);
		return name ? undefined : document.getElementById(key)?.closest("[data-view]:not([data-fill])");
	};
	for (const a of document.querySelectorAll('a[href^="#"]')) {
		const holder = claim(a.getAttribute("href").slice(1));
		if (holder) claim(hashOf(holder.dataset.view));
	}
	const reached = (n) => [...byRoute.keys()].some((r) => r === n || r.startsWith(n + "/"));
	// The selected chapter is already checked as the overview. The rest are deep links like Views.
	const chapters = [...document.querySelectorAll('main[data-navigation="tabs"] [data-chapter-away][data-chapter-route]')]
		.map(section => '#' + section.dataset.chapterRoute);
	return { hashes: [...chapters, ...byRoute.values()], templates: [...names].filter((n) => !n.includes("/") && !reached(n)) };
})()`;

export const SCROLL_BUDGET_MS = 3000;
const SWEEP_TICK_MS = 80;
/** Stable report identity; coverage details can differ across screens of the same overview or view. */
export const SWEEP_WARNING = "scroll sweep incomplete";
/**
 * Runs in the page: sweeps the document, then laid-out auto/scroll containers on both axes, following growing content and waiting
 * for scroll events and observers. The budget is shared by all targets per page load, never multiplied by inner scrollers.
 * Returns at most one incomplete-sweep warning per load; report.ts groups it per overview/view, even when coverage differs across screens.
 * Restores inner and ancestor positions (including non-target overflow:hidden boxes) and returns the document to the top,
 * with one bounded event-delivery tick after restoration.
 */
export const scrollSweepJs = (budget = SCROLL_BUDGET_MS) => `(async () => {
	const end = performance.now() + ${budget};
	const tick = () => new Promise((done) => {
		const timer = setTimeout(done, ${SWEEP_TICK_MS});
		requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); done(); }));
	});
	const shown = ${REGION_VISIBLE_JS};
	const name = ${ELEMENT_NAME_JS};
	const root = document.scrollingElement;
	const axes = (el) => {
		const style = getComputedStyle(el);
		const allows = (overflow) => overflow === "auto" || overflow === "scroll";
		return {
			x: (el === root || allows(style.overflowX)) && el.scrollWidth > el.clientWidth,
			y: (el === root || allows(style.overflowY)) && el.scrollHeight > el.clientHeight,
		};
	};
	const positions = new Map();
	const target = (el) => {
		const ancestors = [];
		for (let p = el; p; p = p.parentElement) ancestors.push(p);
		// Save parents before children, once: reverse restoration then runs inside-out, with the document last.
		for (const p of ancestors.reverse()) if (!positions.has(p)) {
			positions.set(p, { left: p === root ? 0 : p.scrollLeft, top: p === root ? 0 : p.scrollTop });
		}
		return { el, done: false };
	};
	const targets = root ? [target(root)] : [];
	const discovered = new Set([root]);
	const discover = () => {
		for (const el of [document.body, ...document.body.querySelectorAll("*")]) {
			if (discovered.has(el)) continue;
			const { x, y } = axes(el);
			if (!(x || y) || !el.clientWidth || !el.clientHeight || !shown(el)) continue;
			discovered.add(el);
			targets.push(target(el));
		}
	};
	discover();
	const limits = (el) => {
		const { x, y } = axes(el);
		return { x: x ? el.scrollWidth - el.clientWidth : 0, y: y ? el.scrollHeight - el.clientHeight : 0 };
	};
	// Convert the visible padding box back to CSS pixels: client sizes alone can be larger than what the reader sees.
	const box = (el) => {
		const r = el.getBoundingClientRect();
		const sx = r.width / (el.offsetWidth || r.width || 1), sy = r.height / (el.offsetHeight || r.height || 1);
		const left = r.left + el.clientLeft * sx, top = r.top + el.clientTop * sy;
		return { left, top, right: left + el.clientWidth * sx, bottom: top + el.clientHeight * sy, sx, sy };
	};
	const visible = (el) => {
		if (el === root) return { width: el.clientWidth, height: Math.min(el.clientHeight, innerHeight) };
		const r = box(el);
		let left = Math.max(0, r.left), top = Math.max(0, r.top);
		let right = Math.min(innerWidth, r.right), bottom = Math.min(innerHeight, r.bottom);
		for (let child = el, p; child; child = p) {
			const s = getComputedStyle(child);
			// Positioned boxes can escape intervening clips; a viewport-fixed containing block ends the chain.
			p = s.position === "absolute" || s.position === "fixed" ? child.offsetParent : child.parentElement;
			if (!p || p === root) break;
			const style = getComputedStyle(p);
			const html = getComputedStyle(document.documentElement);
			if (p === document.body && html.overflowX === "visible" && html.overflowY === "visible"
				&& html.contain === "none" && style.contain === "none") continue;
			const clip = box(p);
			if (style.overflowX !== "visible") { left = Math.max(left, clip.left); right = Math.min(right, clip.right); }
			if (style.overflowY !== "visible") { top = Math.max(top, clip.top); bottom = Math.min(bottom, clip.bottom); }
		}
		return { width: Math.max(0, right - left) / (r.sx || 1), height: Math.max(0, bottom - top) / (r.sy || 1) };
	};
	const reveal = (el) => {
		const before = [];
		for (let p = el.parentElement; p; p = p.parentElement) before.push([p, p.scrollLeft, p.scrollTop]);
		el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
		return before.some(([p, left, top]) => p.scrollLeft !== left || p.scrollTop !== top);
	};
	let moved = false;
	const walk = async (target) => {
		const { el } = target;
		if (performance.now() >= end) return;
		const direction = getComputedStyle(el).direction === "rtl" ? -1 : 1;
		const reset = el.scrollLeft !== 0 || el.scrollTop !== 0;
		const brought = el !== root && reveal(el);
		el.scrollTo({ left: 0, top: 0, behavior: "instant" });
		if (reset || brought) {
			moved = true;
			// Yield at the beginning too: otherwise reset and advance coalesce into one scroll/observer delivery.
			await tick();
		}
		for (;;) {
			const max = limits(el);
			if (Math.abs(el.scrollLeft) >= max.x && el.scrollTop >= max.y) { target.done = true; return; }
			if (performance.now() >= end) return;
			if (el !== root && reveal(el)) {
				moved = true;
				await tick();
				continue;
			}
			const span = visible(el);
			// A box that scrolling cannot expose stays incomplete, but must not starve later visible panels.
			if (!span.width || !span.height) return;
			moved = true;
			// Visit each row, not just the diagonal: observers can sit in either off-diagonal corner.
			const nextRow = Math.abs(el.scrollLeft) >= max.x;
			el.scrollTo({
				left: nextRow ? 0 : direction * Math.min(Math.abs(el.scrollLeft) + span.width, max.x),
				top: nextRow ? Math.min(el.scrollTop + span.height, max.y) : el.scrollTop,
				behavior: "instant",
			});
			await tick();
		}
	};
	try {
		if (root) await walk(targets[0]);
		// Document scroll handlers can reveal or insert panels. They join the same queue and deadline, once each.
		discover();
		for (const target of targets) if (target.el !== root) await walk(target);
	} finally {
		for (const [el, { left, top }] of [...positions].reverse()) el.scrollTo({ left, top, behavior: "instant" });
		if (moved) await tick();
	}
	const missed = targets.filter((t) => !t.done);
	if (!missed.length) return [];
	const parts = [];
	if (missed.some((t) => t.el === root)) parts.push("document not reached");
	const panels = missed.filter((t) => t.el !== root);
	if (panels.length) parts.push(panels.length + " inner scroller(s) not reached (" + panels.slice(0, 3).map((t) => name(t.el)).join(", ") + (panels.length > 3 ? ", …" : "") + ")");
	const cutoff = performance.now() >= end ? "${budget / 1000} s budget exhausted; " : "";
	return ["${SWEEP_WARNING}: " + cutoff + parts.join("; ") + ": scroll the rest by hand"];
})()`;

/** Page function: the elements, anywhere on the page, of the refs a stepper's own captions name in data-refs (kit Stepper refs). */
const NAMED_PARTS_JS = `(stepper) => {
	const refs = (text) => (text ?? "").split(/\\s+/).filter(Boolean);
	const named = new Set([...stepper.querySelectorAll("[data-captions] > [data-refs]")].filter((li) => li.closest("[data-stepper]") === stepper).flatMap((li) => refs(li.dataset.refs)));
	return named.size ? [...document.querySelectorAll("[data-ref]")].filter((el) => refs(el.dataset.ref).some((ref) => named.has(ref))) : [];
}`;

/** The most elements of one ref, or parts of one stepper, that LINKED_JS compares: enough for any prose a reader links by hand. */
const LINKED_MAX = 40;
/**
 * Runs in the page at desktop width: linked parts a reader cannot see on one screen. The elements kit:link.js links (is-linked)
 * that share a ref, and each stepper's captions and its parts (its data-step parts and, anywhere on the page, the elements of
 * the refs its captions name in data-refs), are seen together when some scroll position shows a
 * part of each (24 px, or half of a smaller one). Parts of one SVG are one place, as kit:link.js counts places, and never
 * partners of each other. A part under a sticky box
 * (a .beside figure) is measured by scrolling the other part to the top and the bottom of the viewport, so a pinned figure
 * counts where it is pinned; the rest by their distance in the document. Refs with a part out of sight of every partner
 * are grouped by the pair of places they link. A stepper with a part out of its captions' sight still warns separately.
 * Restores the scroll position.
 */
export const LINKED_JS = `(() => {
	const shown = ${PAINTS_JS};
	const tag = ${ELEMENT_NAME_JS};
	const name = (el) => { const text = el.textContent.replace(/\\s+/g, " ").trim(); return el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (text ? ' "' + (text.length > 24 ? text.slice(0, 21) + "..." : text) + '"' : ""); };
	const root = document.scrollingElement;
	const start = root.scrollTop;
	const screen = innerWidth + "x" + innerHeight;
	/** The figure or code block a part belongs to (its outermost svg, else its pre), or null for a mention in prose. */
	const figure = (el) => { let svg = el.closest("svg"); for (let up = svg?.parentElement?.closest("svg"); up; up = up.parentElement?.closest("svg")) svg = up; return svg ?? el.closest("pre"); };
	const place = (el) => figure(el) ?? el;
	const pinned = (el) => { for (let p = el; p; p = p.parentElement) { const at = getComputedStyle(p).position; if (at === "sticky" || at === "fixed") return true; } return false; };
	const margin = (r) => Math.min(24, r.height / 2);
	const inView = (el) => { const r = el.getBoundingClientRect(); return r.bottom >= margin(r) && r.top <= innerHeight - margin(r); };
	const probe = (anchor, other) => {
		const r = anchor.getBoundingClientRect();
		for (const y of [root.scrollTop + r.top, root.scrollTop + r.bottom - innerHeight]) {
			root.scrollTo({ top: y, behavior: "instant" });
			if (inView(anchor) && inView(other)) return true;
		}
		return false;
	};
	const together = (a, b) => {
		if (a.contains(b) || b.contains(a)) return true;
		if (pinned(a) || pinned(b)) return (!pinned(a) && probe(a, b)) || (!pinned(b) && probe(b, a)) || (pinned(a) && pinned(b) && probe(a, b));
		const [ra, rb] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
		const gap = Math.max(rb.top - ra.bottom, ra.top - rb.bottom);
		return gap + margin(ra) + margin(rb) <= innerHeight;
	};
	/** A term in running text: a phrasing element (span, code, strong ...) outside every figure and code block. */
	const phrasing = new Set(["A", "ABBR", "B", "CODE", "DFN", "EM", "I", "KBD", "MARK", "Q", "SAMP", "SMALL", "SPAN", "STRONG", "SUB", "SUP", "VAR"]);
	const mention = (el) => phrasing.has(el.tagName) && !figure(el);
	// For the warning, keep drawings, code blocks and lists distinct. Group other cards and mentions on the same branch.
	const branch = (part, other) => {
		let el = part;
		while (el.parentElement && !el.parentElement.contains(other)) el = el.parentElement;
		return el;
	};
	const groupPlace = (part, other) => figure(part) ?? part.closest("ul, ol, dl, menu") ?? branch(part, other);
	const groups = new Map();
	const group = (ref, part, other) => {
		let a = groupPlace(part, other);
		let b = groupPlace(other, part);
		if (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING) [a, b] = [b, a];
		if (!groups.has(a)) groups.set(a, new Map());
		const peers = groups.get(a);
		if (!peers.has(b)) peers.set(b, new Set());
		peers.get(b).add(ref);
	};
	const label = (el) => {
		const box = el.localName === "svg" ? el.closest(".schematic, .mermaid, figure") ?? el : el;
		return box.id ? box.localName + "#" + box.id : name(box);
	};
	const namedParts = ${NAMED_PARTS_JS};
	const warnings = [];
	try {
		const byRef = new Map();
		for (const el of document.querySelectorAll("[data-ref].is-linked")) {
			if (!shown(el)) continue;
			for (const ref of el.dataset.ref.split(/\\s+/).filter(Boolean)) byRef.set(ref, [...(byRef.get(ref) ?? []), el]);
		}
		for (const [ref, matched] of byRef) {
			const parts = matched.slice(0, ${LINKED_MAX});
			const prose = parts.every(mention);
			for (const a of parts) {
				// Mentions in neighbouring paragraphs do not vouch for each other while their figure is far away.
				const partners = parts.filter((b) => place(a) !== place(b) && (prose || !(mention(a) && mention(b))));
				if (!partners.some((b) => together(a, b))) for (const b of partners) group(ref, a, b);
			}
		}
		for (const [a, peers] of groups) for (const [b, refs] of peers) {
			const count = refs.size;
			const sample = [...refs].slice(0, 3).map((ref) => JSON.stringify(ref)).join(", ") + (count > 3 ? " and " + (count - 3) + " more" : "");
			warnings.push(count + (count === 1 ? " data-ref (" : " data-refs (") + sample + (count === 1 ? ") links " : ") link ") + label(a) + " and " + label(b) + " more than a screen apart at " + screen + ": put the text beside its figure in .beside, or link only parts that share a screen");
		}
		for (const stepper of document.querySelectorAll("[data-stepper][data-live]")) {
			const captions = stepper.querySelector("[data-captions]");
			if (!captions || !shown(captions)) continue;
			const own = [...stepper.querySelectorAll("[data-step]")].filter((el) => el.closest("[data-stepper]") === stepper);
			const parts = [...own, ...namedParts(stepper)].filter(shown).slice(0, ${LINKED_MAX});
			const far = parts.filter((el) => !together(captions, el));
			if (far.length) warnings.push(tag(stepper) + ": its captions and the parts they light are more than a screen apart at " + screen + " (" + far.slice(0, 3).map(name).join(", ") + "): make the picture shorter, so it fits one screen with its captions, put the captions first (Stepper captionsFirst), or name in refs only parts near them");
		}
	} finally {
		root.scrollTo({ top: start, behavior: "instant" });
	}
	return warnings;
})()`;

const STEPPER_BUDGET_MS = 3000;
const STEPPER_MAX_STEPS = 40;
/**
 * Runs in the page: steps every working stepper (kit:steps.js) until its content, captions and controls aside, looks different
 * from the step it opened on, then returns it there, also when stepping throws. A caption-only stepper is legitimate when the
 * page redraws on stepchange (the stepper's own markup then changes), so pack cannot tell; stepping it shows it. The states
 * of the parts its captions name (kit Stepper refs) count wherever those parts are. Canvases
 * count by their pixels, since a chart redraw leaves the markup as it was. One stepper takes at most 40 steps and the page 3 s;
 * a stepper still unchanged when either runs out is reported as not fully checked rather than as caption-only.
 */
export const STEPPERS_JS = `(async () => {
	if (!window.Steps) return [];
	const name = ${ELEMENT_NAME_JS};
	const end = performance.now() + ${STEPPER_BUDGET_MS};
	const frame = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 30)));
	const namedParts = ${NAMED_PARTS_JS};
	const look = (root) => {
		const copy = root.cloneNode(true);
		copy.querySelectorAll("[data-captions], .player").forEach((el) => el.remove());
		return copy.innerHTML + [...root.querySelectorAll("canvas")].map((c) => c.toDataURL()).join("") + namedParts(root).map((el) => el.getAttribute("data-state")).join();
	};
	/** The steps taken before the stepper looked different, or -1 when it did. */
	const unchangedSteps = async (root, start, total) => {
		const baseline = look(root);
		let taken = 0;
		for (let step = 1; step <= total; step++) {
			if (step === start) continue;
			if (taken === ${STEPPER_MAX_STEPS} || performance.now() > end) return taken;
			Steps.refresh(root, step);
			taken++;
			await frame();
			if (look(root) !== baseline) return -1;
		}
		return taken;
	};
	const warnings = [];
	for (const root of document.querySelectorAll("[data-stepper][data-live]")) {
		const range = root.querySelector(".player input[type=range]");
		const total = Number(range?.max) || 0;
		const start = Number(range?.value) || total;
		let taken;
		try {
			taken = await unchangedSteps(root, start, total);
		} finally {
			Steps.refresh(root, start);
			await frame();
		}
		if (taken < 0 || total < 2) continue;
		warnings.push(taken + 1 < total
			? name(root) + " was not fully checked: its first " + (taken + 1) + " of " + total + " steps change only the captions, and check stops after ${STEPPER_MAX_STEPS} steps or ${STEPPER_BUDGET_MS / 1000} s: step through the rest by hand"
			: name(root) + " steps through " + total + " captions, but nothing else in it changes: show it whole without a Stepper, mark its parts with data-step=\\"<n>\\" or name their refs in refs (kit Stepper)");
	}
	return warnings;
})()`;
