"use client";
/* Stage in each of its states: a travelling wave drawn in the page's tokens, still or moving, with a pointer handle or not. */
import { Stage, type StageHandle, type StageView } from "kit";
import { useEffect, useRef } from "preact/hooks";

/** Which state the demo shows; "still" forces the still frame that print and reduced motion draw. */
export type Mode = "moving" | "still" | "pointer" | "tokens" | "short";

/** The swatches "tokens" draws, each as theme.color resolves it inside this box: the colours, then their soft tints. */
const TOKENS = [
	...["--ink", "--muted", "--rule", "--accent", "--info", "--ok", "--warn", "--bad"],
	...["--accent-soft", "--info-soft", "--ok-soft", "--warn-soft", "--bad-soft"],
];

/**
 * A wave along the box at phase `t`, its crest marked; the still frame (t = 0) puts the crest a third of the way in. It stands on
 * a baseline near the bottom and reaches near the top, so the box's aspect leaves no empty band.
 */
function wave({ ctx, w, h, theme }: StageView, t: number, crest: number) {
	const base = h - 26;
	ctx.strokeStyle = theme.color("--rule");
	ctx.beginPath();
	ctx.moveTo(0, base);
	ctx.lineTo(w, base);
	ctx.stroke();
	ctx.strokeStyle = theme.color("--accent");
	ctx.lineWidth = 2;
	ctx.beginPath();
	for (let x = 0; x <= w; x += 2) {
		const u = (x - crest * w - t * 80) / (0.12 * w);
		ctx.lineTo(x, base - (base - 14) * Math.exp(-u * u));
	}
	ctx.stroke();
	ctx.fillStyle = theme.color("--muted");
	ctx.font = `13px ${theme.font}`;
	ctx.fillText(theme.dark ? "dark tone" : "light tone", 8, h - 7);
}

/**
 * Each token as a labelled swatch, the colour the canvas reads back written under it: in columns as wide as the widest label,
 * as many rows as the box needs, so no two labels meet.
 */
function tokens({ ctx, w, h, theme }: StageView) {
	ctx.font = `11px ${theme.font}`;
	const labels = TOKENS.map((token) => [token.slice(2), theme.rgb(token).join(",")] as const);
	const widest = Math.max(...labels.flat().map((text) => ctx.measureText(text).width));
	const cell = widest + 12;
	const columns = Math.max(1, Math.floor((w - 8) / cell));
	const row = (h - 8) / Math.ceil(TOKENS.length / columns);
	const size = Math.max(8, Math.min(40, row - 36));
	TOKENS.forEach((token, i) => {
		const x = 8 + (i % columns) * cell;
		const y = 8 + Math.floor(i / columns) * row;
		const [name = "", rgb = ""] = labels[i] ?? [];
		ctx.fillStyle = theme.color(token);
		ctx.fillRect(x, y, size, size);
		// The tints sit close to the tone under them: an edge shows where each swatch is.
		ctx.strokeStyle = theme.color("--rule");
		ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
		ctx.fillStyle = theme.color("--muted");
		ctx.fillText(name, x, y + size + 13);
		ctx.fillText(rgb, x, y + size + 26);
	});
}

export function StageDemo({ mode }: { mode: Mode }) {
	const stage = useRef<StageHandle>(null);
	const crest = useRef(1 / 3);
	const start = useRef(0);
	useEffect(() => {
		if (mode !== "moving") {
			return;
		}
		let raf = 0;
		const frame = (now: number) => {
			start.current ||= now;
			stage.current?.paint();
			raf = requestAnimationFrame(frame);
		};
		raf = requestAnimationFrame(frame);
		return () => cancelAnimationFrame(raf);
	}, [mode]);
	const draw = (view: StageView) => {
		if (mode === "tokens") {
			tokens(view);
			return;
		}
		// Only the moving mode runs a clock; the others hold phase 0, so a pointer's crest stays where it was put.
		const t =
			mode === "moving" && !view.still ? ((performance.now() - start.current) / 1000) % 4 : 0;
		wave(view, t, crest.current);
	};
	return (
		<Stage
			label={`A wave on the stage, ${mode}`}
			draw={draw}
			motion={mode === "moving"}
			stageRef={stage}
			{...(mode !== "tokens" && { aspect: mode === "short" ? [8, 4] : [3.2, 1.6] })}
			{...(mode === "tokens" && { height: "16rem" })}
			{...(mode === "pointer" && {
				onPointer: ({ x, w }) => {
					crest.current = Math.min(1, Math.max(0, x / w));
					return true;
				},
			})}
		/>
	);
}
