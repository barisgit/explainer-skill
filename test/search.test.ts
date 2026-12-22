import { afterAll, describe, expect, test } from "bun:test";
import type { Cdp } from "../skills/explainer/src/cdp.ts";
import { recordTexts } from "../skills/explainer/src/mdx/record-text.ts";
import { act, inPage, kitScriptsIn, packedMdx, scratch, until } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const WORDS = "Words in the reading column. ".repeat(200);

/** A handover in two tabs, a View and records the browser draws, with something to find in each place a reader cannot see. */
const page = (front: string) => `---
${front}
---
import { Question, Recall, Records, Stepper, Term, View } from "kit";
import "./page.css";
import { Station } from "./station.tsx";
import stations from "./stations.json";

export const stationList = {
	data: stations,
	idField: "id",
	fields: { id: { label: "Id", kind: "text" }, name: { label: "Station", kind: "text" } },
	columns: ["name", "id"],
	link: "station",
};
export const spares = {
	data: [{ id: "a", part: "Coupling", shelf: "Top" }, { id: "b", part: "Impeller", shelf: "Low" }],
	idField: "id",
	fields: { id: { label: "Id", kind: "text" }, part: { label: "Part", kind: "text" }, shelf: { label: "Shelf", kind: "text" } },
	columns: ["part"],
	groupBy: ["shelf"],
	views: ["tree", "table"],
};

# Pump station handover

The lede names the shift.

## Pumps

The duty pump runs first. [Motor](#motor)

${WORDS} Pelican.

### Seals

A <Term recall="gland">gland</Term> leaks before it fails.

<Recall id="gland">The packing around a shaft.</Recall>

<details>
<summary>Spare parts</summary>
<details>
<summary>Bearings</summary>

Order the ceramic bearing a week ahead.

</details>
</details>

<button type="button">Hidden control label</button>

<p className="only-print">A quokka on paper.</p>

\`\`\`text
${"one long line ".repeat(30)}sandpiper
\`\`\`

${WORDS}

<h2 data-nav="Power">Where the current comes from</h2>

${WORDS}

\`\`\`mermaid
flowchart LR
  grid[Grid feed] -->|by cable| breaker[Main breaker] --> drive[Frequency drive] --> pump[Duty pump] --> main[Rising main] --> tower[Water tower]
\`\`\`

| Cable | Rating |
|---|---|
| Čakovec feeder | 63 A |
| Duty pump | 32 A |

<Question name="trip" legend="What trips first?" options={["Fuse", "Relay"]} answer="Relay">The thermal explanation stays hidden.</Question>

<Stepper captions={["Close the isolator.", "Check the phase rotation."]}>
<p data-step="1">One</p><p data-step="2">A tachometer</p><p>Three</p>
</Stepper>

${WORDS}

<Records id="stations" {...stationList} />

<View name="motor" back="Handover">

# Motor

The view's lede.

${WORDS}

## Winding

<details>
<summary>Test sheet</summary>

Insulation reads 200 megohms.

</details>

<Records id="spares" {...spares} />

${WORDS}

</View>

<View name="station" records={stations} render={Station} back="Handover" />
`;
const PHOTO = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
const FILES = {
	"page.css": "@media screen { .only-print { display: none } }",
	"stations.json": JSON.stringify([
		{ id: "n1", name: "North well", remarks: "The hatch sticks in frost.", photo: PHOTO },
		{ id: "s2", name: "South well", remarks: "Bring the long ladder.", photo: PHOTO },
	]),
	"station.tsx": `"use client";
import { Question } from "kit";
interface Props {
	record: { id: string; name: string; remarks: string; photo: string };
}
export function Station({ record: { id, name, remarks, photo } }: Props) {
	return <>
		<h1>{name}</h1><img src={photo} alt="" />
		<Question name={\`valve-\${id}\`} legend="Which valve first?" options={["Inlet", "Outlet"]} answer="Outlet">The upstream explanation.</Question>
		<div style="block-size: 2000px" />
		<details><summary>Remarks</summary><p>{remarks}</p></details>
	</>;
}
`,
};
/** Names and signs a reader types otherwise than the page prints them. */
const NAMES = `import { View } from "kit";

# Lock at $\\frac{H_1+H_2}{2}$ m[^1]

The pump doesn’t start, a “cold” one at −5 V.

<div id="explainer-search">How to look things up.</div>

The CO₂ ﬁnal over 40 m², Straße, Łódź, Đakovo.

${"巡检记录".repeat(60)}轴承温度${"通知工程师".repeat(60)}

[North](#unit/north), [South](#unit/south), [A shape](#shape/a%3Fb), [Gearbox](#drive)

[^1]: The mean of two levels.

<View name="unit" param="north">

# Data sheet

</View>

<View name="unit" param="south">

# Data sheet

</View>

<View name="shape" param="a?b">

A narwhal.

</View>

<View name="drive">

# Drive

</View>
`;
/** Whether the list of STORES shows as a table. */
const TABLE = `Boolean(document.querySelector("#parts tbody tr"))`;
/** A text before the first chapter, and a list whose view the hash holds. */
const STORES = `---
navigation: sidebar
---
import { Records, View } from "kit";

export const parts = {
	data: [{ id: "a", part: "Coupling", shelf: "Top" }, { id: "b", part: "Impeller", shelf: "Low" }],
	idField: "id",
	fields: { id: { label: "Id", kind: "text" }, part: { label: "Part", kind: "text" }, shelf: { label: "Shelf", kind: "text" } },
	columns: ["part"],
	groupBy: ["shelf"],
	views: ["tree", "table"],
};

# Stores

The lede names the keeper.

## Crane

The crane needs a permit.

## Parts

<Records id="parts" {...parts} />

[Rules](#rules)

<View name="rules">

# Rules

</View>
`;
test("a record's heading is found, and named, as the page's headings are", async () => {
	const half = "<math><mfrac><mi>a</mi><mi>b</mi></mfrac></math>";
	const record = `<h1>Ratio ${half}</h1><p>Rent &amp; food</p><h2>In<br>brief</h2>`;
	expect(await recordTexts([{ place: "#unit/n1", record }])).toEqual({
		"unit/n1": [["Ratio a/b", 1], ["Rent & food"], ["In brief", 2]],
	});
});

