/* The texts the leaves add, by kitLabels key: the page's frontmatter labels, else English. */

/** The English texts, by kitLabels key; `kit labels` lists them with the kit scripts' own. */
export const LABELS = {
	right: "Right",
	wrong: "Wrong",
	enterNumber: "Enter a number.",
	targetMet: "Target met",
	atRisk: "At risk",
	neither: "Neither",
	back: "Back",
	play: "Play",
	pause: "Pause",
	next: "Next",
	reset: "Reset",
	speed: "Speed",
	step: "Step",
	rotate: "Rotate view",
	time: "Time",
	frame: "Step forward",
	presets: "Presets",
	trace: "Over time",
};

/** The page's text for `key`, else the English one; kitLabels is set both while pack renders and in the browser. */
export const leafText = (key: keyof typeof LABELS): string =>
	(typeof kitLabels === "undefined" ? undefined : kitLabels?.[key]) || LABELS[key];
