/* Transport: the controls that move through time (div.player): Back, Play or Pause, Next, speeds, Reset, a scrubber, a count.
   Each shows only when given. Stepper renders it for kit steps.js to wire; Sim drives it itself.
   <Transport play={{ playing, onToggle: () => setPlaying((p) => !p) }} reset={{ onClick: restart }}
     speeds={<Choice bare id="line-speed" label="Speed" texts={RATES.map(speedText)} value={RATES.indexOf(speed)} onChange={(i) => setSpeed(RATES[i])} />} />
     back, next    { onClick?, disabled? }: buttons with data-go="-1" and data-go="1" (check --do click:'[data-go="1"]')
     play          { playing, onToggle? }: a button with data-play, aria-pressed while playing; the primary action when shown
     frame         { onClick?, disabled? }: an icon button with data-frame after Play: one frame on (kit Sim's lab)
     speeds        a rate switch you render, placed after Next: a bare Choice, its texts from speedText (¼×, 1×, 2×)
     reset         { onClick?, disabled? }: an icon to start again
     scrubber      { min, max?, value?, step?, label?, onInput?, elRef? }: a range, data-keep="off" (time is not kept across
                   reloads); defaults to whole steps named Step. Sim uses step: "any" and the translated Time label
     count         the text of the output at the end, such as "3 / 7"
     label         the group's accessible name
     hidden        rendered hidden, for a kit script to show once it wires the controls (Stepper's, until steps.js does)
     compact       icon buttons only (Play or Pause, Reset), named by aria-label, for a figure's corner: div.player.compact
   Texts are the kit labels back, play, pause, next, reset, step and frame (speed names a speeds switch). Without handlers the markup is plain, for a kit script
   that wires it by its attributes. */
import type { ComponentChildren, Ref } from "preact";
import { leafText } from "./labels.ts";

export interface TransportButton {
	onClick?: () => void;
	disabled?: boolean;
}

export interface TransportProps {
	label?: string;
	back?: TransportButton;
	next?: TransportButton;
	play?: { playing: boolean; onToggle?: () => void };
	/** One frame on: an icon button after Play. */
	frame?: TransportButton;
	/** A rendered rate switch (a bare Choice); a slot, so Transport itself writes no control with an id (kit keep). */
	speeds?: ComponentChildren;
	reset?: TransportButton;
	scrubber?:
		| {
				min: number;
				max?: number;
				value?: number;
				step?: number | "any";
				label?: string;
				elRef?: Ref<HTMLInputElement>;
				onInput?: (value: number) => void;
		  }
		| undefined;
	count?: string;
	hidden?: boolean;
	/** Icon buttons only, for a figure's corner: Play or Pause and Reset; the other controls are left out. */
	compact?: boolean;
}

const FRACTIONS: Record<number, string> = { 0.25: "¼", 0.5: "½" };
/** A rate as a speeds switch writes it: ¼×, 1×, 2×. */
export const speedText = (rate: number): string => `${FRACTIONS[rate] ?? rate}×`;

export function Transport(props: TransportProps) {
	if (props.compact) {
		return compactPlayer(props);
	}
	const { label, back, next, play, frame, speeds, reset, scrubber, count, hidden } = props;
	return (
		// biome-ignore lint/a11y/useSemanticElements: kit steps.js's player is a div[role=group], which pages and check select; a fieldset would change that contract
		<div class="player" role="group" aria-label={label} hidden={hidden}>
			{back && (
				<button
					type="button"
					class="btn"
					data-go="-1"
					disabled={back.disabled}
					onClick={back.onClick}
				>
					{leafText("back")}
				</button>
			)}
			{play && (
				<button
					type="button"
					class="btn primary"
					data-play=""
					title={leafText(play.playing ? "pause" : "play")}
					aria-pressed={play.playing}
					onClick={play.onToggle}
				>
					{leafText(play.playing ? "pause" : "play")}
				</button>
			)}
			{frame && (
				<button
					type="button"
					class="btn"
					data-frame=""
					title={leafText("frame")}
					aria-label={leafText("frame")}
					disabled={frame.disabled}
					onClick={frame.onClick}
				/>
			)}
			{next && (
				<button
					type="button"
					class={play ? "btn" : "btn primary"}
					data-go="1"
					disabled={next.disabled}
					onClick={next.onClick}
				>
					{leafText("next")}
				</button>
			)}
			{speeds}
			{reset && (
				<button
					type="button"
					class="btn"
					data-reset=""
					title={leafText("reset")}
					disabled={reset.disabled}
					onClick={reset.onClick}
				>
					{leafText("reset")}
				</button>
			)}
			{scrubber && (
				<input
					ref={scrubber.elRef ?? null}
					type="range"
					min={scrubber.min}
					max={scrubber.max}
					step={scrubber.step}
					value={scrubber.value}
					data-keep="off"
					aria-label={scrubber.label ?? leafText("step")}
					onInput={scrubber.onInput && ((e) => scrubber.onInput?.(Number(e.currentTarget.value)))}
				/>
			)}
			{count !== undefined && <output>{count}</output>}
		</div>
	);
}

/** The figure-corner variant: icon buttons whose names are the leaf texts, so the corner holds no words. */
function compactPlayer({ label, play, reset, hidden }: TransportProps) {
	return (
		// biome-ignore lint/a11y/useSemanticElements: the same div[role=group] contract as the full player
		<div class="player compact" role="group" aria-label={label} hidden={hidden}>
			{play && (
				<button
					type="button"
					class="btn"
					data-play=""
					title={leafText(play.playing ? "pause" : "play")}
					aria-pressed={play.playing}
					aria-label={leafText(play.playing ? "pause" : "play")}
					onClick={play.onToggle}
				/>
			)}
			{reset && (
				<button
					type="button"
					class="btn"
					data-reset=""
					title={leafText("reset")}
					aria-label={leafText("reset")}
					disabled={reset.disabled}
					onClick={reset.onClick}
				/>
			)}
		</div>
	);
}
