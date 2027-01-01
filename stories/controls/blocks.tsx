/* The controls story's blocks: buttons, playback, choices and what a reader drags, each a Draw (controls/parts.tsx). */

import { Transport } from "kit";
import { Check, Copy, RotateCcw, Trash2 } from "kit/icons";
import type { ComponentChildren } from "preact";
import { Figure } from "../figure.tsx";
import { patched, when } from "../patch.tsx";
import { Cell, Range, Row, Seg } from "./parts.tsx";

const STATES = [
	["Rest", undefined],
	["Hover", "hover"],
	["Pressed", "hover active"],
	["Focus", "focus"],
] as const;

/** One button across rest, hover, pressed, focus and disabled. */
function states(kind: string, text: ComponentChildren) {
	return [
		...STATES.map(([name, force]) => (
			<Cell name={name}>
				<button type="button" class={kind} data-force={force}>
					{text}
				</button>
			</Cell>
		)),
		<Cell name="Disabled">
			<button type="button" class={kind} disabled>
				{text}
			</button>
		</Cell>,
	];
}

export const buttons = (s: string) => (
	<>
		<Row name="Primary (.btn.primary): Reply, Save note, Check answer">
			{states(
				"btn primary",
				<>
					<Check />
					Check
				</>,
			)}
		</Row>
		<Row name="Secondary (.btn): Copy">
			{states(
				"btn",
				<>
					<Copy />
					Copy
				</>,
			)}
		</Row>
		<Row name="Quiet (.btn.quiet)">
			{states(
				"btn quiet",
				<>
					<RotateCcw />
					Reset
				</>,
			)}
		</Row>
		<Row name="Destructive (.btn.danger)">
			{states(
				"btn danger",
				<>
					<Trash2 />
					Delete
				</>,
			)}
		</Row>
		<Row name="Ghost: Reset (.reset), Show more (.expand), Delete (.reply-delete)">
			<Cell name="Reset">
				<button type="button" class="reset">
					Reset
				</button>
			</Cell>
			<Cell name="Reset, hover">
				<button type="button" class="reset" data-force="hover">
					Reset
				</button>
			</Cell>
			<Cell name="Show more">
				<button type="button" class="expand" aria-expanded="false">
					Show more
				</button>
			</Cell>
			<Cell name="Show more, hover">
				<button type="button" class="expand" aria-expanded="false" data-force="hover">
					Show more
				</button>
			</Cell>
			<Cell name="Delete">
				<button type="button" class="btn reply-delete">
					Delete
				</button>
			</Cell>
			<Cell name="Delete, hover">
				<button type="button" class="btn reply-delete" data-force="hover">
					Delete
				</button>
			</Cell>
		</Row>
		<Row name="Destructive second press (.btn.is-armed)">
			<Cell name="Clear, armed">
				<button type="button" class="btn is-armed">
					Clear answers?
				</button>
			</Cell>
		</Row>
		<Row name="Heights in use">
			<Cell name="Note popover">
				<span class="reply-note-pop cx-here cx-flat">
					<span class="reply-row">
						<button type="button" class="btn primary">
							Done
						</button>
					</span>
				</span>
			</Cell>
			<Cell name="Facet">
				<span class="records">
					<span class="facets">
						<button type="button" aria-pressed="false">
							Design
						</button>
					</span>
				</span>
			</Cell>
			<Cell name="Button">
				<button type="button" class="btn">
					Close
				</button>
			</Cell>
			<Cell name="Answer tile">
				<fieldset class="self-check">
					<div class="seg">
						<label>
							<input type="radio" name={`tile-height-${s}`} />
							<span>kWh</span>
						</label>
					</div>
				</fieldset>
			</Cell>
		</Row>
	</>
);

const speeds = (s: string, force?: Record<number, string>) => (
	<Seg name={`speed-${s}`} label="Speed" texts={["¼×", "1×", "2×"]} chosen={1} force={force} />
);