const packed = new Map<string, Promise<string>>();
/** The page, packed once per navigation. */
function handover(navigation: string) {
	const made =
		packed.get(navigation) ?? packedMdx(dir, navigation, page(`navigation: ${navigation}`), FILES);
	packed.set(navigation, made);
	return made;
}

const DIALOG = `document.querySelector("dialog.page-search")`;
const FIELD = `${DIALOG}.querySelector("input")`;
const BUTTON = `document.querySelector(".reader-bar > .reader-search")`;

/** Presses a key as a keyboard does; `modifiers` as DevTools counts them (1 Alt, 2 Ctrl, 4 Meta, 8 Shift), `code` the key's place. */
async function press(cdp: Cdp, key: string, modifiers = 0, code = "") {
	const codes: Record<string, number> = {
		Enter: 13,
		Escape: 27,
		ArrowUp: 38,
		ArrowDown: 40,
		k: 75,
	};
	const event = { key, code, modifiers, windowsVirtualKeyCode: codes[key] ?? 0 };
	await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...event });
	await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
}

/** Opens search, types `query` and reads the list: one line per result, its place, section and text. */
const search = (cdp: Cdp, query: string) =>
	cdp.evaluate<string[]>(`(() => {
		if (!${DIALOG}.open) ${BUTTON}.click();
		const field = ${FIELD};
		field.value = ${JSON.stringify(query)};
		field.dispatchEvent(new Event("input", { bubbles: true }));
		return [...${DIALOG}.querySelectorAll("[role=option]")].map((option) => [
			option.closest("[role=group]")?.getAttribute("aria-label"),
			option.querySelector(".search-section")?.textContent,
			option.querySelector(".search-text").textContent.trim(),
		].filter(Boolean).join(" > "));
	})()`);

