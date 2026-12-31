/** A second host app for live-components.test.ts: FigScopes inside FigScopes, and questions whose props change. */
import { FigScope, provideECharts, Question, Stepper, wireSteppers } from "@fig/core/live";
import "@fig/core/live.css";
import * as echarts from "echarts";
import { render } from "preact";
import { useState } from "preact/hooks";

const DOT = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')}`;

const Images = ({ id }: { id: string }) => (
	<p id={id}>
		<img class="light" src={DOT} alt="Light" />
		<img class="dark" src={DOT} alt="Dark" />
	</p>
);

/** Two FigScopes, one in the other, with every part the outer one could take from the inner by mistake before its own. */
function Nested({ flip }: { flip: boolean }) {
	return (
		<FigScope scheme={flip ? "light" : "dark"}>
			<Images id="outer-images" />
			<h2>Outer heading</h2>
			<section>
				<h3>Section heading</h3>
				<Question name="in-section" options={["A", "B"]} />
			</section>
			<div data-ref="queue">
				<b id="outer-word">Queue</b>
				<FigScope scheme={flip ? "dark" : "light"}>
					<Images id="inner-images" />
					<b id="inner-word">Another queue</b>
					<h3>Inner heading</h3>
					<Question name="inside" options={["A", "B"]} />
				</FigScope>
			</div>
			<Question name="top" options={["A", "B"]} />
			<section>
				<Question name="bare" options={["A", "B"]} />
			</section>
			<i id="twin" data-ref="queue">
				queue
			</i>
			<Stepper id="outer-steps" start={1} captions={["One", "Two", "Three"]}>
				<b id="outer-part" data-step="2">
					Outer
				</b>
				<FigScope>
					<Stepper id="inner-steps" start={1} captions={["A", "B"]}>
						<b id="inner-part" data-step="1">
							Inner
						</b>
					</Stepper>
				</FigScope>
				<Stepper id="plain-steps" start={1} captions={["X", "Y"]}>
					<b data-step="7">Plain</b>
				</Stepper>
				<Stepper captions={["Only"]}>
					<b id="single-part" data-step="1">
						Single
					</b>
				</Stepper>
			</Stepper>
		</FigScope>
	);
}

/** A number whose grading, and choices whose rows, the host changes. */
function Asked() {
	const [tick, setTick] = useState(0);
	const [[answer, tolerance], setVolts] = useState<[number, number]>([5, 0]);
	const [sizes, setSizes] = useState(["S", "M", "L"]);
	Object.assign(window, { setTick, setVolts, setSizes });
	return (
		<FigScope
			onAnswer={() => {
				const { nextVolts } = window as { nextVolts?: [number, number] };
				if (nextVolts) {
					setVolts(nextVolts);
				}
			}}
		>
			<p id="tick">{tick}</p>
			<Question name="volts" legend="How much?" answer={answer} tolerance={tolerance}>
				Halve it.
			</Question>
			<Question
				name="size"
				legend="Which sizes?"
				multiple
				rows={sizes.map((size) => ({ size }))}
				cols={[{ head: "Size", value: "size" }]}
			/>
		</FigScope>
	);
}

function App() {
	const [flip, setFlip] = useState(false);
	const [shown, setShown] = useState(true);
	Object.assign(window, {
		setFlip,
		setShown,
		wireSteppers,
		giveCharts: () => provideECharts(echarts as unknown as Parameters<typeof provideECharts>[0]),
	});
	return (
		<>
			{shown && <Nested flip={flip} />}
			<Asked />
			<div id="early" style={{ width: "300px", height: "200px" }} />
			<div id="later" style={{ width: "300px", height: "200px" }} />
			<div id="late" />
		</>
	);
}

const box = document.getElementById("app");
if (box) {
	render(<App />, box);
}
