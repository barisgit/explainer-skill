/* The controls story's other blocks: checks and answer tiles, fields, the reply, what opens and goes back, Records. */
import { Question } from "kit";
import { all, patched, when } from "../patch.tsx";
import { Cell, Row, Seg } from "./parts.tsx";

/** A toggle as Explore draws one (label.toggle: a checkbox and its text), its state forced on the label or the box. */
function Toggle({
	text,
	on,
	force,
	disabled,
	swatch,
}: {
	text: string;
	on?: boolean;
	force?: string;
	disabled?: boolean;
	swatch?: string;
}) {
	return (
		<label
			class="toggle"
			data-force={force === "hover" ? "hover" : undefined}
			style={swatch ? `--swatch: ${swatch}` : undefined}
		>
			<input
				type="checkbox"
				checked={on}
				disabled={disabled}
				data-force={force === "focus" ? "focus" : undefined}
			/>
			<span>{text}</span>
		</label>
	);
}

/** A self-check Question; `chosen` checks an option, `focus` forces focus on another. */
const units = (s: string, chosen?: string, focus?: string) =>
	patched(
		<Question
			name={`unit-${s}`}
			legend="Which one is energy?"
			options={["kW", "kWh", "V"]}
			answer="kWh"
		>
			A kilowatt-hour is a kilowatt kept up for an hour.
		</Question>,
		all(
			when({ tag: "input", value: chosen }, { checked: true }),
			when({ tag: "input", value: focus }, { "data-force": "focus" }),
		),
	);

/** A self-check's option labels with a forced hover: patched by the option's text, since its label wraps the input. */
const hoverUnits = (s: string) => (
	<fieldset class="self-check">
		<legend>Which one is energy?</legend>
		<div class="seg">
			{["kW", "kWh", "V"].map((text, i) => (
				<label data-force={i === 0 ? "hover" : undefined}>
					<input
						type="radio"
						name={`unit-hover-${s}`}
						value={text}
						data-right={text === "kWh" ? "" : undefined}
					/>
					<span>{text}</span>
				</label>
			))}
		</div>
	</fieldset>
);

const volts = (s: string, result: string, value?: string) =>
	patched(
		<Question
			name={`volts-${s}`}
			legend="What is the voltage across the 2.2 kΩ resistor?"
			answer={7.83}
			tolerance={0.01}
			unit="V"
		>
			3.56 mA × 2.2 kΩ = 7.83 V.
		</Question>,
		all(
			when({ tag: "fieldset" }, { "data-numeric-result": result }),
			when({ tag: "input", "data-number-min": true }, { value }),
		),
	);

export const checks = (s: string) => (
	<>
		<Row name="Toggle (label.toggle, a checkbox)">
			<Cell name="Off">
				<Toggle text="Battery" />
			</Cell>
			<Cell name="On">
				<Toggle text="Battery" on />
			</Cell>
			<Cell name="Hover">
				<Toggle text="Battery" force="hover" />
			</Cell>
			<Cell name="Focus">
				<Toggle text="Battery" on force="focus" />
			</Cell>
			<Cell name="Disabled">
				<Toggle text="Battery" on disabled />
			</Cell>
			<Cell name="A series' colour">
				<Toggle text="Solar" on swatch="var(--accent)" />
			</Cell>
		</Row>
		<Row name="Answer tiles (a Question's options)">
			<Cell name="Unanswered, kW hover">{hoverUnits(s)}</Cell>
			<Cell name="Focus on V">{units(`focus-${s}`, undefined, "V")}</Cell>
			<Cell name="Answered right">{units(`right-${s}`, "kWh")}</Cell>
			<Cell name="Answered wrong">{units(`wrong-${s}`, "kW")}</Cell>
		</Row>
		<Row name="A number to check (Check answer)">
			<Cell name="Empty">{volts(`open-${s}`, "")}</Cell>
			<Cell name="Wrong">{volts(`wrong-${s}`, "wrong", "7.2")}</Cell>
		</Row>
	</>
);

const FIELD_STATES = [
	["Rest", undefined, undefined],
	["Hover", "hover", undefined],
	["Focus", "focus", undefined],
	["Filled", undefined, "Ana"],
] as const;

export const fields = (s: string) => (
	<>
		<Row name="Text input">
			{FIELD_STATES.map(([name, force, value]) => (
				<Cell name={name}>
					<input
						type="text"
						aria-label="Your name"
						placeholder="Your name"
						value={value}
						data-force={force}
					/>
				</Cell>
			))}
			<Cell name="Disabled">
				<input type="text" aria-label="Your name" placeholder="Your name" disabled />
			</Cell>
		</Row>
		<Row name="Select, number, search">
			<Cell name="Select">
				<select aria-label="Region">
					<option>Every region</option>
				</select>
			</Cell>
			<Cell name="Select, focus">
				<select aria-label="Region" data-force="focus">
					<option>Every region</option>
				</select>
			</Cell>
			<Cell name="Number with its unit">
				<span class="numeric-entry">
					<input type="number" aria-label="Voltage" value="7.83" />
					<span>V</span>
				</span>
			</Cell>
			<Cell name="Search">
				<input type="search" aria-label="Search" placeholder="Search tasks" />
			</Cell>
		</Row>
		<Row name="The scheme picker, a note's field, a written answer">
			<Cell name="Scheme picker">
				<span class="scheme-control cx-here">
					<select class="scheme-picker" aria-label="Colour scheme">
						<option>System</option>
					</select>
				</span>
			</Cell>
			<Cell name="Note popover's field">
				<span class="reply-pop reply-note-pop cx-here cx-flat">
					<textarea aria-label={`Note ${s}`} rows={2} value="Check this against the spec." />
				</span>
			</Cell>
			<Cell name="Textarea">
				<textarea aria-label="Why" rows={2} placeholder="Why does the queue grow?" />
			</Cell>
		</Row>
	</>
);

