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

test("custom and Question verdicts carry the same translated word, drawing and colour", async () => {
	const page = await packedMdx(
		dir,
		"feedback",
		`---
labels:
  right: Correct
---
import { Question, Verdict } from "kit";
import { Check } from "kit/icons";

# Timing

<div id="custom"><Verdict state="right" /><Verdict state="wrong" /><Verdict state="met" /><Verdict state="risk" /></div>
<Question name="time" legend="Seconds in a minute?" answer={60} />
<button type="button" class="btn primary"><Check />Save</button>`,
	);
	await inPage(page, async (cdp) => {
		expect(
			await cdp.evaluate(`(() => {
 const custom=[...document.querySelectorAll('#custom > span')];
 const entry=document.querySelector('.numeric-entry');
 const answers=[60,30].map((answer,i)=>{
 entry.querySelector('input').value=answer;
 entry.querySelector('button svg').dispatchEvent(new MouseEvent('click',{bubbles:true}));
 const shown=[...document.querySelectorAll('fieldset [data-verdict]')].filter(el=>el.checkVisibility());
 return shown.length===1 && shown[0].innerHTML===custom[i].innerHTML && getComputedStyle(shown[0]).color===getComputedStyle(custom[i]).color;
 });
 return [custom.map(el=>el.textContent),new Set(custom.map(el=>getComputedStyle(el).color)).size,answers];
 })()`),
		).toEqual([["Correct", "Wrong", "Target met", "At risk"], 3, [true, true]]);
		for (const media of [
			{ media: "print" },
			{ media: "screen", features: [{ name: "forced-colors", value: "active" }] },
		]) {
			await cdp.send("Emulation.setEmulatedMedia", media);
			expect(
				await cdp.evaluate(
					`Array.from(document.querySelectorAll('#custom svg, .btn.primary svg')).filter(el=>el.checkVisibility() && getComputedStyle(el).stroke===getComputedStyle(el).color).length`,
				),
			).toBe(6);
		}
	});
});

test("a verdict in a sentence leaves the paragraph its face and size, a tie is neutral, and in a control row it stands on the buttons' axis", async () => {
	const page = await packedMdx(
		dir,
		"inline",
		`---
look: book
---
import { Verdict } from "kit";

# Budget

<p id="plain">The plan holds.</p>

<p id="inline">The plan is <Verdict state="neither">a tie</Verdict> on cost.</p>

<div class="controls"><button type="button" class="btn">Measure</button><Verdict state="neither" /><span role="status"><Verdict state="met" /></span></div>`,
	);
	await inPage(page, async (cdp) => {
		const seen = await cdp.evaluate<{
			faces: string[];
			tie: boolean;
			off: number[];
			text: string;
		}>(`(() => {
 const face=id=>{const s=getComputedStyle(document.getElementById(id));return s.fontFamily+s.fontSize};
 const middle=el=>{const r=el.getBoundingClientRect();return r.top+r.height/2};
 const verdicts=[...document.querySelectorAll('.controls [data-verdict]')], probe=document.body.appendChild(document.createElement('i'));
 probe.style.color='var(--muted)';
 return {faces:[face('plain'),face('inline')],text:verdicts[0].textContent,tie:getComputedStyle(verdicts[0]).color===getComputedStyle(probe).color,
  off:verdicts.map(el=>Math.abs(middle(el)-middle(document.querySelector('.controls .btn'))))};
 })()`);
		expect(seen.faces[1]).toBe(seen.faces[0]);
		expect([seen.text, seen.tie]).toEqual(["Neither", true]);
		expect(Math.max(...seen.off)).toBeLessThanOrEqual(0.5);
	});
});
