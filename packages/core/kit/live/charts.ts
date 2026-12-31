/*
 * Chart on a host page. ECharts is 1 MB, so the live kit does not import it: a host with a Chart hands over its own with
 * provideECharts, or has loaded window.echarts. Until then `lateCharts` stands in for window.Charts and holds what to draw.
 */

type ChartsApi = typeof Charts;

/** A chart asked for before ECharts was there, the updates it was given since, and its real handle once drawn. */
interface Waiting {
	el: HTMLElement;
	option: ChartOption;
	setup: ((chart: ECharts) => void) | undefined;
	updates: Parameters<ChartHandle["set"]>[];
	handle: ChartHandle | undefined;
}

const waiting = new Set<Waiting>();
let loading: Promise<void> | undefined;

/** `library` as the kit draws with it: a chart in a FigScope takes the font of its place, where charts.ts takes the body's. */
const fontOfPlace = (library: typeof echarts): typeof echarts => ({
	...library,
	init(el, theme, options) {
		const place = el?.closest(".fig-scope") ? el : null;
		const own = place && theme && typeof theme === "object" && "textStyle" in theme;
		const { fontFamily } = own ? getComputedStyle(place) : {};
		return library.init(
			el,
			own ? { ...theme, textStyle: { ...Object(theme.textStyle), fontFamily } } : theme,
			options,
		);
	},
});

async function start(): Promise<void> {
	// charts.ts waits for this before it draws; a canvas does not redraw as a font arrives.
	window.echartsReady = document.fonts.load('500 13px "Geist"').then(
		() => {},
		() => {},
	);
	await import("./charts-runtime.ts");
	for (const chart of waiting) {
		const handle = Charts.make(chart.el, chart.option, chart.setup);
		// In order, through the real set: it alone knows how a patch merges and what `replace` swaps.
		for (const update of chart.updates) {
			handle.set(...update);
		}
		chart.handle = handle;
	}
	waiting.clear();
}

/** Gives Chart the ECharts to draw with: `import * as echarts from "echarts"; provideECharts(echarts)`, before or after the first Chart. */
export function provideECharts(library: typeof echarts): Promise<void> {
	if (!loading) {
		window.echarts = fontOfPlace(library);
		loading = start();
	}
	return loading;
}

function make(el: HTMLElement, option: ChartOption, setup?: (chart: ECharts) => void): ChartHandle {
	const chart: Waiting = { el, option, setup, updates: [], handle: undefined };
	waiting.add(chart);
	if (window.echarts) {
		void provideECharts(window.echarts);
	} else {
		console.warn(
			"@fig/core/live: a Chart waits for ECharts; call provideECharts(echarts) (Plot needs none)",
		);
	}
	return {
		get chart() {
			return chart.handle?.chart ?? null;
		},
		set(patch, replace) {
			if (chart.handle) {
				chart.handle.set(patch, replace);
			} else {
				chart.updates.push([patch, replace]);
			}
		},
		dispose() {
			waiting.delete(chart);
			chart.handle?.dispose();
		},
	};
}

/** window.Charts until ECharts is there: the kit's own replaces it. */
export const lateCharts: ChartsApi = { make, color: (token) => `var(--${token})` };
