import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { inPage, packedMdx, scratch, until } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const figures = `import { Chart, Plot, TreeDiagram } from "kit";

# Figures

<span data-ref="a">Cloud</span>

\`\`\`mermaid
flowchart LR
  a[Cloud] --> b[Rain]
\`\`\`

\`\`\`schematic
R1 nc b 1k @0,0
R2 b 0 2k a@R1.b 4,0
\`\`\`

<TreeDiagram label="Index" root={{ id: "parent", label: "Root" }} />

<Plot label="Weekly" option={{ categories: ["a"], series: [{ type: "bar", data: [1] }] }} />

<Chart label="Monthly" option={{ xAxis: { type: "category", data: ["a"] }, yAxis: {}, series: [{ type: "bar", data: [1] }] }} />

<img alt="Sample" src="./sample.svg" />

<div data-zoom="off"><img alt="Excluded" src="./sample.svg" /></div>

<img alt="" src="./sample.svg" />
`;
const files = {
	"sample.svg":
		'<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><rect width="100" height="90" fill="currentColor"/></svg>',
};

const lateImage = (name: string) =>
	packedMdx(dir, name, 'import { Late } from "./late.tsx";\n\n# Later\n\n<Late />\n', {
		...files,
		"late.tsx": `"use client";
import { useState } from "preact/hooks";
import src from "./sample.svg";
export function Late(){ const [on,set]=useState(false); return on ? <img alt="Late image" src={src}/> : <button onClick={()=>set(true)}>Show</button> }`,
	});

test("viewer ships for figures and client-only images, not text", async () => {
	const plain = await packedMdx(dir, "plain", "# Plain\n\nText.\n");
	const mixed = await packedMdx(dir, "mixed", figures, files);
	const client = await lateImage("late");
	for (const marker of ["/* viewer: ", "/* viewer.css: "]) {
		expect(readFileSync(plain, "utf8")).not.toContain(marker);
		for (const file of [mixed, client]) {
			expect(readFileSync(file, "utf8").includes(marker)).toBe(true);
		}
	}
}, 30000);

const triggers = `Array.from(document.querySelectorAll('button.figure-zoom')).filter(b=>b.offsetWidth).sort((a,b)=>a.offsetTop-b.offsetTop)`;
const dialog = `document.querySelector('dialog.figure-viewer')`;

test("a hydrated image gains one trigger and loses it on opt-out", async () => {
	await inPage(await lateImage("hydrated"), async (c) => {
		expect(await c.evaluate(`${triggers}.length`)).toBe(0);
		await c.evaluate(
			`Array.from(document.querySelectorAll('main button')).find(b=>b.textContent==='Show').click()`,
		);
		expect(await until(c, `${triggers}.length===1`)).toBe(true);
		await c.evaluate(`document.querySelector('img[alt="Late image"]').dataset.zoom='off'`);
		expect(await until(c, `${triggers}.length===0`)).toBe(true);
	});
}, 30000);

test("equal-size chapter switches, folds and Views expose only the current figures", async () => {
	const file = await packedMdx(
		dir,
		"routes",
		`---
navigation: tabs
---
import { View } from "kit";

# Readings

## North

<img src="./sample.svg" alt="Northern sample" />

## South

<img src="./sample.svg" alt="Southern sample" />

<View name="detail">

# Detail

<details><summary>More</summary><img src="./sample.svg" alt="Detailed sample" /></details>

</View>
`,
		files,
	);
	await inPage(file, async (c) => {
		const labels = `${triggers}.map(b=>b.getAttribute('aria-label')).join(',')`;
		const visible = (label: string) =>
			until(c, `${labels} === ${JSON.stringify(label ? `Expand figure: ${label}` : "")}`);
		expect(await visible("Northern sample")).toBe(true);
		await c.evaluate(`location.hash='south'`);
		expect(await visible("Southern sample")).toBe(true);
		await c.evaluate(`location.hash='detail'`);
		expect(await visible("")).toBe(true);
		await c.evaluate(`document.querySelector('.view summary').click()`);
		expect(await visible("Detailed sample")).toBe(true);
		await c.evaluate(`history.back()`);
		expect(await visible("Southern sample")).toBe(true);
	});
}, 30000);

