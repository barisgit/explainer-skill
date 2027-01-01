import { afterAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { Cdp } from "../packages/core/src/cdp.ts";
import {
	act,
	FRAMES,
	inPage,
	load,
	onPixels,
	packedMdx,
	packMdx,
	scratch,
	WIDTHS,
} from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const SIZES = `[{ size: "5 kWh", price: 4200, back: 10 }, { size: "10 kWh", price: 7900, back: 17 }, { size: "15 kWh", price: 11200, back: 23 }, { size: "None yet", price: 0 }]`;
const COLS = `[{ head: "Size", value: "size" }, { head: "Price", value: "price", format: { currency: "EUR" } }, { head: "Paid back in", value: "back", format: { unit: "years" } }]`;
const page = (props: string) =>
	`import { Question } from "kit";\n\n# Sizes\n\n## The first 5 kWh pays back in 10 years\n\n<Question name="size" legend="Which size?" rows={${SIZES}} cols={${COLS}} ${props} />\n`;

/** Clicks the centre of the first element `selector` matches with the mouse, as a reader does. */
async function clickOn(cdp: Cdp, selector: string) {
	const { x, y } = await cdp.evaluate<{ x: number; y: number }>(`(() => {
		const el = document.querySelector(${JSON.stringify(selector)});
		el.scrollIntoView({ block: "center" });
		const r = el.getBoundingClientRect();
		return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
	})()`);
	for (const type of ["mousePressed", "mouseReleased"]) {
		await cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
	}
	await cdp.evaluate(`${FRAMES}.then(() => ${FRAMES})`, true);
}

/** Drags the mouse with the button held across the text of the first element `selector` matches, from its first to its last character. */
async function dragAcross(cdp: Cdp, selector: string) {
	const { x1, x2, y } = await cdp.evaluate<{ x1: number; x2: number; y: number }>(`(() => {
		const el = document.querySelector(${JSON.stringify(selector)});
		el.scrollIntoView({ block: "center" });
		const range = document.createRange();
		range.selectNodeContents(el);
		const r = range.getBoundingClientRect();
		return { x1: r.left + 1, x2: r.right - 1, y: r.top + r.height / 2 };
	})()`);
	const at = (type: string, x: number, buttons: number) =>
		cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1 });
	await at("mousePressed", x1, 1);
	await at("mouseMoved", (x1 + x2) / 2, 1);
	await at("mouseMoved", x2, 1);
	await at("mouseReleased", x2, 0);
	await cdp.evaluate(`${FRAMES}.then(() => ${FRAMES})`, true);
}

/** Presses a key on the focused element. */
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

const CHOSEN = `[...document.querySelectorAll("input[name=size]")].filter((i) => i.checked).map((i) => i.value).join()`;
/** A row's cell, by the row's value and the cell's column (1 is the first after the row head). */
const cell = (value: string, column: number) =>
	`tr:has(> th input[value="${value}"]) > td:nth-of-type(${column})`;

/** Reads the group as assistive technology does, clicks a cell of the 15 kWh row, arrows up, reloads, replies and prints. */
async function chooseAndReply(cdp: Cdp) {
	await cdp.send("Accessibility.enable");
	const { nodes } = await cdp.send<{
		nodes: { role?: { value: string }; name?: { value: string } }[];
	}>("Accessibility.getFullAXTree");
	const named = (role: string) =>
		nodes.filter((n) => n.role?.value === role).map((n) => n.name?.value);
	await clickOn(cdp, cell("15 kWh", 2));
	const clicked = await cdp.evaluate(CHOSEN);
	const weights = await cdp.evaluate<string>(
		`[...document.querySelectorAll("tbody th")].map((th) => getComputedStyle(th.querySelector("label")).fontWeight).join()`,
	);
	await press(cdp, "ArrowUp", 38);
	const arrowed = await cdp.evaluate(CHOSEN);
	await load(cdp);
	const reloaded = await cdp.evaluate(CHOSEN);
	const reply = await act(
		cdp,
		`document.querySelector(".reply-bar .primary").click()`,
		`document.querySelector(".reply-md").textContent.split("\\n").filter((line) => line.startsWith("- "))`,
	);
	await cdp.send("Emulation.setEmulatedMedia", { media: "print" });
	const printed = await cdp.evaluate(
		`(() => { const i = document.querySelector("input[name=size]:checked"); const s = getComputedStyle(i); return [i.checkVisibility(), s.printColorAdjust]; })()`,
	);
	return {
		groups: named("group"),
		radios: named("radio"),
		clicked,
		weights,
		arrowed,
		reloaded,
		reply,
		printed,
	};
}

