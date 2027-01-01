import { h } from "preact";

export interface IconProps {
	size?: number;
	label?: string;
}

/** The generated Lucide exports supply just the geometry. A neighbouring word already names the action. */
export function icon({ size = 16, label }: IconProps, drawing: [string, Record<string, string>][]) {
	return h(
		"svg",
		{
			"data-icon": "",
			width: size,
			height: size,
			viewBox: "0 0 24 24",
			fill: "none",
			stroke: "currentColor",
			"stroke-width": 2,
			"stroke-linecap": "round",
			"stroke-linejoin": "round",
			focusable: "false",
			...(label ? { role: "img", "aria-label": label } : { "aria-hidden": "true" }),
		},
		drawing.map(([tag, props]) => h(tag, props)),
	);
}