/** What the list marks in the texts found. */
const FOUND = `[...${DIALOG}.querySelectorAll(".search-text mark")].map((mark) => mark.textContent)`;

/** What the page marks, and whether the first of it is in the window, clear of the reader bar and not faded as a later step is. */
const MARKED = `(() => {
	const ranges = [...(CSS.highlights.get("explainer-search") ?? [])];
	const box = ranges[0]?.getBoundingClientRect();
	const bar = document.querySelector(".reader-bar");
	const under = getComputedStyle(bar).position === "sticky" ? bar.getBoundingClientRect().bottom : 0;
	const seen = box?.height && box.top >= under && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth;
	const part = ranges[0]?.startContainer.parentElement.closest("[data-step]");
	return { words: ranges.map(String), seen: Boolean(seen && (!part || getComputedStyle(part).opacity === "1")) };
})()`;

test("search comes with a rail, tabs or Views, and no other page carries a byte of it", async () => {
	const has = async (name: string, source: string) =>
		kitScriptsIn(await packedMdx(dir, name, source)).includes("search");
	const text =
		"# Plan\n\n## One\n\nText.\n\n<details><summary>More</summary>Folded.</details>\n\n## Two\n\nText.\n";
	const plain = await packedMdx(dir, "short", text);
	expect(kitScriptsIn(plain)).not.toContain("search");
	expect(await Bun.file(plain).text()).not.toMatch(/search\.css|page-search|reader-search/);
	expect(await has("rail", `---\nnavigation: sidebar\n---\n${text}`)).toBe(true);
	expect(await has("tabs-only", `---\nnavigation: tabs\n---\n${text}`)).toBe(true);
	const view = `import { View } from "kit";\n\n${text}\n[More](#more)\n\n<View name="more">\n\n# More\n\n</View>\n`;
	expect(await has("view", view)).toBe(true);
}, 30_000);

