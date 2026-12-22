/* Sim's lab (kit:lab.css): the figure large, Play, Step, the speeds and Reset under it, and a panel beside it (under it on a
   phone): presets, the readouts as named values, the trace over time, then the params by group. Params without a group and the
   first group show; later groups fold, their values written on the fold, so the first screen holds what explains and the rest is
   a press away. */
import type { ComponentChildren, Ref } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Choice } from "../leaves/choice.tsx";
import { leafText } from "../leaves/labels.ts";
import {
	ratioStyle,
	reducedMotion,
	Stage,
	type StageHandle,
	type StageProps,
} from "../leaves/stage.tsx";
import { speedText, Transport, type TransportProps } from "../leaves/transport.tsx";
import type { SimInset } from "./sim-knobs.ts";
import {
	controlHidden,
	nearestValues,
	ParamControl,
	type ShownParam,
	type SimValues,
} from "./sim-params.tsx";
import { type Moving, type SimTime, tick } from "./sim-time.ts";
import { drawTrace, type Recorder } from "./sim-trace.ts";

/** A named set of param values the reader can start from. */
export interface SimPreset {
	label: string;
	values: SimValues;
}

/** What readout returns: one text for the figure's corner, or named texts for a lab's list. */
export type SimReadout = string | Record<string, string>;

type SetValues = (update: (old: SimValues) => SimValues) => void;

/** What the Sim's paint reaches in the lab: the readouts' list and the trace's Stage. */
export interface LabParts {
	list: HTMLDListElement | null;
	trace: StageHandle | null;
}

/** The speeds a lab offers when the Sim names none. */
const LAB_SPEEDS = [0.25, 1, 2];
/** One frame of the page's clock, as Step moves it. */
const FRAME_S = 1 / 60;

export const simSpeeds = (speeds: number[] | undefined, lab: boolean | undefined) =>
	speeds ?? (lab ? LAB_SPEEDS : undefined);

/** The readout as pack writes it: the corner's line, or, in a lab, named values for its list. */
export function splitReadout(readout: SimReadout | undefined, lab: boolean | undefined) {
	if (lab && typeof readout === "object") {
		return { listed: readout };
	}
	return readout === undefined ? {} : { corner: readoutLine(readout) };
}

/** The readout as one line, for a figure's corner: named values joined. */
const readoutLine = (readout: SimReadout): string =>
	typeof readout === "string"
		? readout
		: Object.entries(readout)
				.map(([name, value]) => `${name} ${value}`)
				.join(" · ");

/** Writes the readout in place, so Preact never re-renders it: named values into the lab's list, else one line of text. */
export function showReadout(out: HTMLElement, readout: SimReadout) {
	if (out instanceof HTMLDListElement && typeof readout === "object") {
		const values = out.querySelectorAll("dd");
		Object.values(readout).forEach((text, i) => {
			const dd = values[i];
			if (dd && dd.textContent !== text) {
				dd.textContent = text;
			}
		});
		return;
	}
	const text = readoutLine(readout);
	if (out.textContent !== text) {
		out.textContent = text;
	}
}

/** The parts of the Sim's live state the lab reads and its actions move. */
interface LabSim<S> extends Moving<S> {
	props: SimTime<S> & {
		id: string;
		rate?: number | undefined;
		orbit?: unknown;
		presets?: SimPreset[] | undefined;
		speeds?: number[] | undefined;
		lab?: boolean | undefined;
		inset?: SimInset | undefined;
		children?: ComponentChildren;
	};
	values: SimValues;
	shown: Map<string, ShownParam>;
	playing: boolean;
	speed: number;
	touched: boolean;
	recorder?: Recorder | undefined;
	lab: LabParts;
}

/**
 * The lab's own actions: Step (pause, then one frame on) and a preset (its values, the nearest offered, then a start again,
 * running unless the reader asked for reduced motion).
 */
function labActions<S>(
	sim: LabSim<S>,
	clock: {
		kick: () => void;
		restart: () => void;
		setValues: (values: SimValues) => void;
		setPlaying: (playing: boolean) => void;
		setMoved: (moved: boolean) => void;
		timed: boolean;
	},
) {
	const frame = () => {
		sim.playing = false;
		sim.touched = true;
		clock.setPlaying(false);
		clock.setMoved(true);
		tick(sim.props, sim, FRAME_S * (sim.props.rate ?? 1) * sim.speed, sim.values);
		clock.kick();
	};
	const choose = (asked: SimValues) => {
		const next = nearestValues(sim.values, sim.shown, asked);
		sim.values = next;
		sim.touched = false;
		clock.setValues(next);
		clock.restart();
		if (clock.timed && !reducedMotion()) {
			sim.playing = true;
			clock.setPlaying(true);
			clock.setMoved(true);
		}
	};
	return { frame, choose };
}