/** The contrast of a chosen and of a hovered row's tone with an idle row's: below this, on black, the eye finds no row. */
const ROW_CONTRAST = 1.05;
/** How far two boxes of one translucent tint may differ, of 255. */
const ROUNDING = 1;

/** The colour a row's cell draws just inside its bottom end corner, clear of its text and its edge. */
async function tone(cdp: Cdp, selector: string): Promise<number[]> {
	const corner = await cdp.evaluate<{ x: number; y: number }>(`(() => {
		const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
		return { x: Math.round(r.right) - 6, y: Math.round(r.bottom) - 6 };
	})()`);
	return onPixels(cdp, { ...corner, width: 2, height: 2 }, "({ data }) => [...data.slice(0, 3)]");
}

const luminance = (rgb: number[]) =>
	rgb
		.map((v) => v / 255)
		.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
		.reduce((sum, c, i) => sum + c * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);

function contrast(a: number[], b: number[]) {
	const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((p, q) => p - q);
	return (high + 0.05) / (low + 0.05);
}

/** In both schemes, the 10 kWh row is chosen and the 15 kWh row hovered: each stands out from the 5 kWh row, in every cell alike. */
async function rowTones(cdp: Cdp) {
	const head = (value: string) => `tr:has(> th input[value="${value}"]) > th`;
	for (const scheme of ["light", "dark"]) {
		await cdp.send("Emulation.setEmulatedMedia", {
			features: [
				{ name: "prefers-reduced-motion", value: "reduce" },
				{ name: "prefers-color-scheme", value: scheme },
			],
		});
		const at = await cdp.evaluate<{ x: number; y: number }>(`(() => {
			const el = document.querySelector('${cell("15 kWh", 1)}');
			el.scrollIntoView({ block: "center" });
			const r = el.getBoundingClientRect();
			return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
		})()`);
		await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
		await cdp.evaluate(FRAMES, true);
		const idle = await tone(cdp, cell("5 kWh", 1));
		for (const value of ["10 kWh", "15 kWh"]) {
			const shown = await tone(cdp, cell(value, 1));
			expect(contrast(shown, idle), `${scheme} ${value}`).toBeGreaterThan(ROW_CONTRAST);
			const name = await tone(cdp, head(value));
			const apart = Math.max(...name.map((c, i) => Math.abs(c - (shown[i] ?? 0))));
			expect(apart, `${scheme} ${value}'s name`).toBeLessThanOrEqual(ROUNDING);
		}
	}
}

