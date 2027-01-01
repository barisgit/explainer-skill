import { afterAll, expect, test } from "bun:test";
import { inPage, packedMdx, packMdx, runCli, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

test("kit icons finds imports by name and Lucide tag", async () => {
	expect((await runCli(["kit", "icons"])).stdout).toContain('from "kit/icons"');
	expect((await runCli(["kit", "icons", "rotate-ccw"])).stdout).toMatch(/^RotateCcw\b/);
	expect((await runCli(["kit", "icons", "checkmark"])).stdout).toMatch(/\bCheck\b/);
});

test("pack suggests the nearest icon for a misspelled import", async () => {
	const { result } = await packMdx(
		dir,
		"bad",
		`import { Plaay } from "kit/icons";

# Player

<Plaay />`,
	);
	expect(result.code).toBe(1);
	expect(result.stderr).toMatch(/Plaay.*Play/);
});

test("only used drawings reach MDX and a hydrated button", async () => {
	const page = await packedMdx(
		dir,
		"buttons",
		`import { AlarmClock } from "kit/icons";
import { Start } from "./start.tsx";

# Timer

<AlarmClock label="Timer set" size={24} />
<Start />`,
		{
			"start.tsx": `"use client";
import { Play, Pause, Telescope } from "kit/icons";
import { useState } from "preact/hooks";
export function Start(){ const [on,set]=useState(false); return <button class="btn" onClick={()=>set(!on)}>{on?<Pause/>:<Play/>}{on?'Pause':'Play'}</button> }`,
		},
	);
	const html = await Bun.file(page).text();
	expect(html).toContain('aria-label="Timer set"');
	expect(html).not.toContain("m10.065 12.493-6.18");
	expect(html).not.toContain("Telescope");
	await inPage(page, async (cdp) => {
		expect(
			await cdp.evaluate(
				`(() => {
 const alarm=document.querySelector('svg[aria-label="Timer set"]'), b=document.querySelector('button.btn:has(svg)'), play=b.querySelector('svg');
 b.click(); return Promise.resolve().then(()=>[alarm.getAttribute('role'),alarm.getBoundingClientRect().width,play.getAttribute('aria-hidden'),play.getAttribute('width'),b.textContent,b.querySelector('svg').innerHTML!==play.innerHTML]);
 })()`,
				true,
			),
		).toEqual(["img", 24, "true", "16", "Pause", true]);
	});
});
