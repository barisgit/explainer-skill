import { afterAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import type { Cdp } from "../skills/explainer/src/cdp.ts";
import { act, FRAMES, inPage, load, packedMdx, packMdx, runCli, scratch } from "./support.ts";

const dir = scratch();
const LOOKS = new URL("../skills/explainer/kit/looks", import.meta.url).pathname;
afterAll(dir.cleanup);

/** A carrier's kind decides whether the modulation index and the envelope apply; as a client module, or run by pack. */
const model = (client: boolean) => `${client ? '"use client";\n' : ""}
export const signal = (kind: string, m: number, env: boolean) => ({
	readout: kind === "am" ? \`index \${m}, envelope \${env}\` : "no carrier",
	disabled: kind === "am" ? [] : ["m", "env"],
});
`;

const PAGE = (module: string) => `import { Explore } from "kit";
import { signal } from "./${module}";

# Carrier

<fieldset data-reply aria-label="Signal">
<Explore id="fig" label="Signal" controls={[
	{ id: "kind", label: "Kind", choice: { am: "AM", dsb: "DSB-SC" } },
	{ id: "m", label: "Index", range: [0, 1.5, 0.1], value: 0.5 },
	{ id: "env", label: "Envelope", toggle: true },
]} frame={signal} />
</fieldset>

<button type="button" id="after">After</button>
`;

const STATE = `({
	readout: document.querySelector("#fig > [data-readout]").textContent,
	off: ["kind-0", "kind-1", "m", "env"].filter((id) => document.getElementById(id).disabled),
	m: document.getElementById("m").value,
	env: document.getElementById("env").checked,
})`;

const ON = { readout: "index 1.2, envelope true", off: [], m: "1.2", env: true };
const OFF = { readout: "no carrier", off: ["m", "env"], m: "1.2", env: true };

const pick = (kind: 0 | 1) => `document.getElementById("kind-${kind}").click()`;
const slide = `(() => { const m = document.getElementById("m"); m.value = "1.2"; m.dispatchEvent(new Event("input", { bubbles: true })); document.getElementById("env").click(); })()`;

/** Presses a key on the focused element, as a reader does. */
async function press(cdp: Cdp, key: string, keyCode: number) {
	for (const type of ["rawKeyDown", "keyUp"]) {
		await cdp.send("Input.dispatchKeyEvent", {
			type,
			key,
			code: key,
			windowsVirtualKeyCode: keyCode,
		});
	}
	await cdp.evaluate(`${FRAMES}.then(() => ${FRAMES})`, true);
}

/** Clicks the middle of the element `id` with the mouse. */
async function clickAt(cdp: Cdp, id: string) {
	const point = await cdp.evaluate<{ x: number; y: number }>(`(() => {
		const el = document.getElementById("${id}");
		el.scrollIntoView({ block: "center" });
		const box = el.getBoundingClientRect();
		return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	})()`);
	for (const type of ["mousePressed", "mouseReleased"]) {
		await cdp.send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
	}
	await cdp.evaluate(FRAMES, true);
}

/** The pack's exit code and message for an Explore with controls a (three texts) and b (a toggle) and `frame`. */
async function failure(name: string, frame: string) {
	const { result } = await packMdx(
		dir,
		name,
		`import { Explore } from "kit";

# Fails

<Explore label="x" controls={[{ id: "a", label: "A", choice: ["p", "q", "r"] }, { id: "b", label: "B", toggle: true }]} frame={${frame}} />
`,
	);
	return [result.code, result.stderr.trim()];
}

describe("a frame's disabled controls (#283)", () => {
	test.each([
		["computed in the browser", true],
		["computed in pack", false],
	])(
		"are out of reach, keep their value across a switch and a reload, and leave the reply, %s",
		async (_, client) => {
			const name = client ? "live" : "packed";
			const output = await packedMdx(dir, name, PAGE(`${name}-model.ts`), {
				[`${name}-model.ts`]: model(client),
			});
			await inPage(output, async (cdp) => {
				expect(await act(cdp, slide, STATE)).toEqual(ON);
				expect(await cdp.evaluate<string>("ReplyNotes.markdown()")).toContain("Signal: 1.2");
				expect(await act(cdp, pick(1), STATE)).toEqual(OFF);

				// Neither the mouse nor Tab reaches them: Tab goes from the choice to what follows the figure.
				await clickAt(cdp, "m");
				await clickAt(cdp, "env");
				expect(await cdp.evaluate(STATE)).toEqual(OFF);
				await cdp.evaluate(`document.getElementById("kind-1").focus()`);
				const passed: string[] = [];
				for (let i = 0; i < 4 && passed.at(-1) !== "after"; i++) {
					await press(cdp, "Tab", 9);
					passed.push(await cdp.evaluate<string>("document.activeElement.id"));
				}
				expect(passed).toContain("after");
				expect(passed).not.toContain("m");
				expect(passed).not.toContain("env");

				const reply = await cdp.evaluate<string>("ReplyNotes.markdown()");
				expect(reply).toContain("Kind: DSB-SC");
				expect(reply).not.toContain("Signal: 1.2");
				expect(reply).not.toContain("Signal: on");

				await load(cdp);
				expect(await cdp.evaluate(STATE)).toEqual(OFF);
				expect(await act(cdp, pick(0), STATE)).toEqual(ON);
			});
		},
		60_000,
	);

	test("a toggle goes the slider's grey, checked or not, in every look and both schemes", async () => {
		const looks = ["neutral", ...readdirSync(LOOKS).map((file) => file.replace(".css", ""))];
		/** How the toggle's box differs from the grey of the slider's fill, per scheme: its edge, its fill when checked, its opacity. */
		const box = `["light", "dark"].map((scheme) => {
			document.documentElement.dataset.scheme = scheme;
			const [slider, toggle] = ["m", "env"].map((id) => document.getElementById(id));
			toggle.style.transition = "none";
			const probe = slider.parentElement.appendChild(document.createElement("i"));
			probe.style.background = getComputedStyle(slider).getPropertyValue("--_fill");
			const grey = getComputedStyle(probe).backgroundColor;
			const { borderTopColor: edge, backgroundColor: fill, opacity } = getComputedStyle(toggle);
			toggle.checked = false;
			const off = getComputedStyle(toggle).borderTopColor;
			toggle.checked = true;
			return [edge, fill, off].map((colour) => colour === grey ? "grey" : colour).concat(opacity).join(" ");
		})`;
		for (const look of looks) {
			const output = await packedMdx(
				dir,
				`grey-${look}`,
				`${look === "neutral" ? "" : `---\nlook: ${look}\n---\n\n`}import { Explore } from "kit";

# Grey

<Explore label="Signal" controls={[{ id: "kind", label: "Kind", choice: ["AM", "DSB"], value: "DSB" }, { id: "m", label: "Index", range: [0, 1, 0.1], value: 0.5 }, { id: "env", label: "Envelope", toggle: true, value: true }]}
	frame={(kind, m, env) => ({ readout: \`\${kind} \${m} \${env}\`, disabled: kind === "AM" ? [] : ["m", "env"] })} />
`,
			);
			const seen = await inPage(output, (cdp) => cdp.evaluate(box));
			expect([look, seen]).toEqual([look, Array(2).fill("grey grey grey 1")]);
		}
	}, 60_000);

	test("the starting frame's are disabled in the file, and check --do set: says a reader cannot move one", async () => {
		const output = await packedMdx(
			dir,
			"start",
			`import { Explore } from "kit";

# Start

<Explore id="fig" label="Signal" controls={[{ id: "kind", label: "Kind", choice: ["DSB", "AM"] }, { id: "m", label: "Index", range: [0, 1, 0.5] }]}
	frame={(kind, m) => ({ readout: \`\${kind} \${m}\`, disabled: kind === "AM" ? [] : ["m"] })} />
`,
		);
		expect(await Bun.file(output).text()).toMatch(/<input type="range" id="m"[^>]* disabled/);
		const checked = await runCli(["check", output, "--quick", "--do", "set:#m=1"]);
		expect(checked.stdout).toContain("set:#m=1: input#m is disabled, so a reader cannot set it");
		expect(checked.code).toBe(1);
	}, 30_000);
});

describe("a frame's disabled controls that pack refuses (#283)", () => {
	test("a name no control has, no list, a frame with every control off and a control switching itself off fail the pack", async () => {
		expect(
			await failure("unknown", `(a) => ({ readout: a, disabled: a === "q" ? ["c"] : [] })`),
		).toEqual([
			1,
			expect.stringContaining(
				`<Explore> frame("q", false).disabled names "c", but the controls are "a", "b"`,
			),
		]);
		expect(await failure("string", `(a) => ({ readout: a, disabled: "b" })`)).toEqual([
			1,
			expect.stringContaining(`.disabled is not a list of control ids: return disabled: ["a"]`),
		]);
		expect(
			await failure("every", `(a) => ({ readout: a, disabled: a === "r" ? ["a", "b"] : [] })`),
		).toEqual([
			1,
			expect.stringContaining(`frame("r", false) disables every control, so the reader could not`),
		]);
		expect(
			await failure("itself", `(a) => ({ readout: a, disabled: a === "r" ? ["a"] : [] })`),
		).toEqual([
			1,
			expect.stringContaining(
				`frame("r", false) disables "a" but frame("p", false) does not, so its own value would switch it off with no way back`,
			),
		]);
	}, 30_000);

	test("two controls that switch each other off, both on at the start, fail the pack; one of them on is fine", async () => {
		const page = (b: boolean) => `import { Explore } from "kit";

# Both

<Explore controls={[{ id: "a", label: "A", toggle: true, value: true }, { id: "b", label: "B", toggle: true, value: ${b} }, { id: "c", label: "C", toggle: true }]}
	frame={(a, b, c) => ({ readout: [a, b, c].join(), disabled: [...(b ? ["a"] : []), ...(a ? ["b"] : [])] })} />
`;
		const both = await packMdx(dir, "both", page(true));
		expect(both.result.code).toBe(1);
		expect(both.result.stderr).toContain(
			`<Explore> starts with "a" disabled and no control that brings it back`,
		);
		await packedMdx(dir, "either", page(false));
	}, 30_000);

	/** Three sliders of 101 values, over a client frame that switches the first off by its own value while c is below `limit`. */
	const wide = (name: string, limit: number) =>
		packMdx(
			dir,
			name,
			`import { Explore } from "kit";
import { ${name} } from "./${name}.ts";

# Wide

<Explore id="fig" label="x" controls={[${["a", "b", "c"].map((id) => `{ id: "${id}", label: "${id}", range: [0, 100, 1] }`).join()}]} frame={${name}} />
`,
			{
				[`${name}.ts`]: `"use client";
export const ${name} = (a: number, b: number, c: number) => ({ readout: [a, b, c].join(), disabled: a > 70 && c < ${limit} ? ["a"] : [] });
`,
			},
		);

	test("a client frame with too many combinations to try fails too, and one the sample misses leaves the reader the way back", async () => {
		const { result } = await wide("often", 20);
		expect(result.code).toBe(1);
		expect(result.stderr).toMatch(
			/frame\(\d+, \d+, \d+\) disables "a" but frame\(\d+, \d+, \d+\) does/,
		);
		const missed = await wide("rarely", 1);
		expect(missed.result.code).toBe(0);
		await inPage(missed.output, async (cdp) => {
			const move = `(() => { const a = document.getElementById("a"); a.value = "80"; a.dispatchEvent(new Event("input", { bubbles: true })); })()`;
			const state = `[document.querySelector("#fig > [data-readout]").textContent, document.getElementById("a").disabled]`;
			expect(await act(cdp, move, state)).toEqual(["80,0,0", false]);
		});
	}, 30_000);
});

describe("shared controls a figure does not use (#283)", () => {
	const SHARED = `import { Controls, Explore } from "kit";

# Shared

<Controls id="set" controls={[{ id: "kind", label: "Kind", choice: ["AM", "DSB"] }, { id: "m", label: "Index", range: [0, 1, 0.5], value: 0.5 }]} />

## Time

<Explore id="time" use="set" label="Time" frame={(kind, m) => ({ readout: \`time \${kind} \${m}\`, disabled: kind === "AM" ? [] : ["m"] })} />

## Power

<Explore id="power" use="set" label="Power" base={{ disabled: ["m"] }} frame={(kind) => ({ readout: \`power \${kind}\` })} />
`;
	const SAYS = `({ off: document.getElementById("m").disabled, says: ["time", "power"].map((id) => document.querySelector("#" + id + " .controls-state").textContent) })`;

	test("a control is off once no figure uses it, and each figure's line names what that figure uses", async () => {
		const output = await packedMdx(dir, "shared", SHARED);
		await inPage(output, async (cdp) => {
			const am = { off: false, says: ["AM Index 0.5", "AM"] };
			const dsb = { off: true, says: ["DSB", "DSB"] };
			expect(await cdp.evaluate(SAYS)).toEqual(am);
			expect(await act(cdp, pick(1), SAYS)).toEqual(dsb);
			await load(cdp);
			expect(await cdp.evaluate(SAYS)).toEqual(dsb);
			expect(await act(cdp, pick(0), SAYS)).toEqual(am);
		});
	}, 30_000);
});

/** Packs a page of `body` under a shared set of a choice, kind, and toggles a and b, both on; returns its exit code and message. */
async function sharedPack(name: string, body: string, kind = "AM") {
	const { result, output } = await packMdx(
		dir,
		name,
		`import { Controls, Explore } from "kit";

# Set

<Controls id="set" controls={[{ id: "kind", label: "Kind", choice: ["AM", "DSB"], value: "${kind}" }, { id: "a", label: "Solar", toggle: true, value: true }, { id: "b", label: "Wind", toggle: true, value: true }]} />

${body}
`,
	);
	return { output, says: [result.code, result.stderr.trim()] };
}

/** An Explore that follows the shared set, whose frame disables `disabled`, an expression over kind, a and b. */
const follower = (id: string, disabled: string) =>
	`<Explore id="${id}" use="set" frame={(kind, a, b) => ({ readout: "${id} " + kind, disabled: ${disabled} })} />`;

describe("a shared set is judged by what every figure that follows it disables", () => {
	const BOTH_OFF = `[...(b ? ["a"] : []), ...(a ? ["b"] : [])]`;
	const ALL_IN_DSB = `kind === "DSB" ? ["kind", "a", "b"] : []`;
	const by = `<Controls id="set">, by what all its figures disable:`;

	test("controls that stay dead, a combination with none left and one its own value switches off fail the pack when every figure says so", async () => {
		const { says: dead } = await sharedPack("dead", follower("one", BOTH_OFF));
		expect(dead).toEqual([
			1,
			expect.stringContaining(`${by} starts with "a" disabled and no control that brings it back`),
		]);
		const { says: none } = await sharedPack(
			"none",
			`${follower("one", ALL_IN_DSB)}\n\n${follower("two", ALL_IN_DSB)}`,
		);
		expect(none).toEqual([
			1,
			expect.stringContaining(`${by} frame("DSB", false, false) disables every control`),
		]);
		const { says: itself } = await sharedPack(
			"self",
			`${follower("one", `a ? ["a", "b"] : []`)}\n\n${follower("two", `["a"]`)}`,
		);
		expect(itself).toEqual([
			1,
			expect.stringContaining(
				`${by} frame("AM", true, false) disables "a" but frame("AM", false, false) does not`,
			),
		]);
	}, 30_000);

	test("another figure that uses a control keeps it on, and a figure none applies to shows no line of values", async () => {
		const { says, output } = await sharedPack(
			"kept",
			`${follower("one", ALL_IN_DSB)}\n\n${follower("two", BOTH_OFF)}\n\n${follower("three", `["b"]`)}`,
			"DSB",
		);
		expect(says[0]).toBe(0);
		await inPage(output, async (cdp) => {
			const state = `({ off: ["kind-0", "a", "b"].filter((id) => document.getElementById(id).disabled), lines: ["one", "two", "three"].map((id) => document.querySelector("#" + id + " .controls-state")?.textContent ?? "") })`;
			expect(await cdp.evaluate(state)).toEqual({
				off: ["b"],
				lines: ["", "DSB", "DSB Solar"],
			});
			expect(await act(cdp, pick(0), state)).toEqual({
				off: [],
				lines: ["AM Solar Wind", "AM", "AM Solar"],
			});
		});
	}, 30_000);

	test("a record of a filled View is judged on its own, naming the record", async () => {
		const { result } = await packMdx(
			dir,
			"record",
			`import { View } from "kit";
import { Item } from "./item.tsx";

# Records

<View name="item" param="id" records={[{ id: "p1", on: false }, { id: "p2", on: true }]} render={Item} />
`,
			{
				"item.tsx": `"use client";
import { Controls, Explore } from "kit";
export const Item = ({ record }: { record: { id: string; on: boolean } }) => (
	<>
		<h1>Item</h1>
		<Controls id="set" controls={[{ id: "a", label: "Solar", toggle: true, value: true }, { id: "b", label: "Wind", toggle: true, value: record.on }, { id: "c", label: "Night", toggle: true }]} />
		<Explore use="set" frame={(a: boolean, b: boolean) => ({ readout: "x", disabled: [...(b ? ["a"] : []), ...(a ? ["b"] : [])] })} />
	</>
);
`,
			},
		);
		expect(result.code).toBe(1);
		expect(result.stderr).toContain(
			`threw for #item/p2: ${by} starts with "a" disabled and no control that brings it back`,
		);
	}, 30_000);
});

test("an axis choice that does not apply picks no column, by click or hover, and leaves the plot where it was (#283)", async () => {
	const output = await packedMdx(
		dir,
		"axis",
		`import { Explore } from "kit";

# Months

<Explore id="fig" label="Energy" controls={[{ id: "view", label: "Look at", choice: ["One month", "The year"] }, { id: "mon", label: "Month", choice: ["Jan", "Feb", "Mar"], value: "Feb", axis: true }]}
	frame={(view, mon) => ({
		readout: view === "One month" ? mon : "The year",
		disabled: view === "One month" ? [] : ["mon"],
		plot: { categories: ["Jan", "Feb", "Mar"], series: [{ name: "Made", type: "bar", data: [2, 4, 7] }, { name: "Used", type: "bar", data: [9, 6, 3] }] },
	})} />
`,
	);
	const state = `(() => {
		const fig = document.getElementById("fig");
		const area = fig.querySelector(".plot-area").getBoundingClientRect();
		return {
			readout: fig.querySelector("[data-readout]").textContent,
			picked: fig.querySelector(".plot-strip input:checked").value,
			off: [...fig.querySelectorAll(".plot-strip input")].every((input) => input.disabled),
			framed: fig.querySelectorAll("svg rect.picked").length,
			top: Math.round(area.top + scrollY),
			height: Math.round(area.height),
		};
	})()`;
	/** Moves the mouse over the last column, clicks it, and gives the state while it is there. */
	const clickLast = async (cdp: Cdp) => {
		const point = await cdp.evaluate<{ x: number; y: number }>(`(() => {
			const bar = [...document.querySelectorAll("#fig svg rect.bar")].at(-1);
			bar.scrollIntoView({ block: "center" });
			const box = bar.getBoundingClientRect();
			return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
		})()`);
		await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
		await cdp.evaluate(FRAMES, true);
		const hovered = await cdp.evaluate<{ framed: number }>(state);
		for (const type of ["mousePressed", "mouseReleased"]) {
			await cdp.send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
		}
		await cdp.evaluate(FRAMES, true);
		return [hovered, await cdp.evaluate(state)];
	};
	await inPage(output, async (cdp) => {
		const month = await cdp.evaluate<Record<string, unknown>>(state);
		expect(month).toMatchObject({ readout: "Feb", picked: "Feb", off: false, framed: 1 });
		const year = { ...month, readout: "The year", off: true, framed: 0 };
		expect(await act(cdp, `document.getElementById("view-1").click()`, state)).toEqual(year);
		expect(await clickLast(cdp)).toEqual([year, year]);
		await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
		expect(await act(cdp, `document.getElementById("view-0").click()`, state)).toEqual(month);
		expect((await clickLast(cdp)).at(-1)).toMatchObject({ readout: "Mar", picked: "Mar" });
	});
}, 30_000);
