/* The two figures' pen: text with a halo in the page's tone, and polylines, in the page's tokens. */
import type { SimView } from "kit";

export function text(
	v: SimView,
	words: string,
	x: number,
	y: number,
	style: { color?: string; align?: CanvasTextAlign; size?: number } = {},
) {
	const { ctx, theme } = v;
	ctx.save();
	ctx.font = `${style.size ?? 13}px ${theme.font}`;
	ctx.textAlign = style.align ?? "left";
	ctx.textBaseline = "middle";
	ctx.lineJoin = "round";
	ctx.lineWidth = 4;
	ctx.strokeStyle = theme.color("--bg");
	ctx.strokeText(words, x, y);
	ctx.fillStyle = theme.color(style.color ?? "--ink");
	ctx.fillText(words, x, y);
	ctx.restore();
}

export function line(
	v: SimView,
	pts: [number, number][],
	color: string,
	width = 1,
	dash: number[] = [],
) {
	const { ctx, theme } = v;
	ctx.save();
	ctx.strokeStyle = theme.color(color);
	ctx.lineWidth = width;
	ctx.lineJoin = "round";
	ctx.setLineDash(dash);
	ctx.beginPath();
	for (const [i, [x, y]] of pts.entries()) {
		if (i) {
			ctx.lineTo(x, y);
		} else {
			ctx.moveTo(x, y);
		}
	}
	ctx.stroke();
	ctx.restore();
}
