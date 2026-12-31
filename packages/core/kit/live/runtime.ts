/*
 * The globals the kit's components call in the browser, on a host page: window.Plot and window.Steps are the kit's own scripts,
 * imported for their effect, and Charts and Views stand in for the two that need more than a host gives. They are there once this
 * module has loaded, since a component's effects run before those of the FigScope around it. Browser only: the scripts read the
 * document as they load.
 */
import { hostPlot } from "./host-globals.ts";
import "../parts/plot/areas.ts";
import "../parts/plot/axes.ts";
import "../parts/plot/axis-labels.ts";
import "../parts/plot/bar-labels.ts";
import "../parts/plot/bar-names.ts";
import "../parts/plot/bars.ts";
import "../parts/plot/draw.ts";
import "../parts/plot/ends.ts";
import "../parts/plot/format.ts";
import "../parts/plot/hover.ts";
import "../parts/plot/legend.ts";
import "../parts/plot/marks.ts";
import "../parts/plot/pick.ts";
import "../parts/plot/place.ts";
import "../parts/plot/stems.ts";
import "../parts/plot/tween.ts";
import "../plot.ts";
import "../steps.ts";
import { lateCharts } from "./charts.ts";
import { owned } from "./scope.ts";

const { Plot: plot, Steps: steps } = window;

/** The kit's Plot over a host's `other` of the same name, whose members stay reachable: neither has one the other uses. */
const plotOver = (other: object | undefined): typeof plot =>
	other && other !== plot ? Object.assign(Object.create(other), plot) : plot;

/**
 * Puts the kit's Plot in place as `window.Plot`. A host's own global of that name (Observable Plot's script) keeps working
 * through it; a host that loads one after this module calls ensurePlots() again.
 */
export function ensurePlots(): void {
	if (window.Plot?.make !== plot.make) {
		window.Plot = plotOver(window.Plot);
	}
}
window.Plot = plotOver(hostPlot);

/**
 * Puts in place every global the components call. Views is the page's router, which only Records asks, for its part of the
 * address: a host's address is its own, so Records hears that it has none and keeps its state to itself.
 */
export function ensureFigRuntime(): void {
	ensurePlots();
	window.Steps = steps;
	window.Charts ??= lateCharts;
	window.Views ??= {
		local: () => null,
		setLocal: () => {},
	} satisfies Pick<typeof Views, "local" | "setLocal"> as unknown as typeof Views;
}
ensureFigRuntime();

/** Whether `node` is or holds a part of a stepper. */
const holdsPart = (node: Node) =>
	node instanceof Element && (node.matches("[data-step]") || node.querySelector("[data-step]"));

/** Pauses a stepper that is playing, by its own button. */
const pause = (stepper: Element) =>
	stepper.querySelector<HTMLElement>(".player [data-play][aria-pressed=true]")?.click();

/**
 * Wires every stepper in `root` (`[data-stepper]`), those added later too, and reads one again when a part of it comes, goes or
 * renders its class anew, which drops the step's. Returns what stops the watching and pauses them.
 */
export function wireSteppers(root: HTMLElement): () => void {
	const known = new Set<Element>();
	const wire = (records: MutationRecord[]) => {
		const changed = new Set(
			records
				.filter((r) =>
					r.type === "attributes"
						? holdsPart(r.target)
						: [...r.addedNodes, ...r.removedNodes].some(holdsPart),
				)
				.map(({ target }) => target instanceof Element && target.closest("[data-stepper]")),
		);
		const here = owned(root, "[data-stepper]");
		for (const el of here) {
			if (!known.has(el) || changed.has(el)) {
				known.add(el);
				steps.refresh(el);
			}
		}
		for (const el of known) {
			if (!here.includes(el)) {
				known.delete(el);
				pause(el);
			}
		}
	};
	wire([]);
	const watcher = new MutationObserver(wire);
	// A refresh writes a class only where it is wrong, so its own changes settle.
	watcher.observe(root, { childList: true, subtree: true, attributeFilter: ["class"] });
	return () => {
		watcher.disconnect();
		known.forEach(pause);
	};
}

let repainting = false;

/**
 * Makes canvases (a Chart, a Stage, a Sim) read their colours again. They watch the page's root for a new scheme, not a
 * FigScope, so the root's --ink changes for a moment, before anything paints, and is put back.
 */
export function repaintCanvases(): void {
	if (repainting) {
		return; // another FigScope changed with this one
	}
	repainting = true;
	const root = document.documentElement;
	const styled = root.hasAttribute("style");
	const ink = root.style.getPropertyValue("--ink");
	root.style.setProperty("--ink", "rgb(1 2 3)");
	queueMicrotask(() => {
		repainting = false;
		root.style.setProperty("--ink", ink);
		if (!(styled || root.style.length)) {
			root.removeAttribute("style");
		}
	});
}