export const reply = () => (
	<>
		<Row name="The reply bar under the last question">
			<Cell name="Reply, Clear">
				<div class="reply-bar cx-flush">
					<div class="reply-actions">
						<button type="button" class="btn primary">
							Reply
						</button>
						<button type="button" class="btn">
							Clear answers
						</button>
					</div>
					<span class="reply-progress">2 of 3 answered</span>
				</div>
			</Cell>
			<Cell name="Clear, armed">
				<div class="reply-bar cx-flush">
					<div class="reply-actions">
						<button type="button" class="btn primary">
							Reply
						</button>
						<button type="button" class="btn is-armed">
							Clear answers?
						</button>
					</div>
				</div>
			</Cell>
		</Row>
		<Row name="A note's popover, and the dialog's buttons">
			<Cell name="Saved note">
				<div class="reply-pop reply-note-pop cx-here">
					<p class="reply-quote">the queue grows faster than one barista serves it</p>
					<textarea aria-label="Note" rows={2} value="Is this at noon only?" />
					<div class="reply-row">
						<button type="button" class="btn reply-delete">
							Delete
						</button>
						<button type="button" class="btn primary">
							Done
						</button>
					</div>
				</div>
			</Cell>
			<Cell name="Dialog footer">
				<div class="reply-dialog cx-here">
					<footer>
						<span role="status" />
						<div class="reply-buttons">
							<button type="button" class="btn">
								Close
							</button>
							<button type="button" class="btn reply-copy" title="Copy reply">
								Copy reply
							</button>
							<button type="button" class="btn primary">
								Send
							</button>
						</div>
					</footer>
				</div>
			</Cell>
			<Cell name="A note's margin mark">
				<span class="cx-mark">
					<button type="button" class="reply-mark cx-here" aria-label="Open note" />
				</span>
			</Cell>
		</Row>
	</>
);

export const opens = (s: string) => (
	<>
		<Row name="A view's way back (a.back)">
			<Cell name="Rest">
				<a class="back" href="#top">
					Overview
				</a>
			</Cell>
			<Cell name="Hover">
				<a class="back" href="#top" data-force="hover">
					Overview
				</a>
			</Cell>
			<Cell name="Focus">
				<a class="back" href="#top" data-force="focus">
					Overview
				</a>
			</Cell>
		</Row>
		<Row name="Folds: a fold in the text, a tree's rows, a lab's group, Expand all">
			<Cell name="Fold, hover">
				<details class="cx-fold">
					<summary data-force="hover">Why the noon peak?</summary>
					<p>More orders than one barista serves.</p>
				</details>
			</Cell>
			<Cell name="Fold, open">
				<details class="cx-fold" open>
					<summary>Why the noon peak?</summary>
					<p>More orders than one barista serves.</p>
				</details>
			</Cell>
			<Cell name="Tree row, hover">
				<div class="tree cx-tree">
					<details open>
						<summary>
							<span>Design</span>
							<span>14 h</span>
						</summary>
						<details>
							<summary data-force="hover">
								<span>Sketches</span>
								<span>6 h</span>
							</summary>
							<p>Three rounds.</p>
						</details>
					</details>
				</div>
			</Cell>
			<Cell name="Lab group, hover">
				<figure class="cx-lab" data-lab="">
					<button type="button" class="sim-fold" aria-expanded="false" data-force="hover">
						Orbit <span class="sim-fold-values">r 1.2 · v 0.8</span>
					</button>
				</figure>
			</Cell>
			<Cell name="Expand all">
				<button type="button" class="expand fold-all cx-here" aria-expanded="false">
					Expand all
				</button>
			</Cell>
		</Row>
		<Row name="A term that opens a reminder (button.term)">
			<Cell name="Rest, hover, focus">
				<p class="cx-line">
					The{" "}
					<button type="button" class="term" aria-expanded="false">
						load
					</button>
					, the{" "}
					<button type="button" class="term" aria-expanded="false" data-force="hover">
						line
					</button>
					, the{" "}
					<button type="button" class="term" aria-expanded="false" data-force="focus">
						source
					</button>
					.
				</p>
			</Cell>
			<Cell name="Open">
				<p class="cx-line">
					The{" "}
					<button type="button" class="term" aria-expanded="true" id={`term-${s}`}>
						load
					</button>
					<span class="recall">What the line ends in.</span>
				</p>
			</Cell>
		</Row>
	</>
);

export const records = (s: string) => (
	<>
		<Row name="Records' toolbar: the view switch, search, a filter, the count">
			<Cell name="Toolbar">
				<div class="records cx-flush">
					<div class="toolbar">
						<Seg name={`view-${s}`} label="View" texts={["Tree", "Table", "Board"]} chosen={1} />
						<input type="search" aria-label="Search" placeholder="Search tasks" />
						<select aria-label="Owner">
							<option>Every owner</option>
						</select>
						<output>96 tasks</output>
					</div>
				</div>
			</Cell>
		</Row>
		<Row name="A sortable column's header">
			<Cell name="Sorted by hours">
				<div class="records">
					<table class="compare">
						<thead>
							<tr>
								<th scope="col">
									<button type="button" class="sort">
										Task
									</button>
								</th>
								<th scope="col" class="num" aria-sort="descending">
									<button type="button" class="sort">
										Hours
									</button>
								</th>
							</tr>
						</thead>
						<tbody>
							<tr>
								<th scope="row">Sketches</th>
								<td class="num">6</td>
							</tr>
						</tbody>
					</table>
				</div>
			</Cell>
		</Row>
	</>
);
