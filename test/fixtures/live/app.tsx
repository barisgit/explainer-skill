/** The host app live-components.test.ts bundles and mounts: its own Preact page with kit components in a FigScope, no pack. */
import { Play } from "@fig/core/icons";
import {
	Chart,
	ControlLoop,
	Controls,
	Explore,
	type FigLiveAnswer,
	FigScope,
	Plot,
	provideECharts,
	Question,
	Recall,
	Records,
	Sim,
	Stepper,
	Term,
	TreeDiagram,
} from "@fig/core/live";
import "@fig/core/live.css";
import * as echarts from "echarts";
import { render } from "preact";
import { useState } from "preact/hooks";

const answers: FigLiveAnswer[] = [];
const steps: [number, number][] = [];
const line = (k: number): PlotOption => ({
	y: { min: 0, max: 40 },
	series: [
		{
			name: "Orders",
			data: [
				[0, 0],
				[1, 10 * k],
				[2, 5 * k],
			],
		},
	],
});

/** A part that renders on its own, as a host's components do, dropping the classes the kit wrote on it. */
function Part({ name }: { name: string }) {
	const [look, setLook] = useState("x");
	Object.assign(window, { [`dress_${name}`]: setLook });
	return (
		<b id={name} class={look} data-step="1" data-ref="queue">
			{name}
		</b>
	);
}

/** Two scopes with one set of controls each, under one id, that follow the host's scheme together. */
function Pair({ scheme }: { scheme: "light" | "dark" | "auto" }) {
	const [first, setFirst] = useState(true);
	const [late, setLate] = useState(false);
	Object.assign(window, { setFirst, setLate });
	const set = (start: number) => (
		<>
			<Controls
				id="two"
				controls={[{ id: `v${start}`, label: "V", range: [0, 4, 1], value: start }]}
			/>
			<Explore use="two" id={`out${start}`} frame={(v: number) => ({ readout: `V ${v}` })} />
		</>
	);
	return (
		<>
			{first && <FigScope scheme={scheme}>{set(1)}</FigScope>}
			<FigScope scheme={scheme}>
				{set(3)}
				<h3>Which way?</h3>
				<Question name="way" options={["Up", "Down"]} />
				<Stepper id="parts" start={1} captions={["One", "Two"]} play>
					<Part name="early" />
					{late && <Part name="late" />}
				</Stepper>
				<p>
					See <Term recall="self">itself</Term> in the <i data-ref="queue">queue</i>.
				</p>
				<Recall id="self">
					Its <Term recall="self">own</Term> term.
				</Recall>
			</FigScope>
		</>
	);
}

function App() {
	const [k, setK] = useState(1);
	const [scheme, setScheme] = useState<"light" | "dark" | "auto">("dark");
	const [shown, setShown] = useState(true);
	const [heard, setHeard] = useState(0);
	Object.assign(window, {
		answers,
		steps,
		setK,
		setScheme,
		setShown,
		giveCharts: () => provideECharts(echarts as unknown as Parameters<typeof provideECharts>[0]),
	});
	if (!shown) {
		return <p>Gone</p>;
	}
	return (
		<>
			<FigScope
				scheme={scheme}
				tokens={{ "--accent": "rgb(255, 0, 85)", color: "lime" }}
				class="study"
				onAnswer={(answer) => {
					answers.push(answer);
					setHeard((n) => n + 1);
				}}
			>
				<p id="heard">{heard} answered</p>
				<Plot id="orders" option={line(k)} label="Orders by hour" />
				<Explore
					id="env"
					label="Orders by pace"
					controls={[{ id: "pace", label: "Pace", range: [0, 4, 1], value: 1 }]}
					frame={(pace: number) => ({ plot: line(pace), readout: `Pace ${pace}` })}
				/>
				<Stepper
					id="walk"
					start={1}
					captions={["Empty", "Burst", "Clear"]}
					refs={["queue", "bar", "queue bar"]}
					onStep={(step, count) => steps.push([step, count])}
				>
					<svg viewBox="0 0 90 20" role="img" aria-label="Queue">
						<rect id="s1" data-step="1" data-ref="queue" width="20" height="20" />
						<rect id="s2" data-step="2" data-ref="bar" x="35" width="20" height="20" />
					</svg>
				</Stepper>
				<p>
					The{" "}
					<span id="word" data-ref="bar">
						bar
					</span>{" "}
					fills, a sign of <Term recall="load">load</Term>.
				</p>
				<Recall id="load">
					Load is <b>orders</b> per hour, {k} now.
				</Recall>
				<button type="button" class="btn" id="preview">
					<Play />
					Preview
				</button>
				<Question name="unit" legend="Which one is energy?" options={["kW", "kWh"]} answer="kWh">
					A kWh is a kW for an hour.
				</Question>
				<Question name="volts" legend="How much?" answer={7.83} tolerance={0.01} unit="V">
					Halve it.
				</Question>
				<Sim
					id="dot"
					label="A dot"
					aspect={4}
					params={[{ id: "r", label: "Radius", range: [10, 40, 10], value: 10 }]}
					init={(p) => p.r ?? 0}
					draw={(v, r: number) => v.dot(v.w / 2, v.h / 2, { r, color: "--ink" })}
				/>
				<Chart
					id="chart"
					label="Bars"
					option={{
						xAxis: { type: "category", data: ["a", "b"] },
						yAxis: {},
						series: [{ type: "bar", data: [k, 2] }],
					}}
				/>
				<Records
					id="jobs"
					data={[
						{ id: "a", title: "Brew" },
						{ id: "b", title: "Serve" },
					]}
					idField="id"
					fields={{ id: { label: "ID", kind: "text" }, title: { label: "Job", kind: "text" } }}
					columns={["id", "title"]}
					views={["table"]}
					search={["title"]}
				/>
				<ControlLoop id="loop" label="Speed loop" plant="G(s)" controller="C(s)" />
				<TreeDiagram
					label="Index"
					root={{
						id: "top",
						keys: [10],
						children: [
							{ id: "left", keys: [3] },
							{ id: "right", keys: [12] },
						],
					}}
				/>
				<FigScope scheme="light">
					<span id="inner" data-ref="bar">
						Another scope
					</span>
				</FigScope>
			</FigScope>
			<Pair scheme={scheme} />
			<span id="outside" data-ref="bar">
				Outside
			</span>
		</>
	);
}

const box = document.getElementById("app");
if (box) {
	render(<App />, box);
}