describe("Question over table rows", () => {
	test("each row is one option of one radio group, written in the page before any script, ids name-value", async () => {
		const output = await packedMdx(dir, "static", page('recommended="5 kWh"'));
		const html = readFileSync(output, "utf8");
		const fieldset = html.match(/<fieldset data-reply>[\s\S]*?<\/fieldset>/)?.[0] ?? "";
		expect(fieldset).toContain("<legend>Which size?</legend>");
		expect(fieldset).toContain('<table class="compare">');
		expect(fieldset.match(/<input type="radio" name="size"[^>]*\/>/g)).toEqual([
			'<input type="radio" name="size" value="5 kWh" id="size-5_20_kWh"/>',
			'<input type="radio" name="size" value="10 kWh" id="size-10_20_kWh"/>',
			'<input type="radio" name="size" value="15 kWh" id="size-15_20_kWh"/>',
			'<input type="radio" name="size" value="None yet" id="size-None_20_yet"/>',
		]);
		expect(html).not.toContain("<!--island:");
	});

	for (const viewport of WIDTHS) {
		test(`at ${viewport.width} px a click anywhere on a row chooses it, arrows move the choice, the choice shows without colour, is kept and replies`, async () => {
			const output = await packedMdx(dir, `rows-${viewport.width}`, page('recommended="5 kWh"'));
			const seen = await inPage(output, chooseAndReply, viewport);
			expect(seen.groups).toContain("Which size?");
			expect(seen.radios).toEqual(["5 kWh Recommended", "10 kWh", "15 kWh", "None yet"]);
			expect(seen.clicked).toBe("15 kWh");
			// The chosen row's name is bolder than the others, beside a filled dot: not told by colour alone.
			const [w5, w10, w15, wNone] = seen.weights.split(",").map(Number);
			expect([w5, w10, wNone].every((w) => Number(w) < Number(w15))).toBe(true);
			expect(seen.arrowed).toBe("10 kWh");
			expect(seen.reloaded).toBe("10 kWh");
			expect(seen.reply).toEqual(["- Which size? 10 kWh"]);
			expect(seen.printed).toEqual([true, "exact"]);
		}, 30_000);
	}

	test("on a phone, with the table kept whole and scrolling sideways, a click on a row's last cell still chooses it", async () => {
		const output = await packedMdx(dir, "scrolling", page(""));
		const chosen = await inPage(
			output,
			async (cdp) => {
				await cdp.evaluate(`(() => {
					const table = document.querySelector("fieldset table");
					const scroll = document.createElement("div");
					scroll.className = "scroll";
					table.classList.add("table");
					table.before(scroll);
					scroll.append(table);
					table.style.minInlineSize = "40rem";
					scroll.scrollLeft = scroll.scrollWidth;
				})()`);
				await clickOn(cdp, cell("None yet", 2));
				return cdp.evaluate(CHOSEN);
			},
			WIDTHS[1],
		);
		expect(chosen).toBe("None yet");
	}, 30_000);

	// The looks whose own tones hid the rows; the others' show them whatever the kit's rule.
	for (const look of ["neutral", "quiet"]) {
		test(`${look}: the chosen row and the one pointed at show on the page's tone, light and dark, the name cell with its row`, async () => {
			const output = await packedMdx(
				dir,
				`row-tones-${look}`,
				`${look === "neutral" ? "" : `---\nlook: ${look}\n---\n`}${page('checked="10 kWh"')}`,
			);
			for (const viewport of WIDTHS) {
				await inPage(output, (cdp) => rowTones(cdp), viewport);
			}
		}, 60_000);
	}

	test("on a phone, where a row's name wraps its Recommended mark under it, the radio stays beside the name's first line", async () => {
		const output = await packedMdx(dir, "phone-radio", page('recommended="10 kWh"'));
		const offset = await inPage(
			output,
			(cdp) =>
				cdp.evaluate<number[]>(`(() => {
				const input = document.querySelector("input[value='10 kWh']");
				const name = document.createRange();
				name.selectNodeContents(input.nextElementSibling);
				const first = name.getClientRects()[0];
				const label = input.closest("label").getBoundingClientRect();
				const box = input.getBoundingClientRect();
				return [label.height > 2 * first.height ? 1 : 0, Math.round(Math.abs(box.top + box.height / 2 - (first.top + first.height / 2)))];
			})()`),
			WIDTHS[1],
		);
		// The label wraps (the mark under the name), and the radio's middle is on the first line's.
		expect(offset[0]).toBe(1);
		expect(offset[1]).toBeLessThanOrEqual(2);
	}, 30_000);

	test("multiple, checked and a note come from Question; a link in a row stays a link", async () => {
		const output = await packedMdx(
			dir,
			"multiple",
			`import { Question } from "kit";\n\n# Sizes\n\n<Question name="size" legend="Which sizes?" rows={${SIZES}} cols={[{ head: "Size", value: "size", link: (s) => "#" + s.size.replace(" ", "") }, { head: "Price", value: "price" }]} multiple checked={["5 kWh"]} note />\n\n<p id="5kWh">Five</p>\n`,
		);
		const seen = await inPage(output, async (cdp) => {
			await clickOn(cdp, cell("15 kWh", 1));
			const chosen = await cdp.evaluate(CHOSEN);
			await clickOn(cdp, 'a[href="#5kWh"]');
			return [chosen, await cdp.evaluate("location.hash"), await cdp.evaluate(CHOSEN)];
		});
		expect(seen).toEqual(["5 kWh,15 kWh", "#5kWh", "5 kWh,15 kWh"]);
		expect(readFileSync(output, "utf8")).toContain('type="checkbox" name="size" value="5 kWh"');
	}, 30_000);
});

