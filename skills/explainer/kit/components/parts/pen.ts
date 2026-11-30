/* The 2D drawing a Stage's view carries, named as kit scene's: line, dot, label and arrow in canvas CSS pixels, styled in tokens.
   Each call draws at once and leaves the context as it was. */
import { arrow, haloText, inked } from "./ink.ts";

/** How a 2D part is drawn: colours are tokens ("--info") or CSS colours. */
export interface PenStyle {
	/** The stroke, and a dot's or arrowhead's fill (default --ink). */
	color?: string;
	/** A line's area (the points closed into a polygon), or a dot's fill: "none" makes a dot a ring in its color. */
	fill?: string;
	width?: number;
	dash?: number[];
	alpha?: number;
	/** A dot's radius (4). */
	r?: number;
	/** A label's text size (13) and weight (400). */
	size?: number;
	weight?: number;
	align?: CanvasTextAlign;
	baseline?: CanvasTextBaseline;
	/** A label's outline in the page's tone, so it reads over lines (default true). */
	halo?: boolean;
}

export interface Pen {
	line(points: [number, number][], style?: PenStyle): void;
	dot(x: number, y: number, style?: PenStyle): void;
	/** Returns the text's width, for a run of labels in several tones. */
	label(text: string, x: number, y: number, style?: PenStyle): number;
	arrow(x0: number, y0: number, x1: number, y1: number, style?: PenStyle): void;
}

/** The pen for `ctx`, reading colours through `color` (the Stage theme's). */
export function pen(
	ctx: CanvasRenderingContext2D,
	color: (token: string) => string,
	font: string,
): Pen {
	const styled = (style: PenStyle, draw: () => void) =>
		inked(ctx, style, color(style.color ?? "--ink"), draw);
	const trace = (points: [number, number][]) => {
		ctx.beginPath();
		for (const [x, y] of points) {
			ctx.lineTo(x, y);
		}
	};
	return {
		line(points, style = {}) {
			styled(style, () => {
				trace(points);
				if (style.fill) {
					ctx.fillStyle = color(style.fill);
					ctx.fill();
				}
				if (style.color || !style.fill) {
					ctx.stroke();
				}
			});
		},
		dot(x, y, style = {}) {
			styled(style, () => {
				ctx.beginPath();
				ctx.arc(x, y, style.r ?? 4, 0, 2 * Math.PI);
				if (style.fill !== "none") {
					ctx.fillStyle = color(style.fill ?? style.color ?? "--ink");
					ctx.fill();
				}
				if (style.fill === "none" || (style.fill && style.color)) {
					ctx.stroke();
				}
			});
		},
		label(text, x, y, style = {}) {
			let width = 0;
			styled(style, () => {
				ctx.font = `${style.weight ?? 400} ${style.size ?? 13}px ${font}`;
				ctx.textAlign = style.align ?? "center";
				ctx.textBaseline = style.baseline ?? "middle";
				haloText(ctx, text, x, y, style.halo === false ? undefined : color("--bg"));
				width = ctx.measureText(text).width;
			});
			return width;
		},
		arrow(x0, y0, x1, y1, style = {}) {
			styled(style, () => arrow(ctx, trace, [x0, y0, x1, y1], style.width));
		},
	};
}
