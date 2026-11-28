"use client";
/* The evening hour by hour, built from the kit's leaves: a Slider for the charge, a Transport through the hours, a Readout. */
import { Readout, Slider, Transport } from "kit";
import { useEffect, useState } from "preact/hooks";

const HOURS = [18, 19, 20, 21, 22, 23];
/** What the house draws in each hour, kWh. */
const DRAW = [1.2, 1.2, 1.2, 1.2, 0.35, 0.35];
const LAST = HOURS.length - 1;

/** The battery's charge through the evening from a chosen charge at 18:00. */
export function Evening() {
	const [charge, setCharge] = useState(5);
	const [hour, setHour] = useState(0);
	const [playing, setPlaying] = useState(false);
	useEffect(() => {
		if (!playing) {
			return;
		}
		if (hour >= LAST) {
			setPlaying(false);
			return;
		}
		const timer = setTimeout(() => setHour((h) => Math.min(h + 1, LAST)), 1000);
		return () => clearTimeout(timer);
	}, [playing, hour]);
	const left = Math.max(0, charge - DRAW.slice(0, hour + 1).reduce((sum, kwh) => sum + kwh, 0));
	return (
		<figure class="fig">
			<div class="controls">
				<Slider
					id="evening-charge"
					label="Charge at 18:00"
					min={0}
					max={10}
					step={1}
					value={charge}
					text={`${charge} kWh`}
					onInput={setCharge}
				/>
			</div>
			<Readout>{`${left.toFixed(1)} kWh left at ${HOURS[hour]}:59`}</Readout>
			<Transport
				label="Evening hours"
				back={{ onClick: () => setHour((h) => Math.max(h - 1, 0)), disabled: hour === 0 }}
				play={{
					playing,
					onToggle: () => {
						setHour((h) => (h >= LAST ? 0 : h));
						setPlaying((p) => !p);
					},
				}}
				next={{ onClick: () => setHour((h) => Math.min(h + 1, LAST)), disabled: hour === LAST }}
				reset={{
					onClick: () => {
						setPlaying(false);
						setHour(0);
					},
				}}
				scrubber={{ min: 0, max: LAST, value: hour, onInput: setHour }}
				count={`${HOURS[hour]}:00`}
			/>
		</figure>
	);
}