test("expand snapshots only the displayed drawing, never page refs or the live renderer", async () => {
	const file = await packedMdx(dir, "all", figures, files);
	await inPage(file, async (c) => {
		expect(
			await until(c, `${triggers}.length===6 && !!document.querySelector('.chart canvas')`),
		).toBe(true);
		await c.evaluate(
			`window.liveCanvas=document.querySelector('.chart canvas'); document.querySelector('span[data-ref="a"]').click()`,
		);
		const pinned = `!!document.querySelector('.mermaid [data-ref="a"].is-lit')`;
		expect(await c.evaluate(pinned)).toBe(true);
		for (const [i, tag] of ["svg", "svg", "svg", "svg", "canvas", "img"].entries()) {
			await c.evaluate(`${triggers}[${i}].click()`);
			expect(
				await c.evaluate(
					`(() => {const d=${dialog};return [d.open, d.querySelector('.viewer-art').shadowRoot.firstElementChild.localName, !!d.querySelector('[data-ref],[id]'), document.activeElement.textContent]})()`,
				),
			).toEqual([true, tag, false, "Close"]);
			await c.evaluate(`${dialog}.querySelector('[aria-label="Zoom in"]').click()`);
			expect(await c.evaluate(`${dialog}.querySelector('.viewer-art').style.width`)).toBe("150%");
			await c.evaluate(`${dialog}.querySelector('[aria-label="Fit"]').click()`);
			expect(await c.evaluate(`${dialog}.querySelector('.viewer-art').style.width`)).toBe("100%");
			await c.send("Input.dispatchKeyEvent", {
				type: "keyDown",
				key: "Escape",
				windowsVirtualKeyCode: 27,
			});
			await c.send("Input.dispatchKeyEvent", {
				type: "keyUp",
				key: "Escape",
				windowsVirtualKeyCode: 27,
			});
			expect(await until(c, `!${dialog}.open && document.activeElement===${triggers}[${i}]`)).toBe(
				true,
			);
		}
		expect(await c.evaluate(pinned)).toBe(true);
		expect(await c.evaluate(`window.liveCanvas===document.querySelector('.chart canvas')`)).toBe(
			true,
		);
		await c.evaluate(`${triggers}[0].click()`);
		for (const type of ["mousePressed", "mouseReleased"]) {
			await c.send("Input.dispatchMouseEvent", { type, x: 1, y: 1, button: "left", clickCount: 1 });
		}
		expect(await until(c, `!${dialog}.open`)).toBe(true);
		await c.send("Emulation.setEmulatedMedia", { media: "print" });
		expect(await c.evaluate(`${triggers}.length`)).toBe(0);
	});
}, 30000);

test("on a phone the caption shortens before the viewer controls break words", async () => {
	const file = await packedMdx(
		dir,
		"narrow",
		`---
labels:
  fitFigure: "Fit image"
  close: "Dismiss"
---
# Weather

<img src="./sample.svg" alt="Rainfall throughout the second half of a very wet year" />`,
		files,
	);
	await inPage(file, async (c) => {
		await c.send("Emulation.setDeviceMetricsOverride", {
			width: 390,
			height: 844,
			deviceScaleFactor: 1,
			mobile: false,
		});
		expect(await until(c, `${triggers}.length===1`)).toBe(true);
		await c.evaluate(`${triggers}[0].click()`);
		expect(
			await c.evaluate(`(()=>{
  const bar=${dialog}.querySelector('.viewer-bar');
  return [bar.scrollWidth<=bar.clientWidth,...[...bar.querySelectorAll('button')].map(b=>{
   const text=document.createRange();text.selectNodeContents(b);return text.getClientRects().length;
  })];})()`),
		).toEqual([true, 1, 1, 1, 1]);
	});
}, 30000);