describe("Question over table rows at pack", () => {
	test("props the rows cannot use fail the pack, saying what to write", async () => {
		const failed = async (name: string, props: string) => {
			const { result } = await packMdx(
				dir,
				name,
				`import { Question } from "kit";\n\n# Fails\n\n<Question name="size" legend="Which size?" ${props} />\n`,
			);
			return [result.code, result.stderr.trim()];
		};
		const rows = `rows={${SIZES}}`;
		expect(await failed("both", `${rows} cols={${COLS}} options={["a"]}`)).toEqual([
			1,
			expect.stringContaining('<Question name="size"> has options and rows'),
		]);
		expect(await failed("no-cols", rows)).toEqual([
			1,
			expect.stringContaining('<Question name="size"> has rows but no cols'),
		]);
		expect(await failed("answer", `${rows} cols={${COLS}} answer="5 kWh"`)).toEqual([
			1,
			expect.stringContaining('<Question name="size"> has rows and an answer'),
		]);
		expect(
			await failed("named", `${rows} cols={[{ head: "Size", value: (s) => <b>{s.size}</b> }]}`),
		).toEqual([1, expect.stringContaining("its first column gives each row's value")]);
		expect(await failed("unknown", `${rows} cols={${COLS}} recommended="20 kWh"`)).toEqual([
			1,
			expect.stringContaining('recommends "20 kWh", which is not one of its option values'),
		]);
		expect(await failed("unchecked", `${rows} cols={${COLS}} checked="20 kWh"`)).toEqual([
			1,
			expect.stringContaining('checks "20 kWh", which is not one of its option values'),
		]);
		expect(await failed("options-unchecked", `options={["a", "b"]} checked="c"`)).toEqual([
			1,
			expect.stringContaining('checks "c", which is not one of its option values'),
		]);
		expect(
			await failed(
				"blank",
				`rows={[{ size: "5 kWh" }, { size: " " }]} cols={[{ head: "Size", value: "size" }]}`,
			),
		).toEqual([1, expect.stringContaining("has a row whose first column is empty")]);
	}, 30_000);
});

/**
 * The pixels of the element `selector` matches (a row's input, an option's dot drawn at the start of its text when `dot`, or a
 * whole button) that differ clearly from the background: a chosen mark is filled, so it has clearly more than an unchosen one.
 */
async function ink(cdp: Cdp, selector: string, dot: boolean) {
	const clip = await cdp.evaluate<{ x: number; y: number; width: number; height: number }>(`(() => {
		const el = document.querySelector(${JSON.stringify(selector)});
		const r = el.getBoundingClientRect();
		const box = ${dot} ? { x: r.left + 8, y: r.top + r.height / 2 - 12, width: 24, height: 24 } : { x: r.left - 2, y: r.top - 2, width: r.width + 4, height: r.height + 4 };
		return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
	})()`);
	// The page fits the window: capturing beyond it would end the forced-colours emulation.
	return onPixels<number>(
		cdp,
		clip,
		"({ data: d }) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 96) n++; return n; }",
	);
}

/** Whether, with forced colours, each chosen selector shows clearly more ink than the unchosen one beside it. */
async function chosenShows(output: string, pairs: [string, string, boolean][]) {
	return inPage(
		output,
		async (cdp) => {
			await cdp.send("Emulation.setEmulatedMedia", {
				features: [
					{ name: "prefers-reduced-motion", value: "reduce" },
					{ name: "forced-colors", value: "active" },
				],
			});
			await cdp.evaluate(`${FRAMES}.then(() => ${FRAMES})`, true);
			const shows: boolean[] = [];
			for (const [on, off, dot] of pairs) {
				shows.push((await ink(cdp, on, dot)) > 1.3 * (await ink(cdp, off, dot)));
			}
			return shows;
		},
		{ width: 1440, height: 1400, mobile: false },
	);
}

