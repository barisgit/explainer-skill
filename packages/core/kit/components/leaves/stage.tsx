/* Stage: a canvas drawn in the page's colour tokens at the screen's pixel density, with a still frame for print and reduced motion.
   It redraws when resized and when the colour scheme changes (div[data-stage] > canvas[role=img]).
   <Stage label="Two charges" height="20rem" draw={({ ctx, w, h, theme }) => { ctx.fillStyle = theme.color("--accent"); ... }} />
     draw       (view) => void, with view { ctx, w, h, theme, still } and kit Sim's pen (line, dot, label, arrow): ctx draws
                in CSS pixels on a w by h canvas, cleared before each call; theme.color("--ink") is a token as the page computes it
                (light-dark(), color-mix() and the page's overrides resolved; kit theme lists them, an unknown one warns) for
                canvas styles, theme.rgb("--accent") its [r, g, b] for pixel maths, theme.font the page's font family and
                theme.dark whether the tone under it is dark; still asks for the still frame (no motion trails)
     still      is true while printing, and under prefers-reduced-motion until motion is set
     motion     the reader set it moving (Play, a drag), so reduced motion no longer holds the still frame; print still does
     label      the accessible name; aspect its width / height, or [desktop, phone] (below 40rem), so the box fits the drawing
                with no empty band (never taller than 60% of the screen: the box narrows); height a CSS height
                instead (default clamp(16rem, 30vw, 22rem))
     onPointer  ({ kind: "down" | "move" | "up" | "cancel", x, y, w, h }) => redraw?: the pointer in CSS pixels, captured from
                down to up, or to cancel when the browser takes the press over (no click); given, a touch on the canvas drags
                instead of scrolling the page
     stageRef   { paint() }: draws again now, e.g. once per animation frame
     children   laid over the canvas (absolutely positioned): focusable handles for what the pointer moves
   Its props are functions, so it renders inside a "use client" component (kit Sim is one); without scripts the box stays empty. */
import type { ComponentChildren, Ref } from "preact";
import { useEffect, useImperativeHandle, useRef } from "preact/hooks";
import { type Pen, pen } from "../parts/pen.ts";

export type Rgb = [number, number, number];

/** The page's colours, as computed now: color("--ink") for canvas styles, rgb("--accent") for pixel maths. */
export interface StageTheme {
	color: (token: string) => string;
	rgb: (token: string) => Rgb;
	font: string;
	dark: boolean;
}

/** What draw gets: the canvas and its size, the theme, whether to draw the still frame, and the pen (line, dot, label, arrow). */
export interface StageView extends Pen {
	ctx: CanvasRenderingContext2D;
	w: number;
	h: number;
	theme: StageTheme;
	still: boolean;
}

