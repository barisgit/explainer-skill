/* Transport: the controls that move through time (div.player[role=group]): Back, Play or Pause, Next, a speed switch, Reset,
   a scrubber and a count, each shown only when given. Stepper renders it for kit steps.js to wire; Sim drives it itself.
   <Transport play={{ playing, onToggle: () => setPlaying((p) => !p) }} reset={{ onClick: restart }}
     speeds={{ id: "line-speed", values: [0.25, 1, 2], value: speed, onChange: setSpeed }} />
     back, next    { onClick?, disabled? }: buttons with data-go="-1" and data-go="1" (check --do click:'[data-go="1"]')
     play          { playing, onToggle? }: a button with data-play, aria-pressed while playing; the primary action when shown
     speeds        { id, values, value, onChange? }: a segmented switch of rates (¼×, 1×, 2×), its radios id-0, id-1, ...
     reset         { onClick? }: starts again
     scrubber      { min, max, value, onInput? }: a range, data-keep="off" (time is not kept across reloads)
     count         the text of the output at the end, such as "3 / 7"
     label         the group's accessible name
   Texts are the kit labels back, play, pause, next, reset, speed and step. Without handlers the markup is plain, for a kit script
   that wires it by its attributes. */
import { Choice } from "./choice.tsx";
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
	speeds?: { id: string; values: number[]; value: number; onChange?: (value: number) => void };
	reset?: TransportButton;
	scrubber?: { min: number; max: number; value: number; onInput?: (value: number) => void };
	count?: string;
	hidden?: boolean;
}

const FRACTIONS: Record<number, string> = { 0.25: "¼", 0.5: "½" };
/** A rate as the switch writes it: ¼×, 1×, 2×. */
export const speedText = (rate: number): string => `${FRACTIONS[rate] ?? rate}×`;

export function Transport({
	label,
	back,
	next,
	play,
	speeds,
	reset,
	scrubber,
	count,
	hidden,
}: TransportProps) {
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
					aria-pressed={play.onToggle ? play.playing : undefined}
					onClick={play.onToggle}
				>
					{leafText(play.playing ? "pause" : "play")}
				</button>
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
			{speeds && (
				<Choice
					bare
					id={speeds.id}
					label={leafText("speed")}
					texts={speeds.values.map(speedText)}
					value={Math.max(0, speeds.values.indexOf(speeds.value))}
					{...(speeds.onChange && {
						onChange: (i: number) => speeds.onChange?.(speeds.values[i] ?? speeds.value),
					})}
				/>
			)}
			{reset && (
				<button type="button" class="btn" data-reset="" onClick={reset.onClick}>
					{leafText("reset")}
				</button>
			)}
			{scrubber && (
				<input
					type="range"
					min={scrubber.min}
					max={scrubber.max}
					value={scrubber.value}
					data-keep="off"
					aria-label={leafText("step")}
					onInput={scrubber.onInput && ((e) => scrubber.onInput?.(Number(e.currentTarget.value)))}
				/>
			)}
			{count !== undefined && <output>{count}</output>}
		</div>
	);
}