describe("Question over table rows, beside other controls and in forced colours", () => {
	test("a button, a fold, a control and text in a row's other cells stay their own: only a plain click on the row chooses it", async () => {
		const output = await packedMdx(
			dir,
			"busy-rows",
			`import { Question } from "kit";\n\n# Sizes\n\n<Question name="size" legend="Which size?" rows={${SIZES}} cols={[{ head: "Size", value: "size" }, { head: "Price", value: "price", format: { currency: "EUR" } }, { head: "Why", value: (s) => <details><summary>Why {s.size}</summary>Because.</details> }, { head: "Act", value: (s) => <button type="button" data-copy={s.size}>Copy</button> }, { head: "Mine", value: (s) => <label><input type="checkbox" data-mine={s.size} /> keep</label> }]} />\n`,
		);
		const seen = await inPage(output, async (cdp) => {
			await cdp.evaluate(
				`document.querySelector('[data-copy="10 kWh"]').addEventListener("click", () => { window.copied = true; })`,
			);
			await clickOn(cdp, '[data-copy="10 kWh"]');
			const button = await cdp.evaluate(`[window.copied === true, ${CHOSEN}]`);
			await clickOn(cdp, 'tr:has([data-copy="15 kWh"]) summary');
			const fold = await cdp.evaluate(
				`[document.querySelector('tr:has([data-copy="15 kWh"]) details').open, ${CHOSEN}]`,
			);
			await clickOn(cdp, '[data-mine="5 kWh"]');
			const mine = await cdp.evaluate(
				`[document.querySelector('[data-mine="5 kWh"]').checked, getComputedStyle(document.querySelector('[data-mine="5 kWh"]')).appearance, getComputedStyle(document.querySelector("#size-5_20_kWh")).appearance, ${CHOSEN}]`,
			);
			await dragAcross(cdp, cell("None yet", 1));
			const dragged = await cdp.evaluate(`[getSelection().toString(), ${CHOSEN}]`);
			await clickOn(cdp, cell("10 kWh", 1));
			return { button, fold, mine, dragged, plain: await cdp.evaluate(CHOSEN) };
		});
		expect(seen.button).toEqual([true, ""]);
		expect(seen.fold).toEqual([true, ""]);
		expect(seen.mine).toEqual([true, "auto", "none", ""]);
		expect(seen.dragged).toEqual(["€0", ""]);
		expect(seen.plain).toBe("10 kWh");
	}, 30_000);

	test("with forced colours, a chosen radio or check box looks unlike an unchosen one, in rows and in a Question's options", async () => {
		const output = await packedMdx(
			dir,
			"forced",
			`import { Question } from "kit";\n\n# Forced\n\n<Question name="one" legend="One" rows={${SIZES}} cols={${COLS}} checked="10 kWh" />\n\n<Question name="many" legend="Many" rows={${SIZES}} cols={${COLS}} multiple checked={["10 kWh"]} />\n\n<Question name="pick" legend="Pick" options={["a", "b"]} checked="b" />\n\n<Question name="picks" legend="Picks" options={["a", "b"]} multiple checked={["b"]} />\n`,
		);
		const pairs = await chosenShows(output, [
			["#one-10_20_kWh", "#one-15_20_kWh", false],
			["#many-10_20_kWh", "#many-15_20_kWh", false],
			["#pick-b + span", "#pick-a + span", true],
			["#picks-b + span", "#picks-a + span", true],
		]);
		expect(pairs).toEqual([true, true, true, true]);
	}, 30_000);

	test("with forced colours, the chosen cell of an Explore choice, a Controls choice and a Records view switch looks unlike the others", async () => {
		const output = await packedMdx(
			dir,
			"forced-kit-seg",
			`import { Controls, Explore, Records } from "kit";

export const frame = (k) => ({ readout: k });

# Seg

<Controls id="shared" controls={[{ id: "kind", label: "Kind", choice: ["AM", "FM"] }]} />

<Explore label="Own" controls={[{ id: "mode", label: "Mode", choice: ["Slow", "Fast"] }]} frame={frame} />

<Records id="tasks" data={[{ id: "A", phase: "One" }, { id: "B", phase: "Two" }]} idField="id" fields={{ id: { label: "Task", kind: "text" }, phase: { label: "Phase", kind: "text" } }} columns={["id"]} groupBy={["phase"]} views={["tree", "table"]} />
`,
		);
		const shown = await chosenShows(output, [
			["#kind-0 + span", "#kind-1 + span", false],
			["#mode-0 + span", "#mode-1 + span", false],
			[".toolbar .seg input:checked + span", ".toolbar .seg input:not(:checked) + span", false],
		]);
		expect(shown).toEqual([true, true, true]);
	}, 30_000);

	test("with forced colours, a chosen segmented button looks unlike an unchosen one, as a view switch and in a toolbar", async () => {
		const seg = (name: string) =>
			`<div class="seg">${["a", "b"].map((v) => `<label><input type="radio" name="${name}" id="${name}-${v}"${v === "b" ? " checked" : ""} /><span>${v}</span></label>`).join("")}</div>`;
		const output = await packedMdx(
			dir,
			"forced-seg",
			`# Seg\n\n${seg("plain")}\n\n<div class="toolbar">${seg("bar")}</div>\n`,
		);
		const shown = await chosenShows(output, [
			["#plain-b + span", "#plain-a + span", false],
			["#bar-b + span", "#bar-a + span", false],
		]);
		expect(shown).toEqual([true, true]);
	}, 30_000);
});