describe("what it finds", () => {
	test("texts in folds, other tabs, Views and records, each once and under its chapter and heading", async () => {
		await inPage(await handover("tabs"), async (cdp) => {
			expect(await search(cdp, "ceramic")).toEqual([
				"Pumps > Seals > Order the ceramic bearing a week ahead.",
			]);
			expect(await search(cdp, "megohms")).toEqual([
				"Motor > Winding > Insulation reads 200 megohms.",
			]);
			expect(await search(cdp, "ladder")).toEqual(["South well > Bring the long ladder."]);
			expect(await search(cdp, "rotation")).toEqual(["Power > Check the phase rotation."]);
			expect(await search(cdp, "packing")).toEqual(["Pumps > Seals > The packing around a shaft."]);
			// A diagram's node, not again from its copy for phones.
			expect(await search(cdp, "breaker")).toEqual(["Power > Main breaker"]);
			expect(await search(cdp, "trips")).toEqual(["Power > What trips first?"]);
		});
	}, 30_000);

	test("every word in any order, whatever the case and diacritics, or in the headings over it", async () => {
		await inPage(await handover("tabs"), async (cdp) => {
			for (const query of ["feeder cakovec", "ČAKOVEC 63", "c\u030cakov"]) {
				expect([query, await search(cdp, query)]).toEqual([query, ["Power > Čakovec feeder 63 A"]]);
			}
			expect(await cdp.evaluate(`${DIALOG}.querySelector("mark").textContent`)).toBe("Čakov");
			expect(await search(cdp, "winding insulation")).toEqual([
				"Motor > Winding > Insulation reads 200 megohms.",
			]);
			expect(await search(cdp, "ceramic ladder")).toEqual([]);
			expect(await cdp.evaluate(`${DIALOG}.querySelector("[role=status]").textContent`)).toBe(
				"No matches",
			);
		});
	}, 30_000);

	test("headings and view names before texts, earlier before later; a name in the navigation or a link counts", async () => {
		await inPage(await handover("tabs"), async (cdp) => {
			expect(await search(cdp, "pump")).toEqual([
				"Pump station handover > Pump station handover",
				"Pumps > Pumps",
				"Pumps > The duty pump runs first. Motor",
				"Power > Duty pump",
				"Power > Duty pump 32 A",
			]);
			expect((await search(cdp, "motor"))[0]).toBe("Motor > Motor");
			expect(await search(cdp, "power")).toEqual(["Power > Where the current comes from"]);
			// The record's name, its row in the list, and not its data again.
			expect(await search(cdp, "north well")).toEqual([
				"North well > North well",
				"Power > North well n1",
			]);
		});
	}, 30_000);

	test("signs and letters as a keyboard types them, in an excerpt that holds them", async () => {
		await inPage(await packedMdx(dir, "names", NAMES), async (cdp) => {
			for (const [query, found] of [
				["doesn't", ["doesn’t"]],
				['"cold"', ["“cold”"]],
				["-5", ["−5"]],
				["co2", ["CO₂"]],
				["final", ["ﬁnal"]],
				["40 m2", ["40", "m²"]],
				["strasse", ["Straße"]],
				["lodz dakovo", ["Łódź", "Đakovo"]],
				["轴承", ["轴承"]],
			] as const) {
				await search(cdp, query);
				expect([query, await cdp.evaluate(FOUND)]).toEqual([query, found]);
			}
		});
	}, 30_000);

	test("the page by its title, a view by every link to it, and two views of one heading apart", async () => {
		await inPage(await packedMdx(dir, "names", NAMES), async (cdp) => {
			const title = await cdp.evaluate<string>("document.title");
			expect(title).toBe("Lock at (H_1+H_2)/2 m");
			expect(await search(cdp, "lock")).toEqual([`${title} > ${title}`]);
			expect(await search(cdp, "narwhal")).toEqual(["A shape > A narwhal."]);
			expect((await search(cdp, "gearbox"))[0]).toBe("Drive > Drive");
			expect(await search(cdp, "data sheet")).toEqual([
				"Data sheet (North) > Data sheet (North)",
				"Data sheet (South) > Data sheet (South)",
			]);
		});
	}, 30_000);

	test("not controls, navigation, answers, a record's raw values, or what the page hides or gives only to screen readers", async () => {
		await inPage(await handover("tabs"), async (cdp) => {
			for (const query of [
				"hidden control",
				"thermal explanation",
				"Handover Motor back",
				"Wrong",
				"Notes",
				"Scrubber",
				"quokka",
				"upstream explanation",
				"R0lGOD",
			]) {
				expect([query, await search(cdp, query)]).toEqual([query, []]);
			}
		});
	}, 30_000);
});

type Place = { query: string; words: string[]; shows: string; focus?: string | undefined };

/** Goes to a result from the middle of the page and back, and expects it shown, marked, focused and undone. */
async function visit(cdp: Cdp, { query, words, shows, focus }: Place) {
	const shown = `(document.querySelector(".view.active h1") ?? document.querySelector(".chapter-tabs [aria-selected=true]"))?.textContent ?? ""`;
	await act(cdp, "scrollTo(0, 700)", "0");
	const before = await cdp.evaluate<string>(`String([scrollY, ${shown}])`);
	await search(cdp, query);
	await press(cdp, "Enter");
	await until(cdp, `!${DIALOG}.open && ${MARKED}.seen`);
	const now = await cdp.evaluate<Place & { seen: boolean }>(
		`({ query: ${JSON.stringify(query)}, ...${MARKED}, shows: ${shown}, focus: document.activeElement.tagName })`,
	);
	expect(now).toEqual({ query, words, shows, focus: focus ?? now.focus, seen: true });
	// The next key ends the marks.
	await press(cdp, "Shift", 8);
	expect(await cdp.evaluate(`CSS.highlights.has("explainer-search")`)).toBe(false);
	await act(cdp, "history.back()", "0");
	await until(cdp, `String([scrollY, ${shown}]) === ${JSON.stringify(before)}`);
	expect([query, await cdp.evaluate(`String([scrollY, ${shown}])`)]).toEqual([query, before]);
}

