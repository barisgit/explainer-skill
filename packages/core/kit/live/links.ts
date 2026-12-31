/*
 * Linked parts within one FigScope: elements that share a data-ref light up together, by kit:link.js's rules (kit link). That
 * script reads and marks the whole document, a host's own data-ref attributes and other scopes included, so this is a copy of its
 * rules bound to one root; what lights and how it looks stay the theme's.
 */
import { refsOf, writeStates } from "./ref-states.ts";
import { owned, targetIn } from "./scope.ts";

/** Elements the browser already makes focusable. */
const NATIVE = "a[href], button, input, select, textarea, summary";
const WATCHED = "[data-ref], [data-ref-states]";

/** The outermost SVG holding `el`, or null outside any SVG. */
function outermostSvg(el: Element): SVGSVGElement | null {
	let svg = el.closest("svg");
	for (let up = svg?.parentElement?.closest("svg"); up; up = up.parentElement?.closest("svg")) {
		svg = up;
	}
	return svg;
}

/** The place an element sits in: its outermost SVG (a phone copy's is the drawing before it), else its pre, else itself. */
function placeOf(el: Part): Element {
	const svg = outermostSvg(el);
	const twin = svg?.matches("svg[data-phone]") ? svg.previousElementSibling : null;
	return twin instanceof SVGSVGElement ? twin : (svg ?? el.closest("pre") ?? el);
}

/** The refs among `parts` whose elements sit in two places or more. */
function linkingRefs(parts: Part[]): Set<string> {
	const places = new Map<string, Set<Element>>();
	for (const el of parts) {
		for (const ref of refsOf(el)) {
			places.set(ref, (places.get(ref) ?? new Set()).add(placeOf(el)));
		}
	}
	return new Set([...places].filter(([, where]) => where.size > 1).map(([ref]) => ref));
}

/** Marks a part as linked or not, and keyboard-reachable while it is; only a tabindex set here is taken away. */
function mark(el: Part, on: boolean) {
	el.classList.toggle("is-linked", on);
	const wanted = on && !el.matches(NATIVE) && (!el.closest("svg") || el.matches("[data-tag]"));
	if (wanted && !el.hasAttribute("tabindex")) {
		el.tabIndex = 0;
		el.dataset.kitFocusable = "";
	} else if (!wanted && el.dataset.kitFocusable !== undefined) {
		el.removeAttribute("tabindex");
		delete el.dataset.kitFocusable;
	}
}

/** What links in `root` and what of it is lit: refresh() recounts, light(part) lights the refs of `part`. */
function linksIn(root: HTMLElement) {
	let linked = new Set<string>();
	let parts: Part[] = [];
	let lit: Part[] = [];
	let dimmed: SVGSVGElement[] = [];
	let shown = "";

	function light(active: Part | null) {
		const refs = active?.isConnected ? refsOf(active).filter((ref) => linked.has(ref)) : [];
		for (const el of lit) {
			el.classList.remove("is-lit");
		}
		for (const svg of dimmed) {
			svg.classList.remove("has-lit");
		}
		lit = parts.filter((el) => refsOf(el).some((ref) => refs.includes(ref)));
		for (const el of lit) {
			el.classList.add("is-lit");
		}
		dimmed = [...new Set(lit.map(outermostSvg).filter((svg) => svg !== null))];
		for (const svg of dimmed) {
			svg.classList.add("has-lit");
		}
		if (refs.join(" ") !== shown) {
			shown = refs.join(" ");
			root.dispatchEvent(new CustomEvent("ref", { bubbles: true, detail: { refs } }));
		}
	}

	return {
		light,
		links: (el: Part) => parts.includes(el),
		refresh() {
			// A Recall's own text is hidden: its mentions show copies.
			const all = owned<Part>(root, "[data-ref]").filter((el) => !el.closest("explainer-recall"));
			linked = linkingRefs(all);
			const next = all.filter((el) => refsOf(el).some((ref) => linked.has(ref)));
			for (const el of parts.filter((part) => !next.includes(part))) {
				mark(el, false);
			}
			for (const el of next) {
				mark(el, true);
			}
			parts = next;
		},
		/** Puts back the classes a part lost as its component rendered its own anew; one that is there is not written. */
		restore() {
			for (const [marked, name] of [
				[parts, "is-linked"],
				[lit, "is-lit"],
				[dimmed, "has-lit"],
			] as const) {
				for (const el of marked) {
					el.classList.toggle(name, true);
				}
			}
		},
		clear() {
			light(null);
			for (const el of parts) {
				mark(el, false);
			}
		},
	};
}

/** Whether a change in the page touched a ref or a declaration, by what was added, removed or renamed. */
const touchesRefs = (records: MutationRecord[]) =>
	records.some(
		(r) =>
			r.attributeName === "data-ref" ||
			[...r.addedNodes, ...r.removedNodes].some(
				(n) => n instanceof Element && (n.matches(WATCHED) || n.querySelector(WATCHED) !== null),
			),
	);

/**
 * Lights the linked parts in `root` on hover, keyboard focus and click, and writes the states its steppers and Explores declare.
 * A click pins until the next click anywhere or Escape. Returns what undoes it.
 */
export function wireLinks(root: HTMLElement): () => void {
	const links = linksIn(root);
	const listening = new AbortController();
	let hovered: Part | null = null;
	let focused: Part | null = null;
	let pinned: Part | null = null;
	let onKeyboard = true;

	const paint = () => links.light(hovered ?? (onKeyboard ? focused : null) ?? pinned);
	const refresh = () => {
		writeStates(root);
		links.refresh();
		pinned = pinned && links.links(pinned) ? pinned : null;
		paint();
	};
	const partOf = (event: Event) => {
		const part = targetIn<Part>(root, event, "[data-ref]");
		return part && links.links(part) ? part : null;
	};
	const on = <K extends keyof DocumentEventMap>(type: K, heard: (e: DocumentEventMap[K]) => void) =>
		document.addEventListener(
			type,
			(event) => {
				heard(event);
				paint();
			},
			{ signal: listening.signal },
		);
	on("pointerover", (event) => {
		hovered = event.pointerType === "touch" ? hovered : partOf(event);
	});
	on("focusin", (event) => {
		focused = partOf(event);
	});
	on("focusout", () => {
		focused = null;
	});
	on("pointerdown", () => {
		onKeyboard = false;
	});
	on("click", (event) => {
		const target = partOf(event);
		pinned = target === pinned ? null : target;
	});
	on("keydown", (event) => {
		if (event.key === "Escape") {
			pinned = null;
		} else {
			onKeyboard = true;
		}
	});

	refresh();
	const watcher = new MutationObserver((records) => {
		if (touchesRefs(records)) {
			refresh();
		} else if (records.some(({ attributeName }) => attributeName?.startsWith("data-"))) {
			writeStates(root);
		}
		links.restore();
	});
	watcher.observe(root, {
		subtree: true,
		childList: true,
		attributeFilter: ["class", "data-ref", "data-ref-states", "data-step-motion"],
	});
	return () => {
		watcher.disconnect();
		listening.abort();
		links.clear();
	};
}
