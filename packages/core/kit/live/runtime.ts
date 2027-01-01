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
import { bindSteppers } from "./steppers.ts";

const { Plot: plot, Steps: steps } = window;
delete (window as Window & { __figScopedSteps?: boolean }).__figScopedSteps;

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

/** Wire only steppers owned by this live scope. */
export const wireSteppers = (root: HTMLElement) => bindSteppers(root, steps);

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
	const priority = root.style.getPropertyPriority("--ink");
	root.style.setProperty("--ink", "rgb(1 2 3)");
	queueMicrotask(() => {
		repainting = false;
		root.style.setProperty("--ink", ink, priority);
		if (!(styled || root.style.length)) {
			root.removeAttribute("style");
		}
	});
}