test("a text above the tabs, gone to from a view, keeps the tab and the list the reader left, also after a reload", async () => {
	const page = await packedMdx(dir, "stores-tabs", STORES.replace("sidebar", "tabs"));
	for (const reload of [false, true]) {
		await inPage(page, async (cdp) => {
			await act(cdp, `location.hash = "#parts?view=table"`, "0");
			expect(await until(cdp, TABLE)).toBe(true);
			await act(cdp, `document.querySelector("a[href='#rules']").click()`, "0");
			expect(await until(cdp, `document.querySelector("[data-view=rules].active")`)).toBe(true);
			if (reload) {
				await cdp.load();
			}
			await search(cdp, "keeper");
			await press(cdp, "Enter");
			expect(await act(cdp, "", `[${MARKED}.seen, location.hash, ${TABLE}]`)).toEqual([
				true,
				"#parts?view=table",
				true,
			]);
		});
	}
}, 30_000);

describe("going to a result", () => {
	const PLACES: Place[] = [
		{ query: "ceramic bearing", words: ["ceramic", "bearing"], shows: "Pumps", focus: "P" },
		{ query: "breaker", words: ["breaker"], shows: "Power", focus: "DIV" },
		{ query: "by cable", words: ["by", "cable"], shows: "Power", focus: "DIV" },
		{ query: "cakovec", words: ["Čakovec"], shows: "Power", focus: "TR" },
		{ query: "pelican", words: ["Pelican"], shows: "Pumps", focus: "P" },
		{ query: "sandpiper", words: ["sandpiper"], shows: "Pumps", focus: "SPAN" },
		{ query: "tachometer", words: ["tachometer"], shows: "Power", focus: "P" },
		{ query: "phase rotation", words: ["phase", "rotation"], shows: "Power", focus: "LI" },
		{ query: "packing", words: ["packing"], shows: "Pumps", focus: "SPAN" },
		{ query: "megohms", words: ["megohms"], shows: "Motor", focus: "P" },
		{ query: "ladder", words: ["ladder"], shows: "South well", focus: "P" },
	];
	for (const [navigation, width] of [
		["tabs", 1440],
		["tabs", 390],
		["sidebar", 1440],
		["plain", 390],
	] as const) {
		test(`opens its tab or view and its folds, in sight with the words marked, and Back returns (${navigation}, ${width})`, async () => {
			const source = await handover(navigation);
			const viewport = { width, height: 844, mobile: width < 600 };
			await inPage(
				source,
				async (cdp) => {
					for (const place of PLACES) {
						const chapter = place.shows === "Pumps" || place.shows === "Power";
						await visit(cdp, chapter && navigation !== "tabs" ? { ...place, shows: "" } : place);
					}
				},
				viewport,
			);
		}, 60_000);
	}

	test("a second result in one section is a step of its own in the history", async () => {
		await inPage(await handover("sidebar"), async (cdp) => {
			await act(cdp, "scrollTo(0, 300)", "0");
			const entries = await cdp.evaluate<number>("history.length");
			for (const query of ["leaks before", "ceramic bearing"]) {
				await search(cdp, query);
				await press(cdp, "Enter");
				await act(cdp, "", "0");
				expect(await cdp.evaluate("location.hash")).toBe("#pumps");
			}
			expect(await cdp.evaluate("history.length")).toBe(entries + 2);
			// A browser takes Back to an entry with a hash to the element it names, here the chapter; the one before has none.
			await act(cdp, "history.back()", "0");
			await until(cdp, `document.querySelector("#pumps").getBoundingClientRect().top >= 0`);
			expect(await cdp.evaluate("location.hash")).toBe("#pumps");
			await act(cdp, "history.back()", "0");
			expect(await until(cdp, `location.hash === "" && scrollY === 300`)).toBe(true);
		});
	}, 30_000);

	test("the open view keeps the state the reader set, and its own name leads to its top", async () => {
		await inPage(await handover("tabs"), async (cdp) => {
			const hash = "#motor?spares?view=table";
			await act(cdp, `location.hash = "${hash}"`, "0");
			expect(await until(cdp, `document.querySelector("#spares tbody tr")`)).toBe(true);
			await search(cdp, "coupling");
			await press(cdp, "Enter");
			expect(await until(cdp, `${MARKED}.seen`)).toBe(true);
			const now = `[location.hash, document.activeElement.tagName]`;
			expect(await cdp.evaluate(now)).toEqual([hash, "TR"]);
			await search(cdp, "motor");
			await press(cdp, "Enter");
			expect(await until(cdp, "scrollY === 0")).toBe(true);
			expect(await cdp.evaluate(now)).toEqual([hash, "H1"]);
			// The page's own listeners get the event a followed link gives.
			await cdp.evaluate(
				`addEventListener("hashchange", (e) => { window.went = [e.oldURL, e.newURL].map((url) => new URL(url).hash); })`,
			);
			await search(cdp, "south well");
			await press(cdp, "Enter");
			expect(await until(cdp, `document.activeElement.textContent === "South well"`)).toBe(true);
			expect(await cdp.evaluate("[scrollY, ...went]")).toEqual([0, hash, "#station/s2"]);
		});
	}, 30_000);

	test("a text before the first chapter leaves the list as the reader set it, from the overview and from a view", async () => {
		await inPage(await packedMdx(dir, "stores", STORES), async (cdp) => {
			await act(cdp, `location.hash = "#parts?view=table"`, "0");
			expect(await until(cdp, TABLE)).toBe(true);
			const keeper = async () => {
				await search(cdp, "keeper");
				await press(cdp, "Enter");
				return act(cdp, "", `[${MARKED}.seen, ${TABLE}]`);
			};
			await search(cdp, "permit");
			await press(cdp, "Enter");
			expect(await cdp.evaluate("location.hash")).toBe("#crane");
			expect(await keeper()).toEqual([true, true]);
			await act(cdp, `document.querySelector("a[href='#rules']").click()`, "0");
			expect(await until(cdp, `document.querySelector("[data-view=rules].active")`)).toBe(true);
			expect(await keeper()).toEqual([true, true]);
		});
	}, 30_000);

	test("a text a component has drawn anew since is gone to where it now is", async () => {
		await inPage(await handover("tabs"), async (cdp) => {
			await act(cdp, `location.hash = "power"`, "0");
			await search(cdp, "runs first");
			await cdp.evaluate(
				`(() => { const p = [...document.querySelectorAll("p")].find((el) => el.textContent.startsWith("The duty")); p.replaceWith(p.cloneNode(true)); })()`,
			);
			await press(cdp, "Enter");
			expect(await until(cdp, `${MARKED}.seen`)).toBe(true);
			expect(await cdp.evaluate("location.hash")).toBe("#pumps");
		});
	}, 30_000);
});