/** Transport with a forced state on the elements `where` picks. */
const forced = (node: ComponentChildren, where: Record<string, unknown>, force: string) =>
	patched(node, when(where, { "data-force": force }));

export const transport = (s: string) => (
	<>
		<Row name="A stepper: Back, Next and the count">
			<Cell name="First step">
				<Transport back={{ disabled: true }} next={{}} count="1 / 4" />
			</Cell>
			<Cell name="Next, hover">
				{forced(<Transport back={{}} next={{}} count="2 / 4" />, { "data-go": "1" }, "hover")}
			</Cell>
			<Cell name="Back, focus">
				{forced(<Transport back={{}} next={{}} count="3 / 4" />, { "data-go": "-1" }, "focus")}
			</Cell>
		</Row>
		<Row name="A simulation: Play, speeds, Reset, scrubber, count">
			<Cell name="Paused" full>
				<Transport
					play={{ playing: false }}
					speeds={speeds(`a-${s}`)}
					reset={{}}
					scrubber={{ min: 0, max: 100, value: 40 }}
					count="4.0 s"
				/>
			</Cell>
			<Cell name="Playing, with Step; Play hover, a speed hover" full>
				{forced(
					<Transport
						play={{ playing: true }}
						frame={{}}
						speeds={speeds(`b-${s}`, { 2: "hover" })}
						reset={{}}
						count="6.5 s"
					/>,
					{ "data-play": true },
					"hover",
				)}
			</Cell>
			<Cell name="Reset, hover" full>
				{forced(
					<Transport
						play={{ playing: false }}
						speeds={speeds(`c-${s}`)}
						reset={{}}
						count="0.0 s"
					/>,
					{ "data-reset": true },
					"hover",
				)}
			</Cell>
		</Row>
		<Row name="Compact, in a figure's corner">
			<Cell name="Paused">
				<Figure>
					<Transport compact play={{ playing: false }} reset={{}} />
				</Figure>
			</Cell>
			<Cell name="Playing, Reset hover">
				<Figure>
					{forced(
						<Transport compact play={{ playing: true }} reset={{}} />,
						{ "data-reset": true },
						"hover",
					)}
				</Figure>
			</Cell>
		</Row>
	</>
);

const LAB_PRESETS = ["Low orbit", "Escape", "Spiral in"];

/** A choice as an Explore's controls draw it: a field (its name, then the switch) in the controls row. */
const Field = ({ children }: { children: ComponentChildren }) => (
	<div class="controls">
		<div class="field">
			<span>Time of day</span>
			{children}
		</div>
	</div>
);

