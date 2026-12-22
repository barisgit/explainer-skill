/* Choice: one of a few texts as a segmented switch (div.seg[role=radiogroup] of radios), with its label unless bare.
   <Choice id="mode" label="Carrier" texts={["With", "Without"]} value={i} onChange={setI} />
     id        the radios' name; each radio's id is id-0, id-1, ... (check --do click:#mode-1 picks the second)
     values    the radios' value attributes, one per text
     value     the index chosen
     bare      the switch alone, named by aria-label, without the field and its visible label
     disabled  true dims it and keeps its value: it does not apply now
     onChange  (index) => void; a function, so only inside a "use client" component */

export interface ChoiceProps {
	id: string;
	label: string;
	texts: string[];
	values?: (string | number)[];
	value: number;
	bare?: boolean;
	disabled?: boolean;
	onChange?: (index: number) => void;
}

export function Choice({
	id,
	label,
	texts,
	values,
	value,
	bare = false,
	disabled = false,
	onChange,
}: ChoiceProps) {
	const seg = (
		<div class="seg" role="radiogroup" aria-label={label}>
			{texts.map((text, i) => (
				<label>
					<input
						type="radio"
						name={id}
						id={`${id}-${i}`}
						value={values?.[i]}
						checked={i === value}
						disabled={disabled}
						onChange={onChange && (() => onChange(i))}
					/>
					<span>{text}</span>
				</label>
			))}
		</div>
	);
	return bare ? (
		seg
	) : (
		<div class="field">
			<span>{label}</span>
			{seg}
		</div>
	);
}