describe("the dialog", () => {
	test("Cmd+K or Ctrl+K opens it, the arrows move the option the field names, and Escape gives the focus back", async () => {
		await inPage(await handover("tabs"), async (cdp) => {
			const active = `(() => { const id = ${FIELD}.getAttribute("aria-activedescendant"), on = [...${DIALOG}.querySelectorAll("[aria-selected=true]")]; return on.length === 1 && on[0].id === id ? on[0].textContent : "one option is active: " + on.length; })()`;
			await cdp.evaluate(
				`document.querySelector('a[href="#motor"]').focus({ preventScroll: true })`,
			);
			for (const modifier of [2, 4]) {
				await press(cdp, "k", modifier);
				expect(await cdp.evaluate(`[${DIALOG}.open, document.activeElement === ${FIELD}]`)).toEqual(
					[true, true],
				);
				await press(cdp, "Escape");
				expect(
					await until(cdp, `!${DIALOG}.open && document.activeElement.textContent === "Motor"`),
				).toBe(true);
			}
			await press(cdp, "k", 2);
			// With no words: the page, its chapters, its views and its records.
			expect(await search(cdp, "")).toEqual([
				"Pump station handover",
				"Pumps",
				"Where the current comes from",
				"Motor",
				"North well",
				"South well",
			]);
			expect(await cdp.evaluate(active)).toBe("Pump station handover");
			await press(cdp, "ArrowUp");
			await press(cdp, "ArrowDown");
			await press(cdp, "ArrowDown");
			expect(await cdp.evaluate(active)).toBe("Where the current comes from");
			expect(
				await cdp.evaluate(
					`(() => { const f = ${FIELD}, l = document.getElementById(f.getAttribute("aria-controls")); return [f.getAttribute("role"), l.getAttribute("role"), f.getAttribute("aria-label"), l.getAttribute("aria-label")]; })()`,
				),
			).toEqual(["combobox", "listbox", "Search", "Search"]);
			// The same keys close it.
			await press(cdp, "k", 2);
			expect(await until(cdp, `!${DIALOG}.open`)).toBe(true);
			// The key itself opens it where it types another alphabet's letter, not where it types another Latin one.
			await press(cdp, "t", 2, "KeyK");
			expect(await cdp.evaluate(`${DIALOG}.open`)).toBe(false);
			await press(cdp, "л", 2, "KeyK");
			expect(await cdp.evaluate(`${DIALOG}.open`)).toBe(true);
		});
	}, 30_000);

	test("a press in the list leaves the keys with the field, and what is typed there is not kept", async () => {
		await inPage(await handover("tabs"), async (cdp) => {
			await search(cdp, "ceramic");
			const at = await cdp.evaluate<{ x: number; y: number }>(
				`(() => { const { x, y } = ${DIALOG}.querySelector(".search-place").getBoundingClientRect(); return { x: x + 5, y: y + 5 }; })()`,
			);
			for (const type of ["mousePressed", "mouseReleased"]) {
				await cdp.send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
			}
			expect(await cdp.evaluate(`document.activeElement === ${FIELD}`)).toBe(true);
			expect(await cdp.evaluate("JSON.stringify(localStorage)")).not.toContain("ceramic");
			await press(cdp, "Enter");
			expect(await until(cdp, `${MARKED}.seen`)).toBe(true);
		});
	}, 30_000);

	test("the page's own handler, wherever it listens, and a text field in use keep the key", async () => {
		await inPage(await handover("tabs"), async (cdp) => {
			const pressed = async () => {
				await press(cdp, "k", 2);
				const open = await cdp.evaluate(`${DIALOG}.open`);
				await cdp.evaluate(`${DIALOG}.close()`);
				return open;
			};
			for (const target of ["document", "window"]) {
				await cdp.evaluate(
					`window.own = (e) => { if (e.key === "k") e.preventDefault(); }; ${target}.addEventListener("keydown", own)`,
				);
				expect([target, await pressed()]).toEqual([target, false]);
				await cdp.evaluate(`${target}.removeEventListener("keydown", own)`);
			}
			await cdp.evaluate(
				`document.body.insertAdjacentHTML("beforeend", '<input id="text"><input id="box" type="checkbox"><p id="rich" contenteditable>x</p>')`,
			);
			for (const [id, opens] of [
				["text", false],
				["rich", false],
				["box", true],
			] as const) {
				await cdp.evaluate(`document.getElementById("${id}").focus()`);
				expect([id, await pressed()]).toEqual([id, opens]);
			}
			await cdp.evaluate(`document.activeElement.blur()`);
			expect(await pressed()).toBe(true);
		});
	}, 30_000);
});

