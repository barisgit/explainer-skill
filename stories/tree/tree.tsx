/* A .tree of a made-up build plan: phases, packages, tasks, with hours and cost columns under a head. */

/** Which rows start open, and which task is lit as a linked part would be. */
interface TreeState {
	open?: string[];
	lit?: string;
	head?: boolean;
}

const row = (cells: string[]) => cells.map((text) => <span>{text}</span>);

export function PlanTree({ open = [], lit, head = true }: TreeState) {
	const is = (id: string) => open.includes(id);
	const task = (id: string, cells: string[], text: string) => (
		<details class={lit === id ? "is-lit" : undefined} open={is(id)}>
			<summary>{row(cells)}</summary>
			<p>{text}</p>
		</details>
	);
	return (
		<div class="tree">
			{head && <div class="tree-head">{row(["Work", "Hours", "Cost"])}</div>}
			<details open={is("1")}>
				<summary>{row(["1 Prototype", "132 h", "€9,240"])}</summary>
				<details open={is("1.1")}>
					<summary>{row(["1.1 Boards", "70 h", "€4,900"])}</summary>
					{task(
						"1.1.1",
						["1.1.1 Schematic review", "12 h", "€840"],
						"Two reviewers check the power stage and the sensor inputs against the datasheets.",
					)}
					{task(
						"1.1.2",
						["1.1.2 Power stage layout", "34 h", "€2,380"],
						"Route the 48 V stage on four layers, with the current loop under 2 cm².",
					)}
					<a href="#first-spin">{row(["1.1.3 First spin", "24 h", "€1,680"])}</a>
				</details>
				<details open={is("1.2")}>
					<summary>{row(["1.2 Firmware", "62 h", "€4,340"])}</summary>
					{task(
						"1.2.1",
						["1.2.1 Motor control loop", "40 h", "€2,800"],
						"A current loop at 20 kHz and a speed loop at 1 kHz.",
					)}
					{task(
						"1.2.2",
						["1.2.2 Bootloader", "22 h", "€1,540"],
						"Updates over the serial port, with a fallback image.",
					)}
				</details>
			</details>
			<details open={is("2")}>
				<summary>{row(["2 Pilot run", "96 h", "€6,720"])}</summary>
				{task(
					"2.1",
					["2.1 Assembly fixtures", "40 h", "€2,800"],
					"One fixture per board, with pogo pins on the test pads.",
				)}
				{task(
					"2.2",
					["2.2 Twenty units", "56 h", "€3,920"],
					"Build, burn in for 48 hours and log each unit's current draw.",
				)}
			</details>
			<div class="tree-row">{row(["Total", "228 h", "€15,960"])}</div>
		</div>
	);
}
