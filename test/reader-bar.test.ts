import { afterAll, expect, test } from "bun:test";
import { inPage, packedMdx, scratch, until } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const report = (nav: string) => `---
navigation: ${nav}
---
import { View } from 'kit';

# Rainfall

## Weekly

[Details](#source)

${"Daily observations. ".repeat(500)}

## Monthly

### Totals

${"Monthly observations. ".repeat(500)}

<View name="source" back="Rainfall">

# Station

</View>`;

const measure = `(()=>{const bar=document.querySelector('.reader-bar'),box=bar.getBoundingClientRect();return [Math.round(box.top),document.documentElement.scrollWidth <= innerWidth, [...bar.querySelectorAll('button,select')].every(el=>el.getBoundingClientRect().right<=innerWidth)]})()`;

test("Instrument recesses figure tabs but not chapter navigation", async () => {
	const file = await packedMdx(
		dir,
		"instrument-tabs",
		`---
navigation: tabs
look: instrument
---
# Weather

## Forecast

<div class="fig"><div role="tablist" aria-label="Period">
  <button role="tab" aria-selected="true">Today</button>
  <button role="tab" aria-selected="false">Tomorrow</button>
</div></div>

## History

Daily totals.`,
	);
	await inPage(file, async (c) => {
		expect(
			await c.evaluate(`getComputedStyle(document.querySelector('.chapter-tabs')).boxShadow`),
		).toBe("none");
		expect(
			await c.evaluate(`getComputedStyle(document.querySelector('.fig [role=tablist]')).boxShadow`),
		).toContain("inset");
	});
});

test("chapter labels align with the title and use an underline instead of the selected control fill", async () => {
	const file = await packedMdx(dir, "strip", report("tabs"));
	await inPage(file, async (c) => {
		for (const width of [1440, 728, 390]) {
			await c.send("Emulation.setDeviceMetricsOverride", {
				width,
				height: 800,
				mobile: false,
				deviceScaleFactor: 1,
			});
			const state = await c.evaluate(`(() => {
				const current = document.querySelector('.chapter-tabs [aria-selected=true]');
				const range = document.createRange(); range.selectNodeContents(current);
				const css = getComputedStyle(current);
				return {
					flush: Math.abs(range.getBoundingClientRect().left - document.querySelector('h1').getBoundingClientRect().left) < 1,
					fill: css.backgroundColor, ink: css.color === getComputedStyle(document.body).color,
					line: css.borderBottomWidth, side: css.borderLeftWidth,
				};
			})()`);
			expect(state).toEqual({
				flush: true,
				fill: "rgba(0, 0, 0, 0)",
				ink: true,
				line: "2px",
				side: "0px",
			});
		}
	});
}, 30000);

test("chapter tabs and theme share one sticky bar, clear the chapter and step aside in a View", async () => {
	const file = await packedMdx(dir, "chapters", report("tabs"));
	await inPage(file, async (c) => {
		expect(
			await c.evaluate(
				`!!document.querySelector('.reader-bar .chapter-tabs') && !!document.querySelector('.reader-bar .scheme-picker')`,
			),
		).toBe(true);
		for (const width of [1440, 390]) {
			await c.send("Emulation.setDeviceMetricsOverride", {
				width,
				height: 800,
				mobile: false,
				deviceScaleFactor: 1,
			});
			await c.evaluate("scrollTo(0,800)");
			expect(await c.evaluate(measure)).toEqual([0, true, true]);
			await c.evaluate(`document.querySelector('.chapter-tabs button:last-child').click()`);
			expect(
				await until(
					c,
					`location.hash==='#monthly' && document.querySelector('#monthly').offsetWidth>0`,
				),
			).toBe(true);
			expect(
				await c.evaluate(
					`document.querySelector('#monthly').getBoundingClientRect().top>=document.querySelector('.reader-bar').getBoundingClientRect().bottom-1`,
				),
			).toBe(true);
			await c.evaluate(`document.querySelector('.chapter-tabs button').click()`);
			expect(
				await until(
					c,
					`location.hash==='#weekly' && document.querySelector('#weekly').offsetWidth>0`,
				),
			).toBe(true);
		}
		await c.evaluate(`document.querySelector('a[href="#source"]').click()`);
		expect(
			await until(
				c,
				`document.querySelector('.view.active') && !document.querySelector('.chapter-tabs').offsetWidth`,
			),
		).toBe(true);
	});
}, 30000);

test("one Contents toggle controls the rail on wide screens and a dismissible list on narrow screens", async () => {
	const file = await packedMdx(dir, "contents", report("sidebar"));
	await inPage(file, async (c) => {
		const expanded = `document.querySelector('.reader-bar .toc-toggle')?.getAttribute('aria-expanded')`;
		const toggle = `document.querySelector('.reader-bar .toc-toggle').click()`;
		const resize = (width: number) =>
			c.send("Emulation.setDeviceMetricsOverride", {
				width,
				height: 800,
				mobile: false,
				deviceScaleFactor: 1,
			});
		await resize(1440);
		expect(await until(c, `${expanded} === 'true'`)).toBe(true);
		await c.evaluate(toggle);
		expect(await c.evaluate(`document.querySelector('.toc').offsetWidth`)).toBe(0);
		await c.evaluate(toggle);
		await resize(320);
		expect(await until(c, `${expanded} === 'false'`)).toBe(true);
		await c.evaluate(`scrollTo(0,700);${toggle}`);
		expect(await c.evaluate(measure)).toEqual([0, true, true]);
		expect(
			await c.evaluate(
				`document.querySelector('.toc a').getBoundingClientRect().top>=document.querySelector('.reader-bar').getBoundingClientRect().bottom-1`,
			),
		).toBe(true);
		await c.evaluate(`document.body.click()`);
		expect(await c.evaluate(expanded)).toBe("false");
		await c.evaluate(`${toggle};document.querySelector('.toc a[href="#totals"]').click()`);
		expect(await until(c, `location.hash==='#totals' && ${expanded} === 'false'`)).toBe(true);
		expect(
			await c.evaluate(
				`document.querySelector('#totals').getBoundingClientRect().top >= document.querySelector('.reader-bar').getBoundingClientRect().bottom-1`,
			),
		).toBe(true);
	});
}, 30000);