for (const scheme of ["light", "dark"]) {
	test(`long row-choice labels wrap inside an opaque sticky name cell on phones (${scheme})`, async () => {
		const output = await packedMdx(
			dir,
			`long-row-${scheme}`,
			`import { Question } from "kit";

# Plans

<Question name="plan" legend="Choose a plan with a long description" rows={[{ name: "Comprehensive measurement and monitoring programme", desc: "A long detailed description covering deployment, monitoring, maintenance and operational constraints that require careful review.", cost: "1200 EUR annually including support" }, { name: "Small pilot programme", desc: "Start with a limited pilot and expand after collecting data.", cost: "300 EUR annually" }]} cols={[{ head: "Plan", value: "name" }, { head: "Description", value: "desc" }, { head: "Price and conditions", value: "cost" }]} recommended="Comprehensive measurement and monitoring programme" />
`,
		);
		await inPage(
			output,
			async (cdp) => {
				await cdp.send("Emulation.setEmulatedMedia", {
					features: [{ name: "prefers-color-scheme", value: scheme }],
				});
				for (const selected of [false, true]) {
					if (selected) {
						await cdp.evaluate("document.querySelector('tbody input').click()");
					}
					for (const sideways of [false, true]) {
						await cdp.evaluate(
							`document.querySelector('.scroll').scrollLeft = ${sideways} ? 160 : 0`,
						);
						await cdp.evaluate(FRAMES, true);
						const seen = await cdp.evaluate(`(() => {
						const th = document.querySelector('tbody th');
						const label = th.querySelector('label'), text = label.querySelector('span');
						const box = th.getBoundingClientRect(), style = getComputedStyle(th);
						const range = document.createRange(); range.selectNodeContents(text);
						const lines = [...range.getClientRects()];
						const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
						ctx.fillStyle = style.backgroundColor; ctx.fillRect(0, 0, 1, 1);
						return {
							contained: lines.every(line => line.right <= box.right - parseFloat(style.paddingRight) + 1),
							wrapped: lines.length > 1,
							opaque: ctx.getImageData(0, 0, 1, 1).data[3] === 255,
							rowGround: style.backgroundColor === getComputedStyle(th.parentElement).backgroundColor,
							sticky: style.position === 'sticky',
							onTop: document.elementFromPoint(box.right - 3, box.top + 5)?.closest('th') === th,
						};
					})()`);
						const { NOTE_SHOTS: folder } = process.env;
						if (folder) {
							const { data } = await cdp.send<{ data: string }>("Page.captureScreenshot", {
								format: "png",
							});
							await Bun.write(
								`${folder}/row-${scheme}-${selected}-${sideways}.png`,
								Buffer.from(data, "base64"),
							);
						}
						expect(seen).toEqual({
							contained: true,
							wrapped: true,
							opaque: true,
							rowGround: true,
							sticky: true,
							onTop: true,
						});
					}
				}
			},
			{ width: 390, height: 844, mobile: true },
		);
	}, 30_000);
}