/** The params by group, in first-seen order: those without one first, under no heading. */
function groupsOf(shown: ShownParam[]): { name: string; params: ShownParam[] }[] {
	const groups = new Map<string, ShownParam[]>();
	for (const s of shown) {
		const name = s.param.group ?? "";
		groups.set(name, [...(groups.get(name) ?? []), s]);
	}
	return [...groups].map(([name, params]) => ({ name, params }));
}

/** A row of presets, each pressed while the params still hold its values (the nearest offered). */
function Presets({
	presets,
	shown,
	values,
	choose,
}: {
	presets: SimPreset[];
	shown: ShownParam[];
	values: SimValues;
	choose: (values: SimValues) => void;
}) {
	const byId = new Map(shown.map((s) => [s.param.id, s]));
	return (
		// biome-ignore lint/a11y/useSemanticElements: a row of buttons named as one, not a form's fieldset
		<div class="sim-presets" role="group" aria-label={leafText("presets")}>
			{presets.map((preset) => (
				<button
					type="button"
					class="btn"
					aria-pressed={nearestValues(values, byId, preset.values) === values}
					onClick={() => choose(preset.values)}
				>
					{preset.label}
				</button>
			))}
		</div>
	);
}

/** The trace's line on its own small Stage, with a switch between its quantities when it has several. */
function TraceView({
	id,
	recorder,
	parts,
}: {
	id: string;
	recorder: Recorder;
	parts: { current: LabParts };
}) {
	const [pick, setPick] = useState(0);
	const stage = useRef<StageHandle>(null);
	useEffect(() => {
		parts.current.trace = stage.current;
		stage.current?.paint();
	}, [pick]);
	const { keys } = recorder;
	return (
		<div class="sim-trace">
			{keys.length > 1 && (
				<Choice
					bare
					id={`${id}-trace`}
					label={leafText("trace")}
					texts={keys}
					value={pick}
					onChange={setPick}
				/>
			)}
			<Stage
				label={keys[pick] || leafText("trace")}
				height="6.5rem"
				draw={(view) => drawTrace(view, recorder, pick, reducedMotion())}
				stageRef={stage}
			/>
		</div>
	);
}

/** The fold's closed line: its params' values as their controls write them. */
const valuesOf = (params: ShownParam[], values: SimValues) =>
	params
		.map((s) => s.texts[Math.max(0, s.values.indexOf(values[s.param.id] ?? Number.NaN))] ?? "")
		.join(" · ");

/** One named group: its params under a fold that writes their values while it is closed. */
function Group({
	id,
	name,
	open: opened,
	summary,
	children,
}: {
	id: string;
	name: string;
	open: boolean;
	summary: string;
	children: ComponentChildren;
}) {
	const [open, setOpen] = useState(opened);
	const body = `${id}-group-${name.replace(/[^\w-]/g, "_")}`;
	return (
		<div class="sim-group" data-open={open ? "" : undefined}>
			<button
				type="button"
				class="sim-fold"
				aria-expanded={open}
				aria-controls={body}
				onClick={() => setOpen((o) => !o)}
			>
				<span>{name}</span>
				<span class="sim-fold-values">{summary}</span>
			</button>
			<div class="controls" id={body}>
				{children}
			</div>
		</div>
	);
}

export interface LabPanelProps {
	id: string;
	shown: ShownParam[];
	/** The params knobs drag ("a b"): their controls stay hidden unless they ask for `control`. */
	knobbed: string;
	values: SimValues;
	setValues: SetValues;
	presets?: SimPreset[] | undefined;
	readouts?: Record<string, string> | undefined;
}

