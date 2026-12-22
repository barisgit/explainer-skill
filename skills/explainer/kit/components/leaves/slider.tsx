/* Slider: a labelled range with its value written beside it (label.field: span, input[type=range], output).
   <Slider id="m" label="Modulation index" min={0} max={1.5} step={0.05} value={m} text={m.toFixed(2)} onInput={setM} />
     id       the input's id (kit keep restores it; check --do set:#m=0.8 moves it)
     text     what the output shows for the current value
     disabled true dims it and keeps its value: it does not apply now
     onInput  (value) => void with the input's number; a function, so only inside a "use client" component
   The filled bar and the puck's ring take --knob-tint, the accent unless a figure or page sets it (--knob-tint: var(--info)). */

export interface SliderProps {
	id: string;
	label: string;
	min: number | string;
	max: number | string;
	step: number | string;
	value: number | string;
	text: string;
	disabled?: boolean;
	onInput?: (value: number) => void;
}

export function Slider({
	id,
	label,
	min,
	max,
	step,
	value,
	text,
	disabled = false,
	onInput,
}: SliderProps) {
	return (
		<label class="field">
			<span>{label}</span>
			<input
				type="range"
				id={id}
				min={min}
				max={max}
				step={step}
				value={value}
				disabled={disabled}
				onInput={onInput && ((e) => onInput(Number(e.currentTarget.value)))}
			/>
			<output for={id}>{text}</output>
		</label>
	);
}