/** A look whose chosen state is a solid fill: as dark as the ink in the light scheme, as light as it in the dark one. */
const SOLID =
	":root { --ink: light-dark(#111, #eee); --control-selected: light-dark(#111, #eee); --control-on-selected: light-dark(#fff, #000); }";

test("a look with a solid chosen state keeps the chosen row's name, values and links legible, light and dark", async () => {
	const linked = COLS.replace('value: "size" }', 'value: "size", link: () => "#sizes" }');
	const output = await packedMdx(
		dir,
		"solid-row",
		`---\nlook: ./solid.css\n---\n${page('checked="10 kWh"').replace(COLS, linked)}`,
		{ "solid.css": SOLID },
	);
	for (const viewport of WIDTHS) {
		const seen = await inPage(
			output,
			async (cdp) => {
				const found: number[] = [];
				for (const scheme of ["light", "dark"]) {
					await cdp.send("Emulation.setEmulatedMedia", {
						features: [
							{ name: "prefers-reduced-motion", value: "reduce" },
							{ name: "prefers-color-scheme", value: scheme },
						],
					});
					await cdp.evaluate(FRAMES, true);
					const fill = await tone(cdp, cell("10 kWh", 1));
					const texts = await cdp.evaluate<number[][]>(
						`[...document.querySelectorAll("tr:has(:checked) :is(td, th label, th a)")].map((el) => { const ctx = document.createElement("canvas").getContext("2d"); ctx.fillStyle = getComputedStyle(el).color; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]; })`,
					);
					found.push(...texts.map((text) => contrast(text, fill)));
				}
				return found;
			},
			viewport,
		);
		// The name's label and link and two values, in each scheme.
		expect(seen).toHaveLength(8);
		expect(Math.min(...seen), `${viewport.width} px`).toBeGreaterThan(4.5);
	}
}, 30_000);

/** A text's colour and the colour drawn behind it, as 0 to 255 channels, for each element `selector` matches. */
async function textOnGround(cdp: Cdp, selector: string) {
	const found = await cdp.evaluate<
		{ name: string; x: number; y: number; text: number[] }[]
	>(`(() => {
		const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
		const all = [...document.querySelectorAll(${JSON.stringify(selector)})];
		document.querySelector(".solid-ground")?.remove();
		const seen = all.map((el) => {
			const r = el.getBoundingClientRect();
			ctx.fillStyle = getComputedStyle(el).color;
			ctx.fillRect(0, 0, 1, 1);
			return { name: el.textContent, x: r.x + r.width / 2, y: r.y + r.height / 2, text: [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)] };
		});
		const style = document.createElement("style");
		style.className = "solid-ground";
		style.textContent = "tbody * { -webkit-text-fill-color: transparent !important; } tbody svg { visibility: hidden !important; }";
		document.head.append(style);
		return seen;
	})()`);
	await cdp.evaluate(FRAMES, true);
	const out: { name: string; text: number[]; ground: number[] }[] = [];
	for (const { name, x, y, text } of found) {
		const at = { x: Math.round(x), y: Math.round(y), width: 2, height: 2 };
		const ground = await onPixels<number[]>(cdp, at, "({ data }) => [...data.slice(0, 3)]");
		out.push({ name, text, ground });
	}
	return out;
}

const RICH = `import { Question, Verdict } from "kit";

# Plans

<Question name="plan" legend="Which plan?" checked="A" rows={[{ id: "A" }, { id: "B" }]} cols={[
	{ head: "Plan", value: "id" },
	{ head: "Parts", value: () => <div><code>npm run</code> <Verdict state="right" /> <Verdict state="wrong" /> <Verdict state="risk" /> <Verdict state="neither" /> <span class="chip ok">ok chip</span> <span class="chip warn">warn chip</span> <b data-tone="info">toned</b></div> },
	{ head: "Actions", value: () => <div><button type="button" class="btn quiet">Quiet</button> <button type="button" class="btn">Plain</button> <button type="button" class="btn danger">Danger</button></div> },
]} />
`;

