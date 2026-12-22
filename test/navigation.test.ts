import { afterAll, expect, test } from "bun:test";
import { LINKS_JS, type LinkReport } from "../skills/explainer/src/link-probes.ts";
import { inPage, load, packedMdx, packMdx, scratch, until } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const report = (nav: string) => `---
${nav}
---
import { View, Question } from "kit";

# Rainfall

## Weekly

[Monthly totals](#totals)

<h2 data-nav="Month">Rain this month</h2>

### Totals

[Details](#source) and [units](#units).

<Question name="rain" legend="Your estimate" />

<View name="source" back="Rainfall">

# Source

Station A.

</View>

<View name="units">

# Units

Millimetres.

</View>
`;

test("the author picks one navigation even with multiple view names", async () => {
	for (const [mode, rail, tabs] of [
		["plain", 0, 0],
		["sidebar", 1, 0],
		["tabs", 0, 1],
	] as const) {
		const file = await packedMdx(dir, mode, report(`navigation: ${mode}`));
		await inPage(file, async (c) => {
			expect(
				await c.evaluate(
					`[document.querySelectorAll('nav.toc').length,document.querySelectorAll('[role=tablist]').length]`,
				),
			).toEqual([rail, tabs]);
		});
	}
}, 30000);

test("tabs share anchors with the sidebar, keep answers across views and print every chapter", async () => {
	const file = await packedMdx(dir, "chapters", report("navigation: tabs"));
	await inPage(file, async (c) => {
		const selected = `document.querySelector('.chapter-tabs [aria-selected=true]')?.textContent`;
		const visible = `Array.from(document.querySelectorAll('[role=tabpanel]')).filter(el=>el.offsetWidth).map(el=>el.id)`;
		expect(await c.evaluate(`[${selected},${visible}]`)).toEqual(["Weekly", ["weekly"]]);
		await c.evaluate(`document.querySelector('a[href="#totals"]').click()`);
		expect(await until(c, `${selected} === 'Month'`)).toBe(true);
		expect(
			await c.evaluate(
				`[${visible},document.querySelector('#totals').offsetWidth>0,document.querySelector('.reply-bar').offsetWidth>0]`,
			),
		).toEqual([["month"], true, true]);
		await c.evaluate(
			`(() => {const a=document.querySelector('textarea');a.value='42';a.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('a[href="#source"]').click()})()`,
		);
		expect(await until(c, `Boolean(document.querySelector('.view.active'))`)).toBe(true);
		await c.evaluate(`document.querySelector('.view.active .back').click()`);
		expect(await until(c, `document.querySelector('#month').offsetWidth>0`)).toBe(true);
		expect(await c.evaluate(`document.querySelector('textarea').value`)).toBe("42");
		expect(await c.evaluate(`document.activeElement.textContent`)).toBe("Details");
		await c.evaluate(`document.querySelector('[role=tab][aria-selected=true]').focus()`);
		for (const [key, text] of [
			["Home", "Weekly"],
			["End", "Month"],
			["ArrowRight", "Weekly"],
		]) {
			await c.send("Input.dispatchKeyEvent", { type: "keyDown", key });
			await c.send("Input.dispatchKeyEvent", { type: "keyUp", key });
			expect(
				await until(
					c,
					`${selected} === '${text}' && document.activeElement.textContent==='${text}'`,
				),
			).toBe(true);
		}
		expect(await c.evaluate(`document.querySelector('.reply-bar').offsetWidth>0`)).toBe(true);
		await c.evaluate("history.back()");
		expect(await until(c, `${selected} === 'Month'`)).toBe(true);
		await c.send("Emulation.setEmulatedMedia", { media: "print" });
		expect(
			await c.evaluate(`[${visible}, document.querySelector('.chapter-tabs').offsetWidth]`),
		).toEqual([["weekly", "month"], 0]);
	});
}, 30000);

test("a chapter with a formula, a line break or a footnote is named in one line, as the page's title is", async () => {
	for (const navigation of ["sidebar", "tabs"]) {
		const file = await packedMdx(
			dir,
			`plain-${navigation}`,
			`---\nnavigation: ${navigation}\n---\n\n# Lock\n\n## Lift $\\frac{a+b}{2}$[^1]\n\nText.\n\n## Drain & "fill"\n\nText.\n\n## Rest<br/>and check\n\nText.\n\n[^1]: The mean.\n`,
		);
		await inPage(file, async (c) => {
			expect(
				await c.evaluate(
					`[...document.querySelectorAll(".toc li:not(:first-child) > a, [role=tab]")].map((el) => el.textContent)`,
				),
			).toEqual(["Lift (a+b)/2", 'Drain & "fill"', "Rest and check"]);
		});
	}
}, 30000);

test("invalid navigation and conflicting author settings tell the author what to change", async () => {
	for (const [config, message] of [
		["navigation: auto", "navigation must be plain, sidebar or tabs"],
		["navigation: tabs\ncontents: true", "remove contents"],
	] as const) {
		const { result } = await packMdx(dir, "bad-nav", report(config));
		expect(result.code).not.toBe(0);
		expect(result.stderr).toContain(message);
	}
});

test("a chapter stays reachable even when its authored id is a view name", async () => {
	const file = await packedMdx(
		dir,
		"collision",
		`---
navigation: tabs
---
import {View} from 'kit';

# Rain

## First

[Details](#details)

<section id="details">

## Second

Rainfall.

</section>

<View name="details" back="Rain">

# Station

</View>`,
	);
	await inPage(file, async (c) => {
		await c.evaluate(`document.querySelector('.chapter-tabs button:last-child').click()`);
		expect(await until(c, `location.hash!==''`)).toBe(true);
		expect(await c.evaluate(`document.querySelector('#details').offsetWidth>0`)).toBe(true);
	});
}, 30000);

