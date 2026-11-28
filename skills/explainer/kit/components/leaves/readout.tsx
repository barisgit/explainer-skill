/* Readout: a figure's key number, a live line set a step above the text (div[data-readout], announced politely).
   <Readout>{`Γ = ${gamma.toFixed(2)}`}</Readout>
     children  text or JSX; html  HTML already rendered (pack's precomputed frames)
     elRef     the element, for a readout written many times a second without re-rendering */
import type { ComponentChildren, Ref } from "preact";

export interface ReadoutProps {
	children?: ComponentChildren;
	html?: string;
	elRef?: Ref<HTMLDivElement>;
}

export function Readout({ children, html, elRef }: ReadoutProps) {
	return (
		<div
			{...(elRef && { ref: elRef })}
			data-readout=""
			aria-live="polite"
			{...(html === undefined ? { children } : { dangerouslySetInnerHTML: { __html: html } })}
		/>
	);
}
