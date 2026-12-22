/*
 * Charts and plots drawn while pack renders the page: Chart and Plot put what the drawer returns inside their element, so the
 * figure is in the page before any script runs, with scripts off and in print. pack sets the drawer (src/mdx/draw.ts) in the
 * module it renders one page with; in the browser there is none, and the kit scripts draw over what pack drew.
 */

/**
 * The figure's element, by what sizes it: its classes, its id (which a page's CSS may name) and its `height` prop, which for a
 * bar plot sized by its bars (`grows`) is the height of its rows, the lines its markers' labels take added to it.
 */
export interface Place {
	classes: readonly string[];
	id: string | undefined;
	height: string | undefined;
	grows?: boolean;
}

/** Draws a figure as markup for the inside of its element, sized for `place` as the theme and the page's CSS size it. */
export interface Drawer {
	validateChart(option: ChartOption): void;
	validatePlot(option: PlotOption): void;
	chart(option: ChartOption, place: Place): string;
	plot(option: PlotOption, place: Place, label: string): string;
	/** Says what drawing a figure pack does not draw (an Explore's other frames) would warn of, each warning led by `call`. */
	diagnose(call: string, figure: { chart?: ChartOption; plot?: PlotOption }, place: Place): void;
	/** Says something else about the page to its author, as one of pack's warnings. */
	warn(warning: string): void;
	/** The lines a plot's markers' labels take on top as pack draws it: the same in every copy, or the widest copy's. */
	plotMarkLines(option: PlotOption, place: Place): number;
}

let drawer: Drawer | undefined;

/** Sets the drawer pack renders the page with. */
export function setDrawer(next: Drawer): void {
	drawer = next;
}

/** Checks a pack-visible chart option even when it is not the initial drawing (Explore's computed frames). No-op in the browser. */
export function validateChart(option: ChartOption): void {
	drawer?.validateChart(option);
}

/** Checks a pack-visible plot option even when it is not the initial drawing (Explore's computed frames). No-op in the browser. */
export function validatePlot(option: PlotOption): void {
	drawer?.validatePlot(option);
}

/** Says what an Explore frame `call` other than the one drawn would warn of as pack drew it on `place`. No-op in the browser. */
export function diagnoseFrame(
	call: string,
	figure: { chart?: ChartOption; plot?: PlotOption },
	place: Place,
): void {
	drawer?.diagnose(call, figure, place);
}

/** Adds a component's own warning to what pack says about the page. No-op in the browser. */
export function packWarning(warning: string): void {
	drawer?.warn(warning);
}

/**
 * What the figure's element holds as its component renders: what pack draws while it renders the page, or nothing in the
 * browser, where the element is left as it was, so hydration keeps what pack drew until the kit script draws over it.
 */
export function drawnInside(draw: (drawer: Drawer) => string): {
	dangerouslySetInnerHTML: { __html: string };
} {
	return { dangerouslySetInnerHTML: { __html: drawer ? draw(drawer) : "" } };
}

/** The place of a figure whose element has the classes `classes` (one string, as in class="..."), `id` and `height`. */
export const placeOf = (
	classes: string,
	id: string | undefined,
	height: string | undefined,
	grows = false,
): Place => ({
	classes: classes.split(/\s+/).filter(Boolean),
	id,
	height,
	grows,
});

/** The lines a plot's markers' labels take as pack draws it (see Drawer), or 1 in the browser, where plot.js sets them. */
export const drawnMarkLines = (option: PlotOption, place: Place): number =>
	drawer ? drawer.plotMarkLines(option, place) : 1;

/** The style attribute that gives an element the `height` prop as its block size. */
export const heightStyle = (height: string | undefined) =>
	height ? `block-size:${height}` : undefined;