/** The panel: presets, readouts, trace, then the params by group. */
function LabPanel({
	panel,
	choose,
	live,
	recorder,
	parts,
}: {
	panel: LabPanelProps;
	choose: (values: SimValues) => void;
	live: boolean;
	recorder?: Recorder | undefined;
	parts: { current: LabParts };
}) {
	const { id, shown, knobbed, values, setValues } = panel;
	const dragged = new Set(knobbed.split(" "));
	const hide = (s: ShownParam) => controlHidden(s, dragged);
	const control = (s: ShownParam) => (
		<ParamControl sim={id} shown={s} value={values[s.param.id] ?? 0} set={setValues} />
	);
	const groups = groupsOf(shown.filter((s) => !hide(s)));
	const firstNamed = groups.findIndex((g) => g.name);
	const kept = shown.filter(hide);
	return (
		<div class="sim-panel">
			{panel.presets && <Presets presets={panel.presets} {...{ shown, values, choose }} />}
			{panel.readouts && (
				<dl
					class="sim-readouts"
					ref={(el) => {
						parts.current.list = el;
					}}
					aria-live={live ? "off" : "polite"}
				>
					{Object.entries(panel.readouts).map(([name, value]) => (
						<div>
							<dt>{name}</dt>
							<dd>{value}</dd>
						</div>
					))}
				</dl>
			)}
			{recorder && <TraceView {...{ id, recorder, parts }} />}
			{groups.map((g, i) =>
				g.name ? (
					<Group
						key={g.name}
						id={id}
						name={g.name}
						open={i === firstNamed}
						summary={valuesOf(g.params, values)}
					>
						{g.params.map(control)}
					</Group>
				) : (
					<div class="controls">{g.params.map(control)}</div>
				),
			)}
			{kept.length > 0 && <div hidden>{kept.map(control)}</div>}
		</div>
	);
}

/** What the lab's Transport and actions need from the Sim's clock. */
type LabClock = Parameters<typeof labActions>[1] & {
	scrubber: TransportProps["scrubber"];
	changed: boolean;
	playing: boolean;
	toggle: () => void;
	reset: () => void;
	speed: number;
	setSpeed: (speed: number) => void;
};

/** The speed switch in the lab's Transport. */
function speedSwitch(id: string, speeds: number[] | undefined, clock: LabClock) {
	const { speed } = clock;
	return (
		speeds && (
			<Choice
				bare
				id={`${id}-speed`}
				label={leafText("speed")}
				texts={speeds.map(speedText)}
				value={Math.max(0, speeds.indexOf(speed))}
				onChange={(i) => clock.setSpeed(speeds[i] ?? 1)}
			/>
		)
	);
}

/** What a Sim's figure carries, in a lab or not: its ratio, which sizes it with its canvas (03-stage.css, lab.css), and `styles`. */
export function figureAttrs(
	{ id, orbit }: { id: string; orbit?: unknown },
	{ aspect }: StageProps,
	styles: (string | number | undefined)[] = [],
) {
	const style = [ratioStyle(aspect), ...styles].filter(Boolean).join(";");
	return {
		class: "fig wide sim",
		id,
		"data-orbit": orbit ? "" : undefined,
		style: style || undefined,
	};
}

/** The lab's figure: the Stage (with what lies over it), the Transport under it, then the panel and the caption. */
export function labFigure<S>({
	sim,
	figure,
	stage,
	overlays,
	clock,
	panel: { firstReadout, ...panel },
}: {
	sim: LabSim<S>;
	figure: Ref<HTMLElement>;
	stage: StageProps;
	overlays: ComponentChildren;
	clock: LabClock;
	panel: Omit<LabPanelProps, "id" | "presets" | "readouts"> & {
		firstReadout?: SimReadout | undefined;
	};
}) {
	const { id, presets, speeds, lab, children, inset } = sim.props;
	const insets = [
		inset?.left && `--sim-inset-x:${inset.left}px`,
		inset?.top && `--sim-inset-y:${inset.top}px`,
	];
	const { frame, choose } = labActions(sim, clock);
	const { timed } = clock;
	const parts = { current: sim.lab };
	return (
		<figure ref={figure} {...figureAttrs(sim.props, stage, insets)} data-lab="">
			<Stage {...stage}>{overlays}</Stage>
			{(timed || clock.changed) && (
				<Transport
					{...(timed && {
						play: { playing: clock.playing, onToggle: clock.toggle },
						frame: { onClick: frame },
					})}
					speeds={timed && speedSwitch(id, simSpeeds(speeds, lab), clock)}
					reset={{ onClick: clock.reset }}
					scrubber={clock.scrubber}
				/>
			)}
			<LabPanel
				panel={{ ...panel, id, presets, readouts: splitReadout(firstReadout, true).listed }}
				{...{ choose, parts, recorder: sim.recorder }}
				live={timed && clock.playing}
			/>
			{children && <figcaption>{children}</figcaption>}
		</figure>
	);
}