describe("the dialog on the page", () => {
	test("on a phone it fits what the keyboard leaves, its targets take a finger, the page behind stays, and nothing prints", async () => {
		await inPage(
			await handover("tabs"),
			async (cdp) => {
				await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
				await act(cdp, "scrollTo(0, 500)", "0");
				await search(cdp, "pump");
				const small = await cdp.evaluate(
					`[${BUTTON}, ...${DIALOG}.querySelectorAll("input, button, [role=option]")].filter((el) => { const box = el.getBoundingClientRect(); return box.height < 44 || box.width < 44; }).map((el) => el.outerHTML)`,
				);
				expect(small).toEqual([]);
				expect(
					await cdp.evaluate(`parseFloat(getComputedStyle(${FIELD}).fontSize)`),
				).toBeGreaterThanOrEqual(16);
				// An on-screen keyboard shortens the visual viewport alone.
				await cdp.evaluate(
					`Object.defineProperty(visualViewport, "height", { value: 420 }); visualViewport.dispatchEvent(new Event("resize"))`,
				);
				const box = await cdp.evaluate<{ bottom: number; left: number; right: number }>(
					`${DIALOG}.getBoundingClientRect().toJSON()`,
				);
				expect(box.bottom).toBeLessThanOrEqual(420);
				expect(box.left).toBeCloseTo(390 - box.right, 0);
				await cdp.send("Input.dispatchMouseEvent", {
					type: "mouseWheel",
					x: 200,
					y: 800,
					deltaX: 0,
					deltaY: 300,
				});
				await act(cdp, "", "0");
				expect(await cdp.evaluate("scrollY")).toBe(500);
				await cdp.send("Emulation.setEmulatedMedia", { media: "print" });
				expect(await cdp.evaluate(`[${DIALOG}.offsetWidth, ${BUTTON}.offsetWidth]`)).toEqual([
					0, 0,
				]);
			},
			{ width: 390, height: 844, mobile: true },
		);
	}, 30_000);

	test("goes to a result in a page a host shows in a srcdoc frame", async () => {
		const output = await handover("tabs");
		const html = await Bun.file(output).text();
		await inPage(output, async (cdp) => {
			const went = await cdp.evaluate(
				`new Promise((done) => {
					const frame = document.createElement("iframe");
					frame.style = "position: fixed; inset: 0; inline-size: 100%; block-size: 100%";
					frame.srcdoc = ${JSON.stringify(html).replaceAll("</", "<\\/")};
					frame.onload = () => {
						const page = frame.contentDocument;
						page.querySelector(".reader-search").click();
						const field = page.querySelector(".page-search input");
						field.value = "ceramic";
						field.dispatchEvent(new Event("input"));
						page.querySelector(".page-search [role=option]").click();
						done([page.querySelector("dialog").open, page.activeElement.textContent.trim(), frame.contentWindow.location.hash]);
					};
					document.body.append(frame);
				})`,
				true,
			);
			expect(went).toEqual([false, "Order the ceramic bearing a week ahead.", "#pumps"]);
		});
	}, 30_000);

	test("texts are texts: markup in a heading or a query is never parsed, and the page's labels are used", async () => {
		const output = await packedMdx(
			dir,
			"markup",
			'---\nnavigation: sidebar\nlabels:\n  search: Look up\n  searchCount: "Found: {total}"\n---\n\n# Tags\n\n## The `<img src=x onerror=alert(1)>` tag\n\nText.\n',
		);
		await inPage(output, async (cdp) => {
			expect(await search(cdp, "<img")).toEqual([
				"The <img src=x onerror=alert(1)> tag > The <img src=x onerror=alert(1)> tag",
			]);
			expect(await cdp.evaluate(`${DIALOG}.querySelectorAll("img").length`)).toBe(0);
			expect(
				await cdp.evaluate(
					`[${BUTTON}.textContent, ${FIELD}.placeholder, ${DIALOG}.querySelector("[role=status]").textContent]`,
				),
			).toEqual(["Look up", "Look up", "Found: 1"]);
		});
	}, 30_000);
});