export interface StagePointer {
	kind: "down" | "move" | "up" | "cancel";
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface StageHandle {
	paint: () => void;
}

export interface StageProps {
	label: string;
	draw: (view: StageView) => void;
	height?: string;
	aspect?: number | [number, number];
	motion?: boolean;
	onPointer?: (pointer: StagePointer) => boolean | undefined;
	stageRef?: Ref<StageHandle>;
	children?: ComponentChildren;
}

/** Whether the reader asked for reduced motion; false where there is no matchMedia (pack). */
export const reducedMotion = (): boolean =>
	typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Tokens already warned about, once per page. */
const unknown = new Set<string>();

/** Whether `token` names nothing the page defines (a custom property it lacks, or no CSS colour): warned about once, by name. */
function missing(probe: HTMLElement, token: string): boolean {
	const bad = token.startsWith("--")
		? getComputedStyle(probe).getPropertyValue(token).trim() === ""
		: probe.style.color === "";
	if (bad && !unknown.has(token)) {
		unknown.add(token);
		console.warn(`Stage: theme.color("${token}") names no colour; kit theme lists the tokens`);
	}
	return bad;
}

/**
 * Resolves tokens through `probe`, an element inside the stage, so a token a container overrides resolves as it does there; each
 * token is read once, until the scheme changes and a new theme is made.
 */
function makeTheme(probe: HTMLElement): StageTheme {
	const colors = new Map<string, string>();
	const rgbs = new Map<string, Rgb>();
	const pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
	const color = (token: string) => {
		let found = colors.get(token);
		if (found === undefined) {
			probe.style.color = "";
			probe.style.color = token.startsWith("--") ? `var(${token})` : token;
			found = missing(probe, token) ? "rgb(128, 128, 128)" : getComputedStyle(probe).color;
			colors.set(token, found);
		}
		return found;
	};
	// The canvas reads back any CSS colour syntax (oklch, color(srgb ...)) as sRGB bytes, which no string parsing would cover.
	const rgb = (token: string): Rgb => {
		const hit = rgbs.get(token);
		if (hit) {
			return hit;
		}
		let out: Rgb = [128, 128, 128];
		if (pixel) {
			pixel.clearRect(0, 0, 1, 1);
			pixel.fillStyle = color(token);
			pixel.fillRect(0, 0, 1, 1);
			const [r = 0, g = 0, b = 0] = pixel.getImageData(0, 0, 1, 1).data;
			out = [r, g, b];
		}
		rgbs.set(token, out);
		return out;
	};
	const [r, g, b] = rgb("--bg");
	return { color, rgb, font: getComputedStyle(probe).fontFamily, dark: r + g + b < 384 };
}

/** Calls `paint` whenever the page's colour scheme may have changed: the reader's picker, a page script, the system setting. */
function onScheme(el: HTMLElement, paint: () => void): () => void {
	const attributes = new MutationObserver(paint);
	attributes.observe(el.closest("[data-fig-inline]") ?? document.documentElement, {
		attributes: true,
		attributeFilter: ["data-scheme", "class", "style"],
	});
	const system = matchMedia("(prefers-color-scheme: dark)");
	system.addEventListener("change", paint);
	return () => {
		attributes.disconnect();
		system.removeEventListener("change", paint);
	};
}

/** Calls `change` when printing starts or ends, or the reduced-motion setting changes. */
function onStillness(change: (printing?: boolean) => void): () => void {
	const before = () => change(true);
	const after = () => change(false);
	const reduce = matchMedia("(prefers-reduced-motion: reduce)");
	const motion = () => change();
	addEventListener("beforeprint", before);
	addEventListener("afterprint", after);
	reduce.addEventListener("change", motion);
	return () => {
		removeEventListener("beforeprint", before);
		removeEventListener("afterprint", after);
		reduce.removeEventListener("change", motion);
	};
}

/** Hands the canvas's pointer events to `pointer` in CSS pixels, capturing the pointer from down to up. */
function onPointers(
	canvas: HTMLCanvasElement,
	pointer: (event: PointerEvent, kind: StagePointer["kind"]) => void,
): () => void {
	const kinds: [string, StagePointer["kind"]][] = [
		["pointerdown", "down"],
		["pointermove", "move"],
		["pointerup", "up"],
		["pointercancel", "cancel"],
	];
	const handlers = kinds.map(([type, kind]) => {
		const handler = (event: PointerEvent) => {
			if (kind === "down") {
				canvas.setPointerCapture(event.pointerId);
			}
			pointer(event, kind);
		};
		canvas.addEventListener(type, handler as EventListener);
		return [type, handler] as const;
	});
	return () => {
		for (const [type, handler] of handlers) {
			canvas.removeEventListener(type, handler as EventListener);
		}
	};
}

/** The box's ratio (one, or the desktop's and the phone's) that 03-stage.css applies, narrowing the box to fit the screen: a
    Stage's, and a Sim's figure round it. */
export function ratioStyle(aspect: StageProps["aspect"]): string | undefined {
	if (aspect === undefined) {
		return undefined;
	}
	const [wide, narrow] = typeof aspect === "number" ? [aspect, aspect] : aspect;
	return `--aspect:${wide};--aspect-narrow:${narrow}`;
}

export function Stage({
	label,
	draw,
	height = "clamp(16rem, 30vw, 22rem)",
	aspect,
	motion = false,
	onPointer,
	stageRef,
	children,
}: StageProps) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const probe = useRef<HTMLSpanElement>(null);
	// The latest props, read at each paint, so a new draw or motion takes effect without a new canvas.
	const latest = useRef({ draw, motion, onPointer });
	latest.current = { draw, motion, onPointer };
	const paintRef = useRef(() => {});
	useImperativeHandle(stageRef ?? null, () => ({ paint: () => paintRef.current() }), []);

	useEffect(() => {
		const el = canvas.current;
		const ctx = el?.getContext("2d");
		const probeEl = probe.current;
		if (!(el && ctx && probeEl)) {
			return;
		}
		let theme = makeTheme(probeEl);
		let drawing = pen(ctx, theme.color, theme.font);
		let printing = false;
		let w = 0;
		let h = 0;
		// The density the bitmap was sized for; a paint at another (a zoom, a window moved to another screen) sizes it again first.
		let dpr = 0;
		const paint = () => {
			if ((window.devicePixelRatio || 1) !== dpr) {
				resize();
				return;
			}
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.clearRect(0, 0, w, h);
			const still = printing || (reducedMotion() && !latest.current.motion);
			latest.current.draw({ ctx, w, h, theme, still, ...drawing });
		};
		paintRef.current = paint;
		const resize = () => {
			dpr = window.devicePixelRatio || 1;
			w = el.clientWidth;
			h = el.clientHeight;
			el.width = Math.round(w * dpr);
			el.height = Math.round(h * dpr);
			paint();
		};
		const sized = new ResizeObserver(resize);
		sized.observe(el);
		const stopScheme = onScheme(el, () => {
			theme = makeTheme(probeEl);
			drawing = pen(ctx, theme.color, theme.font);
			paint();
		});
		const stopStill = onStillness((print) => {
			printing = print ?? printing;
			paint();
		});
		const stopPointer = onPointers(el, (event, kind) => {
			const r = el.getBoundingClientRect();
			const at = { kind, x: event.clientX - r.left, y: event.clientY - r.top, w, h };
			if (latest.current.onPointer?.(at)) {
				paint();
			}
		});
		resize();
		return () => {
			paintRef.current = () => {};
			sized.disconnect();
			stopScheme();
			stopStill();
			stopPointer();
		};
	}, []);
	// A new motion can end or start the still frame.
	useEffect(() => paintRef.current(), [motion]);

	return (
		<div
			class="stage"
			data-stage=""
			data-pointer={onPointer ? "" : undefined}
			style={ratioStyle(aspect)}
		>
			<canvas
				ref={canvas}
				role="img"
				aria-label={label}
				style={aspect === undefined ? `block-size:${height}` : undefined}
			/>
			<span ref={probe} hidden />
			{children}
		</div>
	);
}