export const choice = (s: string) => (
	<>
		<Row name="Choice (.seg)">
			<Cell name="Rest">
				<Field>
					<Seg
						name={`c1-${s}`}
						label="Time of day"
						texts={["Morning", "Evening", "Night"]}
						chosen={1}
					/>
				</Field>
			</Cell>
			<Cell name="Hover, pressed">
				<Field>
					<Seg
						name={`c2-${s}`}
						label="Time of day"
						texts={["Morning", "Evening", "Night"]}
						chosen={1}
						force={{ 0: "hover", 2: "hover active" }}
					/>
				</Field>
			</Cell>
			<Cell name="Focus">
				<Field>
					<Seg
						name={`c3-${s}`}
						label="Time of day"
						texts={["Morning", "Evening", "Night"]}
						chosen={1}
						force={{ 1: "focus" }}
					/>
				</Field>
			</Cell>
			<Cell name="Disabled">
				<Field>
					<Seg
						name={`c4-${s}`}
						label="Time of day"
						texts={["Morning", "Evening", "Night"]}
						chosen={1}
						disabled
					/>
				</Field>
			</Cell>
		</Row>
		<Row name="Other places a choice is made">
			<Cell name="Speeds (in a player)">
				<div class="player">{speeds(`d-${s}`)}</div>
			</Cell>
			<Cell name="Tabs ([role=tab])">
				<div role="tablist" aria-label="Panel">
					<button type="button" role="tab" aria-selected="true">
						Voltage
					</button>
					<button type="button" role="tab" aria-selected="false" data-force="hover">
						Current
					</button>
					<button type="button" role="tab" aria-selected="false">
						Power
					</button>
				</div>
			</Cell>
			<Cell name="A record's answer (compact)">
				<div class="records">
					<fieldset class="answer">
						<Seg name={`ans-${s}`} label="Keep it?" texts={["Keep", "Drop", "Later"]} chosen={0} />
					</fieldset>
				</div>
			</Cell>
		</Row>
		<Row name="Pressed buttons: a lab's presets, Records' facets">
			<Cell name="Presets, the first matched">
				<figure class="cx-lab" data-lab="">
					<div class="sim-presets">
						{LAB_PRESETS.map((text, i) => (
							<button
								type="button"
								class="btn"
								aria-pressed={i === 0}
								data-force={i === 2 ? "hover" : undefined}
							>
								{text}
							</button>
						))}
					</div>
				</figure>
			</Cell>
			<Cell name="Facets, one pressed, one hover">
				<div class="records">
					<div class="facets">
						<fieldset>
							<legend>Owner</legend>
							<button type="button" aria-pressed="true">
								Ana <span class="count">12</span>
							</button>
							<button type="button" aria-pressed="false" data-force="hover">
								Ben <span class="count">7</span>
							</button>
							<button type="button" aria-pressed="false">
								Cleo <span class="count">4</span>
							</button>
						</fieldset>
					</div>
				</div>
			</Cell>
		</Row>
		<Row name="The plot strip under a plot's columns (.plot-strip)">
			{[false, true].map((disabled) => (
				<Cell name={disabled ? "Disabled" : "Q2 chosen, Q3 hover, Q4 focus"}>
					<div class="plot-strip cx-strip">
						{["Q1", "Q2", "Q3", "Q4"].map((text, i) => (
							<label data-force={i === 2 && !disabled ? "hover" : undefined}>
								<input
									type="radio"
									name={`strip-${disabled ? "off" : "on"}-${s}`}
									checked={i === 1}
									disabled={disabled}
									data-force={i === 3 && !disabled ? "focus" : undefined}
								/>
								<span class="full">{text}</span>
							</label>
						))}
					</div>
				</Cell>
			))}
		</Row>
	</>
);

export const slider = () => (
	<>
		<Row name="Slider (input[type=range])">
			<Cell name="Rest">
				<Range label="Load" value={35} text="35 Ω" />
			</Cell>
			<Cell name="Hover">
				<Range label="Load" value={35} text="35 Ω" force="hover" />
			</Cell>
			<Cell name="Dragging">
				<Range label="Load" value={60} text="60 Ω" force="hover active" />
			</Cell>
			<Cell name="Focus">
				<Range label="Load" value={35} text="35 Ω" force="focus" />
			</Cell>
			<Cell name="Disabled">
				<Range label="Load" value={35} text="35 Ω" disabled />
			</Cell>
			<Cell name="Tinted by its figure">
				<Range label="Load" value={80} text="80 Ω" tint />
			</Cell>
		</Row>
		<Row name="A figure's knob (.knob): rest, hover, held, focus, a drawn part">
			<Cell name="Knobs on a drawing">
				<Figure class="cx-knobs">
					<button type="button" class="knob" aria-label="Crest" style="left: 10%; top: 16%" />
					<button
						type="button"
						class="knob"
						data-force="hover"
						aria-label="Trough"
						style="left: 34%; top: 80%"
					/>
					<button
						type="button"
						class="knob"
						data-dragging=""
						aria-label="Node"
						style="left: 58%; top: 36%"
					/>
					<button
						type="button"
						class="knob"
						data-force="focus"
						aria-label="Load"
						style="left: 80%; top: 66%"
					/>
					<button
						type="button"
						class="knob"
						data-part=""
						aria-label="Wire"
						style="left: 94%; top: 20%; --knob-r: 10px"
					/>
				</Figure>
			</Cell>
		</Row>
	</>
);