test("a heading link opens its chapter and clearing local state keeps the chapter through reload", async () => {
	const file = await packedMdx(
		dir,
		"local",
		`---
navigation: tabs
---
# Rainfall

## First

[Totals](#monthly-title)

<h2 id="monthly-title">Monthly</h2>

<div id="readings">Monthly totals</div>`,
	);
	await inPage(`${file}#monthly-title`, async (c) => {
		expect(
			await c.evaluate(`document.getElementById('monthly-title').getClientRects().length`),
		).toBe(1);
		await c.evaluate(
			`(()=>{ const block=document.getElementById('readings');Views.setLocal(block,'readings?q=rain');Views.setLocal(block,'')})()`,
		);
		await load(c);
		expect(await c.evaluate(`document.getElementById('readings').offsetWidth>0`)).toBe(true);
	});
}, 30000);

test("Back to an earlier chapter keeps the scroll the browser restored before the chapter showed", async () => {
	const long = "Rain fell.\n\n".repeat(120);
	const source = `---\nnavigation: tabs\n---\n# Rainfall\n\n## Weekly\n\n${long}\n\n## Monthly\n\n${long}`;
	const file = await packedMdx(dir, "swap", source);
	await inPage(file, async (c) => {
		const chapter = `document.querySelector(".chapter-tabs [aria-selected=true]").textContent`;
		await c.evaluate(
			`location.hash = document.querySelectorAll("[data-chapter-route]")[1].dataset.chapterRoute`,
		);
		expect(await until(c, `${chapter} === "Monthly"`)).toBe(true);
		// The browser may draw the later chapter at the restored scroll before it tells the page of the new hash.
		const frames =
			"new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))";
		await c.evaluate(
			`history.replaceState(null, "", location.pathname), scrollTo(0, 700), ${frames}`,
			true,
		);
		await c.evaluate(`dispatchEvent(new HashChangeEvent("hashchange")), ${frames}`, true);
		expect(await c.evaluate(`[${chapter}, scrollY]`)).toEqual(["Weekly", 700]);
	});
}, 30000);

test("shared Records keeps its facet and the selected chapter across reload and View returns", async () => {
	const file = await packedMdx(
		dir,
		"shared-records",
		`---
navigation: tabs
---
import { Records, View } from "kit";

export const config = {
  data: [{ id: "A", station: "North" }, { id: "B", station: "South" }],
  idField: "id",
  fields: { id: { label: "Reading", kind: "text" }, station: { label: "Station", kind: "text" } },
  columns: ["id", "station"],
  facets: ["station"],
};

# Rainfall

<Records id="shared" {...config} />

## Weekly

Weekly readings.

<section id="details">

<h2 id="monthly-title">Monthly</h2>

[Details](#details)

<Records id="monthly" {...config} />

</section>

<View name="details" back="Rainfall">

# Stations

</View>`,
	);
	await inPage(file, async (c) => {
		const monthly = `document.querySelector('[role=tab][aria-selected=true]')?.textContent === 'Monthly'`;
		const filtered = (id: string) =>
			`Boolean(document.querySelector('#${id} .facets button[aria-pressed=true]')?.textContent.startsWith('North'))`;
		const filter = (id: string) =>
			c.evaluate(`document.querySelector('#${id} .facets button').click()`);
		await c.evaluate(`document.querySelector('.chapter-tabs button:last-child').click()`);
		expect(await until(c, monthly)).toBe(true);
		const chapterHash = JSON.stringify(await c.evaluate("location.hash"));
		await filter("shared");
		expect(await until(c, `location.hash.includes('shared?f.station=North')`)).toBe(true);
		const filteredHash = await c.evaluate("location.hash");
		await load(c);
		expect(await until(c, `(${monthly}) && ${filtered("shared")}`)).toBe(true);

		await c.evaluate(`document.querySelector('#details a[href="#details"]').click()`);
		expect(await until(c, `Boolean(document.querySelector('.view.active'))`)).toBe(true);
		expect((await c.evaluate<LinkReport>(LINKS_JS)).problems).toEqual([]);
		await c.evaluate(`document.querySelector('.view.active .back').click()`);
		expect(await until(c, `(${monthly}) && ${filtered("shared")}`)).toBe(true);
		expect(await c.evaluate("location.hash")).toBe(filteredHash);

		await c.evaluate(`document.querySelector('#shared .reset').click()`);
		expect(await until(c, `location.hash === ${chapterHash}`)).toBe(true);
		await load(c);
		expect(await c.evaluate(monthly)).toBe(true);
		expect(await c.evaluate(filtered("shared"))).toBe(false);

		// Old Records links still open their containing chapter, even when its section id names a View.
		await c.evaluate(`location.hash = 'monthly?f.station=North'`);
		expect(await until(c, `(${monthly}) && ${filtered("monthly")}`)).toBe(true);
		await c.evaluate(`document.querySelector('#monthly .reset').click()`);
		expect(await until(c, `location.hash === ${chapterHash}`)).toBe(true);
		await load(c);
		expect(await c.evaluate(monthly)).toBe(true);
		expect(await c.evaluate(filtered("monthly"))).toBe(false);
	});
}, 30000);