/** In each scheme, the contrast of every toned part of the chosen row with what is drawn behind it. */
async function partsInRow(output: string) {
	return inPage(output, async (cdp) => {
		const out: Record<string, number> = {};
		for (const scheme of ["light", "dark"]) {
			await cdp.send("Emulation.setEmulatedMedia", {
				features: [
					{ name: "prefers-reduced-motion", value: "reduce" },
					{ name: "prefers-color-scheme", value: scheme },
				],
			});
			await cdp.evaluate(FRAMES, true);
			const parts = "tr:has(:checked) :is(code, [data-verdict], .chip, [data-tone], .btn)";
			for (const { name, text, ground } of await textOnGround(cdp, parts)) {
				out[`${scheme} ${name}`] = contrast(text, ground);
			}
		}
		return out;
	});
}

test("code, verdicts, chips and buttons stay legible in a row a look fills solid, light and dark", async () => {
	const own = await partsInRow(await packedMdx(dir, "own-rich", RICH));
	const solid = await partsInRow(
		await packedMdx(dir, "solid-rich", `---\nlook: ./solid.css\n---\n${RICH}`, {
			"solid.css": SOLID,
		}),
	);
	expect(Object.keys(solid)).toHaveLength(22);
	// A chip lies on its own tint, which takes it a little under 4.5:1 on the kit's own chosen row too.
	const faint = Object.entries(solid).filter(
		([name, ratio]) => ratio < Math.min(4.5, (own[name] ?? 0) - 0.1),
	);
	expect(faint, JSON.stringify(own)).toEqual([]);
	expect(Math.min(...Object.values(solid))).toBeGreaterThan(4);
}, 30_000);

test("the kit's own looks draw a chosen row in their chosen fill and text as they are", async () => {
	for (const look of ["neutral", "quiet", "blueprint", "book", "instrument"]) {
		const head = look === "neutral" ? "" : `---\nlook: ${look}\n---\n`;
		const output = await packedMdx(dir, `own-${look}`, `${head}${page('checked="10 kWh"')}`);
		await inPage(output, async (cdp) => {
			for (const scheme of ["light", "dark"]) {
				await cdp.send("Emulation.setEmulatedMedia", {
					features: [{ name: "prefers-color-scheme", value: scheme }],
				});
				const apart = await cdp.evaluate<number>(`(() => {
					const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
					const rgb = (colour) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = colour; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data]; };
					const row = document.querySelector("tr:has(:checked)"), probe = document.body.appendChild(document.createElement("i"));
					probe.style.cssText = "color: var(--control-on-selected); background: linear-gradient(var(--control-selected) 0 0)";
					const [is, own] = [row, probe].map((el) => getComputedStyle(el));
					const fill = (s) => rgb(s.backgroundImage.match(/gradient\\((.+?\\)) 0/)[1]);
					const pairs = [[rgb(is.color), rgb(own.color)], [fill(is), fill(own)]];
					return Math.max(...pairs.flatMap(([a, b]) => a.map((c, i) => Math.abs(c - b[i]))));
				})()`);
				expect(apart, `${look} ${scheme}`).toBeLessThanOrEqual(ROUNDING);
			}
		});
	}
}, 60_000);

for (const [label, lines] of [
	["Recommended", 1],
	["Recommended by the team", 2],
] as const) {
	test(`on a phone the mark "${label}" stays inside the row-name cell that stays in view`, async () => {
		const output = await packedMdx(
			dir,
			`mark-${lines}`,
			`---\nlabels:\n  recommended: ${label}\n---\n${page('recommended="5 kWh"')}`,
		);
		const seen = await inPage(
			output,
			(cdp) =>
				cdp.evaluate<{ past: number; lines: number; share: number }>(`(() => {
				const mark = document.querySelector("[data-recommended]"), th = mark.closest("th");
				const after = getComputedStyle(mark, "::after"), box = th.getBoundingClientRect();
				const end = mark.getBoundingClientRect().left + parseFloat(after.width);
				return {
					past: end - (box.right - parseFloat(getComputedStyle(th).paddingRight)),
					lines: Math.round(parseFloat(after.height) / parseFloat(after.lineHeight)),
					share: box.width / innerWidth,
				};
			})()`),
			WIDTHS[1],
		);
		// The cell's padding stays clear too; half a pixel is rounding.
		expect(seen.past).toBeLessThanOrEqual(0.5);
		expect(seen.lines).toBe(lines);
		// The cells scrolling under the name keep room to be read.
		expect(seen.share).toBeLessThan(0.55);
	}, 30_000);
}
