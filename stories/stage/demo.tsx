"use client";
/* Stage in each of its states: a travelling wave drawn in the page's tokens, still or moving, with a pointer handle or not. */
import { Stage, type StageHandle, type StageView } from "kit";
import { useEffect, useRef } from "preact/hooks";

/** Which state the demo shows; "still" forces the still frame that print and reduced motion draw. */
export type Mode = "moving" | "still" | "pointer" | "tokens" | "short";

/** The swatches "tokens" draws, each as theme.color resolves it inside this box. */
const TOKENS = ["--ink", "--muted", "--accent", "--info", "--ok", "--warn", "--bad", "--rule"];

/** A wave along the box at phase `t`, its crest marked; the still frame (t = 0) puts the crest a third of the way in. */
function wave({ ctx, w, h, theme }: StageView, t: number, crest: number) {
	ctx.strokeStyle = theme.color("--rule");
	ctx.beginPath();
	ctx.moveTo(0, h / 2);
	ctx.lineTo(w, h / 2);
	ctx.stroke();
	ctx.strokeStyle = theme.color("--accent");
	ctx.lineWidth = 2;
	ctx.beginPath();
	for (let x = 0; x <= w; x += 2) {
		const u = (x - crest * w - t * 80) / (0.12 * w);
		ctx.lineTo(x, h / 2 - 0.35 * h * Math.exp(-u * u));
	}
	ctx.stroke();
	ctx.fillStyle = theme.color("--muted");
	ctx.font = `13px ${theme.font}`;
	ctx.fillText(theme.dark ? "dark tone" : "light tone", 8, h - 10);
}

/** Each token as a labelled swatch, the colour the canvas reads back written under it. */
function tokens({ ctx, w, theme }: StageView) {
	const size = Math.min(56, (w - 16) / TOKENS.length - 8);
	TOKENS.forEach((token, i) => {
		const x = 8 + i * (size + 8);
		ctx.fillStyle = theme.color(token);
		ctx.fillRect(x, 16, size, size);
		ctx.fillStyle = theme.color("--muted");
		ctx.font = `11px ${theme.font}`;
		ctx.fillText(token.slice(2), x, size + 32);
		ctx.fillText(theme.rgb(token).join(","), x, size + 46);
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
		const still = mode === "still" || view.still;
		const t = still ? 0 : ((performance.now() - start.current) / 1000) % 4;
		wave(view, t, crest.current);
	};
	return (
		<Stage
			label={`A wave on the stage, ${mode}`}
			draw={draw}
			motion={mode === "moving"}
			stageRef={stage}
			{...(mode === "short" && { height: "6rem" })}
			{...(mode === "tokens" && { height: "7rem" })}
			{...(mode === "pointer" && {
				onPointer: ({ x, w }) => {
					crest.current = Math.min(1, Math.max(0, x / w));
					return true;
				},
			})}
		/>
	);
}
