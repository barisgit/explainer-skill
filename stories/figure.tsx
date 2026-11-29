/* A stand-in drawing for the stories: a wave and an axis in the tokens, under what a Sim lays over its stage. */
import type { ComponentChildren } from "preact";

export function Figure({
	children,
	class: extra,
}: {
	children?: ComponentChildren;
	class?: string;
}) {
	return (
		<div class={`story-figure${extra ? ` ${extra}` : ""}`} data-stage="">
			<svg viewBox="0 0 320 144" preserveAspectRatio="none" aria-hidden="true">
				<path d="M0 120H320" stroke="var(--rule-strong)" fill="none" />
				<path
					d="M0 72C40 12 80 12 120 72S200 132 240 72S300 30 320 52"
					stroke="var(--c2)"
					stroke-width="2"
					fill="none"
					vector-effect="non-scaling-stroke"
				/>
			</svg>
			{children}
		</div>
	);
}
