/* ControlLoop: a signed summing junction, transfer blocks and one feedback path, drawn as SVG.
   <ControlLoop id="speed" label="Subtract measured speed from the target" controller="C(s)" plant="G(s)" sensor="H(s)" />
     label   accessible description of the loop, including the sign of the feedback
     plant   transfer name. Omit controller for a single forward block and sensor for unity feedback.
             Use short names like K, G(s), H(z). Give their formulas in the text.
     sign    feedback input, "-" (default) or "+". The reference input is always positive.
     id      prefix for linked text, Stepper refs and Explore states: speed.sum (junction and signs), speed.controller,
             speed.plant, speed.sensor, speed.feedback (return path), speed.input (r), speed.error (e), speed.drive (u,
             only with a controller) and speed.output (y). Give each loop its own prefix. */

export interface ControlLoopProps {
	id: string;
	label: string;
	plant: string;
	controller?: string;
	sensor?: string;
	sign?: "-" | "+";
}

/** Reserve one em per glyph for full-width names, plus 6 units of padding on each side. */
const blockWidth = (name: string) => Math.max(48, 12 + [...name].length * 13);

function block(ref: string, name: string, x: number, y: number) {
	const width = blockWidth(name);
	return (
		<g data-ref={ref}>
			<rect class="node" x={x} y={y - 16} width={width} height="32" />
			<text x={x + width / 2} y={y} dy="0.35em">
				{name}
			</text>
		</g>
	);
}

/** The arrowhead is a path so two loops on one page need no shared marker id. */
function arrow(d: string, x: number, y = 0, angle = 0) {
	return (
		<>
			<path class="hit" d={d} stroke="transparent" stroke-width="12" fill="none" />
			<path d={d} stroke="currentColor" stroke-width="1.4" fill="none" />
			<path
				transform={`translate(${x} ${y}) rotate(${angle})`}
				d="M0 0l-6 -3v6Z"
				fill="currentColor"
			/>
		</>
	);
}

function signal(ref: string, name: string, from: number, to: number, x = (from + to) / 2) {
	return (
		<g data-ref={ref}>
			{arrow(`M${from} 0H${to}`, to)}
			<text x={x} y="-8">
				{name}
			</text>
		</g>
	);
}

/** The forward path lies on y=0. The return branches at the output dot and enters the sum from below. */
export function ControlLoop({
	id,
	label,
	controller,
	plant,
	sensor,
	sign = "-",
}: ControlLoopProps) {
	if (sign !== "-" && sign !== "+") {
		throw new Error('<ControlLoop> sign must be "-" or "+"');
	}
	if (!id || /\s/.test(id)) {
		throw new Error("<ControlLoop> give the loop an id without spaces for its refs");
	}
	const sum = 56;
	const radius = 10;
	const first = sum + radius + 34;
	const plantX = controller ? first + blockWidth(controller) + 32 : first;
	const end = plantX + blockWidth(plant);
	const sensorWidth = sensor ? blockWidth(sensor) : 0;
	const tap = Math.max(end + 16, sum + sensorWidth + 32);
	const width = tap + 36;
	const back = 62;
	const sensorX = (sum + tap - sensorWidth) / 2;
	const sensorEnd = sensorX + sensorWidth;
	const branch = `M${tap} 0V${back}`;
	const returning = sensor ? `M${sensorX} ${back}` : branch;
	return (
		<div class="scroll">
			<svg
				class="dg control-loop"
				data-control-loop={id}
				role="img"
				aria-label={label}
				viewBox={`0 -28 ${width} ${sensor ? 116 : 100}`}
				text-anchor="middle"
				style={`--loop-width:${width}px`}
			>
				{signal(`${id}.input`, "r", 4, sum - radius, 14)}
				<g data-ref={`${id}.sum`}>
					<circle class="node" cx={sum} cy="0" r={radius} />
					<text x={sum - 17} y="-8">
						+
					</text>
					<text x={sum - 12} y="25">
						{sign === "-" ? "−" : "+"}
					</text>
				</g>
				{signal(`${id}.error`, "e", sum + radius, first)}
				{controller && block(`${id}.controller`, controller, first, 0)}
				{controller && signal(`${id}.drive`, "u", plantX - 32, plantX)}
				{block(`${id}.plant`, plant, plantX, 0)}
				{signal(`${id}.output`, "y", end, width - 4, tap + 16)}
				<g data-ref={`${id}.feedback`}>
					<circle cx={tap} cy="0" r="2.75" fill="currentColor" />
					{sensor && arrow(`${branch}H${sensorEnd}`, sensorEnd, back, 180)}
					{arrow(`${returning}H${sum}V${radius}`, sum, radius, -90)}
				</g>
				{sensor && block(`${id}.sensor`, sensor, sensorX, back)}
			</svg>
		</div>
	);
}
