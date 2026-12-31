/*
 * FigScope: where a host app renders kit components in its own DOM. It carries the kit's look (live.css reaches only inside it)
 * and makes the steppers, questions, linked parts and terms in it work.
 */
import { isCssTokenName } from "@fig/embed";
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { anonymousPlace, PlaceContext } from "../components/parts/place.ts";
import { wireLinks } from "./links.ts";
import { type FigLiveAnswer, wireQuestions } from "./questions.ts";
import { wireRecalls } from "./recalls.ts";
import { ensureFigRuntime, repaintCanvases, wireSteppers } from "./runtime.ts";

export interface FigScopeProps {
	children?: ComponentChildren;
	/** The colours to draw in; "auto", the default, follows the reader's system. A host with a theme switch passes its own. */
	scheme?: "light" | "dark" | "auto";
	/** The kit's tokens to change here, by name: { "--accent": "#c04" }. A name that is no custom property is left out. */
	tokens?: Record<string, string>;
	class?: string;
	/** Called for each Question the reader answers. */
	onAnswer?: (answer: FigLiveAnswer) => void;
}

export function FigScope({
	children,
	scheme = "auto",
	tokens = {},
	class: extra,
	onAnswer,
}: FigScopeProps) {
	const root = useRef<HTMLDivElement>(null);
	// The Controls declared here, which an Explore with `use` in another FigScope does not follow.
	const [place] = useState(anonymousPlace);
	const latest = useRef(onAnswer);
	latest.current = onAnswer;
	const style = Object.fromEntries(
		Object.entries(tokens).filter(
			([name, value]) => isCssTokenName(name) && typeof value === "string",
		),
	);

	useLayoutEffect(() => {
		const el = root.current;
		if (!el) {
			return undefined;
		}
		ensureFigRuntime();
		const undo = [
			wireSteppers(el),
			wireLinks(el),
			wireRecalls(el),
			wireQuestions(el, (answer) => latest.current?.(answer)),
		];
		return () => {
			for (const stop of undo) {
				stop();
			}
		};
	}, []);

	// The first drawing already has these colours.
	const look = JSON.stringify([scheme, style, extra]);
	const drawn = useRef(look);
	useEffect(() => {
		if (drawn.current !== look) {
			drawn.current = look;
			repaintCanvases();
		}
	}, [look]);

	return (
		<div
			ref={root}
			class={extra ? `fig-scope ${extra}` : "fig-scope"}
			data-scheme={scheme === "auto" ? undefined : scheme}
			style={style}
		>
			<PlaceContext.Provider value={place}>{children}</PlaceContext.Provider>
		</div>
	);
}
