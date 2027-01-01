import { afterAll, expect, test } from "bun:test";
import { PackError, pack, packSource } from "@fig/core";
import type { Cdp } from "../packages/core/src/cdp.ts";
import { act, inPage, scratch, until } from "./support.ts";

const page = `---
navigation: sidebar
---
import { Question, Stepper, Term, Recall } from "kit";
import { Play } from "kit/icons";
import { Count } from "./count.tsx";
import "./notes.css";

# Waiting times

## Arrival

<Play /> A <Term recall="queue">queue</Term> of $n$ callers.

<Recall id="queue">First in, first out.</Recall>

<Count />

[Jump](#finish)

<Stepper start={1} captions={["Arrive", "Leave"]}>
  <span data-step="1">Alice</span>
  <span data-step="2">Bob</span>
</Stepper>

<span data-ref="line">Line</span> and <span data-ref="line">wait</span>.

\`\`\`js
let n = 3;
\`\`\`

<div id="finish">End</div>

<Question name="pick" legend="First?" options={["Alice", "Bob"]} answer="Alice">Read the list.</Question>
`;
const files = {
	"count.tsx": `"use client";
import { useState, useLayoutEffect } from "preact/hooks";
export function Count(){
 const [n,set] = useState(0);
 useLayoutEffect(()=>{window.live++;return ()=>{window.live--}},[]);
 return <button id="add" onClick={()=>set(n+1)}>{n}</button>;
}`,
	"notes.css": `body { --time: 20vh; } #finish { color: rgb(7, 8, 9); }`,
};

test("inline returns bare markup, scoped styles, and an independently loadable module", async () => {
	const lesson = await packSource(page, { inline: true, files });
	expect(lesson.html).not.toMatch(/<(?:html|head|body|style|script)\b|class="masthead"/);
	expect(lesson.html).toContain("<math");
	expect(lesson.html).toContain("<svg");
	expect(lesson.css).toContain("@scope");
	expect(lesson.css).toContain("20vh");
	const { imports, exports } = new Bun.Transpiler({ loader: "js" }).scan(lesson.module);
	expect(imports).toEqual([]);
	expect(exports.sort()).toEqual(["css", "html", "mount"]);
	expect(lesson.module).not.toContain("Apache ECharts");
	expect(lesson.warnings.join(" ")).toMatch(/sidebar/);
});

const dir = scratch();
afterAll(dir.cleanup);

async function host(js: string, fn: (cdp: Cdp) => Promise<void>) {
	const path = dir.write(
		"host.html",
		`<!doctype html><style>body{margin:5px;color:green} h2{color:red}button{padding:60px}</style>
 <h1>Host</h1><h2>Outside</h2><span data-ref="line">unrelated</span><div data-stepper></div>
 <div id="slot"></div><script>
 window.live=0;window.answers=[];window.Plot={host:true};window.Steps="host";window.echarts="host";
 window.start=options=>lesson.mount(slot,{onAnswer:a=>answers.push(a), ...options});
 window.state=()=>[live, slot.children.length, document.querySelectorAll('style').length, document.body.children.length,Plot.host,Steps,echarts,document.querySelector('[data-stepper]').children.length];
 </script>`,
	);
	await inPage(path, async (cdp) => {
		await cdp.evaluate(
			`(async()=>{const url=URL.createObjectURL(new Blob([${JSON.stringify(js)}],{type:"text/javascript"}));try{window.lesson=await import(url)}finally{URL.revokeObjectURL(url)}})()`,
			true,
		);
		await fn(cdp);
	});
}

test("a native drag selects words from the host heading into the lesson", async () => {
	const { module } = await packSource(
		`# Skip this

The first caller is Alice.

<style>{"html,body { background: lime } h1,p { color: blue }"}</style>`,
		{ inline: true },
	);
	await host(module, async (cdp) => {
		const outside = `[getComputedStyle(document.querySelector('h1')).color,getComputedStyle(document.body).backgroundColor]`;
		const before = await cdp.evaluate(outside);
		await cdp.evaluate(`void(window.fig=start())`);
		expect(await cdp.evaluate(outside)).toEqual(before);
		const [start, end] = await cdp.evaluate<
			[{ x: number; y: number }, { x: number; y: number }]
		>(`[document.querySelector('h1'),fig.root.querySelector('p')].map((el,i)=>{
   const range=document.createRange();range.selectNodeContents(el);
   const r=range.getBoundingClientRect();return {x:i?r.right-2:r.left+1,y:r.top+r.height/2};
  })`);
		await cdp.send("Input.dispatchMouseEvent", {
			type: "mousePressed",
			...start,
			button: "left",
			buttons: 1,
			clickCount: 1,
		});
		await cdp.send("Input.dispatchMouseEvent", {
			type: "mouseMoved",
			...end,
			button: "left",
			buttons: 1,
		});
		await cdp.send("Input.dispatchMouseEvent", {
			type: "mouseReleased",
			...end,
			button: "left",
			clickCount: 1,
		});
		expect(
			await cdp.evaluate(
				`[getSelection().toString().includes('Host'),getSelection().toString().includes('first caller'),fig.root.contains(getSelection().focusNode),getComputedStyle(fig.root.querySelector('p')).color]`,
			),
		).toEqual([true, true, true, "rgb(0, 0, 255)"]);
		await cdp.evaluate(`fig.destroy()`);
		expect(await cdp.evaluate(outside)).toEqual(before);
	});
}, 30000);

test("mount, interact, destroy, and restore without touching the host's address, controls or globals", async () => {
	const { module } = await packSource(page, { inline: true, files });
	await host(module, async (cdp) => {
		const base = await cdp.evaluate("state()");
		const look = await act(
			cdp,
			`window.fig=start({scheme:'dark',tokens:{'--accent':'orange'}}); window.q=s=>fig.root.querySelector(s);`,
			`[live, getComputedStyle(document.querySelector('h2')).color, getComputedStyle(q('#finish')).color,getComputedStyle(q('main')).colorScheme,getComputedStyle(q('main')).getPropertyValue('--accent'), q('h2').textContent]`,
		);
		expect(look).toEqual([1, "rgb(255, 0, 0)", "rgb(7, 8, 9)", "dark", "orange", "Arrival"]);
		expect(await cdp.evaluate(`(()=>{try{start()}catch(e){return e.message}})()`)).toContain(
			"destroy",
		);
		expect(
			await act(
				cdp,
				`q('#add').click(); q('[data-go="1"]').click(); q('a').click(); q('button.term').click(); q('.code-head button').click(); q('input[value=Bob]').click(); q('[data-ref]').click();`,
				`[q('#add').textContent,q('.player output').textContent, location.hash,q('button.term').ariaExpanded,q('.recall').innerText,q('pre').dataset.codeWrap,fig.root.querySelectorAll('.is-lit').length,document.querySelector('[data-ref]').className]`,
			),
		).toEqual(["1", "2 / 2", "", "true", "First in, first out.", "true", 2, ""]);
		expect(await cdp.evaluate("answers")).toEqual([
			{
				type: "fig:answer",
				name: "pick",
				label: "First?",
				value: "Bob",
				correct: false,
				touched: true,
			},
		]);
		expect(await act(cdp, `fig.destroy(); fig.destroy();`, `state()`)).toEqual(base);
		expect(
			await act(
				cdp,
				`window.fig=start({answers:{pick:answers[0].value}}); fig.setScheme('light'); fig.setTokens({'--accent':'green'});`,
				`[q('input:checked')?.value,answers.length,live,getComputedStyle(q('main')).colorScheme,getComputedStyle(q('main')).getPropertyValue('--accent')]`,
			),
		).toEqual(["Bob", 1, 1, "light", "green"]);
		expect(await act(cdp, "fig.destroy()", "state()")).toEqual(base);
	});
}, 30000);

test("mount refuses collisions before insertion and leaves host answers alone", async () => {
	const { module } = await packSource(page, { inline: true, files });
	await host(module, async (cdp) => {
		expect(
			await cdp.evaluate(`(()=>{
 const input=document.createElement('input'); input.id='finish'; input.type='radio';input.name='pick';input.checked=true;document.body.append(input);
 const problem=()=>{try{start()}catch(e){return e.message}};
 const id=problem(); input.removeAttribute('id');const radio=problem();return [id,radio,input.checked,slot.childElementCount,document.querySelectorAll('style').length]})()`),
		).toEqual([expect.stringContaining("finish"), expect.stringContaining("pick"), true, 0, 1]);
	});
}, 30000);

test("pack and packSource reject document-only features explicitly", async () => {
	const path = dir.write("tabs.mdx", "---\nnavigation: tabs\n---\n# Tabs\n\n## One\n\nHere.");
	await expect(pack(path, { inline: true })).rejects.toThrow(/inline.*tabs/);
	await expect(
		packSource('import {View} from "kit";\n\n<View name="more">More</View>', { inline: true }),
	).rejects.toThrow(/inline.*View/);
	await expect(packSource("---\nreply: true\n---\nHi", { inline: true })).rejects.toThrow(
		/inline.*reply/,
	);
	await expect(
		packSource(`import { C } from "./client.tsx";\n\n<C />`, {
			inline: true,
			files: {
				"client.tsx": `"use client"; export function C(){return <style>{"body { color:red }"}</style>}`,
			},
		}),
	).rejects.toThrow(/inline.*style/);
	await expect(packSource(`<script>{"console.log(1)"}</script>`, { inline: true })).rejects.toThrow(
		/inline.*script/,
	);
	await expect(packSource("Hi", { inline: true, source: true })).rejects.toThrow(PackError);
	await expect(packSource("Hi", { inline: true, embed: true })).rejects.toThrow(PackError);
});

/** Count actual installed handlers, including the ones the browser removes via AbortSignal. */
async function listeners(cdp: Cdp) {
	const events: string[] = [];
	for (const expression of ["window", "document"]) {
		const { result } = await cdp.send<{ result: { objectId: string } }>("Runtime.evaluate", {
			expression,
			objectGroup: "handlers",
		});
		const { listeners } = await cdp.send<{ listeners: { type: string }[] }>(
			"DOMDebugger.getEventListeners",
			{ objectId: result.objectId, depth: 1 },
		);
		events.push(...listeners.map(({ type }) => `${expression}:${type}`));
	}
	await cdp.send("Runtime.releaseObjectGroup", { objectGroup: "handlers" });
	return events.sort();
}

test("a Plot and a live Chart use their own runtime, including after remount", async () => {
	const path = dir.write(
		"figures.mdx",
		`import {Chart,Plot} from "kit";

<Plot label="Daily" option={{categories:["Mon","Tue"],series:[{type:"bar",data:[3,4]}]}} />

<Chart label="Share" option={{series:[{type:"pie",data:[{value:3},{value:4}]}]}} />`,
	);
	const { module } = await pack(path, { inline: true });
	await host(module, async (cdp) => {
		const base = await cdp.evaluate("state()");
		const handlers = await listeners(cdp);
		for (let i = 0; i < 2; i++) {
			await cdp.evaluate("void(window.fig=start())");
			expect(
				await until(
					cdp,
					`slot.querySelector('.plot-area > svg rect.bar') && slot.querySelector('.chart canvas') && slot.querySelector('.figure-zoom')`,
				),
			).toBe(true);
			await cdp.evaluate(`slot.querySelector('.figure-zoom').click()`);
			expect(
				await cdp.evaluate(
					`!!slot.querySelector('dialog[open] .viewer-art').shadowRoot.querySelector('svg')`,
				),
			).toBe(true);
			await cdp.evaluate(`fig.destroy()`);
			expect(await cdp.evaluate("state()")).toEqual(base);
			expect(await listeners(cdp)).toEqual(handlers);
		}
	});
}, 30000);

test("numeric, multiple and written answers restore silently; edits are reported and regraded", async () => {
	const { module } = await packSource(
		`import { Question } from "kit";

<Question name="hours_per_day" legend="Hours?" answer={24}>One day.</Question>

<Question name="weekend" legend="Days?" multiple options={["Sat","Sun","Mon"]} checked={["Mon"]} />

<Question name="why" legend="Explain" />`,
		{ inline: true },
	);
	await host(module, async (cdp) => {
		const values = { hours_per_day: "24", weekend: "Sat\nSun", why: "Line one\nLine two" };
		expect(
			await cdp.evaluate(`(()=>{
  window.fig=start({answers:${JSON.stringify(values)}});
  const root=fig.root;
  return [root.querySelector('[data-number-min]').value,root.querySelector('.numeric').dataset.numericResult,Array.from(root.querySelectorAll('input:checked'),c=>c.value),root.querySelector('textarea').value,answers.length];})()`),
		).toEqual(["24", "right", ["Sat", "Sun"], values.why, 0]);
		expect(
			await cdp.evaluate(`(()=>{
   const root=fig.root;
   const number=root.querySelector('[data-number-min]');number.value='23';number.dispatchEvent(new Event('input',{bubbles:true}));
   root.querySelector('.numeric-entry button').click();root.querySelector('input[value=Sat]').click();
   const text=root.querySelector('textarea');text.value='Edited';text.dispatchEvent(new Event('change',{bubbles:true}));
   fig.destroy();return answers.map(a=>[a.name,a.value,a.correct??null]);})()`),
		).toEqual([
			["hours_per_day", "23", false],
			["weekend", "Sun", null],
			["why", "Edited", null],
		]);
	});
}, 30000);

test("warn once for unreported controls, not for prose, and reject Records even behind a click", async () => {
	const { warnings } = await packSource(
		'<div data-reply="Group"><input id="x"/><textarea data-note=""/></div>',
		{ inline: true },
	);
	expect(warnings).toEqual([expect.stringContaining("only Question answers")]);
	expect((await packSource("Write `data-note` here.", { inline: true })).warnings).toEqual([]);
	await expect(
		packSource(`import { C } from './client.tsx';\n\n<C />`, {
			inline: true,
			files: {
				"client.tsx": `"use client"; import {Records} from "kit"; import {useState} from "preact/hooks";export function C(){const [show,set]=useState(false);return show?<Records id="table"/>:<button onClick={()=>set(true)}>Open</button>}`,
			},
		}),
	).rejects.toThrow(/inline.*Records/);
});

function clientLesson(render: string) {
	return packSource(`import { C } from './client.tsx';\n\n<C />`, {
		inline: true,
		files: {
			"client.tsx": `"use client";
 import {useState} from 'preact/hooks'; import {Question,View} from 'kit';
 function pick(key,obj){return obj[key]??key}
 export function C(){const [show,set]=useState(false);return <div><button id="toggle" onClick={()=>set(!show)}>Toggle</button>{show && ${render}}</div>}`,
		},
	});
}

test("new Questions restore the initial and then latest answer without overwriting edits", async () => {
	const { module } = await clientLesson(
		`<Question name="day" options={["Sun","Mon"]} legend="Day?" answer="Mon"/>`,
	);
	await host(module, async (cdp) => {
		const seen = `[slot.querySelector('input:checked')?.value,answers.length]`;
		const open = await act(
			cdp,
			`window.fig=start({answers:{day:'Sun'}});window.toggle=()=>slot.querySelector('#toggle').click();toggle()`,
			seen,
		);
		await act(
			cdp,
			`slot.querySelector('input[value=Mon]').click();toggle()`,
			`slot.querySelectorAll('input').length`,
		);
		const again = await act(cdp, `toggle()`, seen);
		await act(cdp, `fig.destroy();window.fig=start();toggle()`, seen);
		await act(cdp, `slot.querySelector('input[value=Sun]').click();toggle()`, seen);
		expect(await act(cdp, `toggle()`, seen)).toEqual(["Sun", 2]);
		expect([open, again]).toEqual([
			["Sun", 0],
			["Mon", 1],
		]);
	});
}, 30000);

test("a failing unmount still tears down earlier islands and bindings, preserving the first error", async () => {
	const { module } = await packSource(
		`import {C} from './client.tsx';\n\n<C n={1}/>\n\n<C n={2}/>\n\n<C n={3}/>`,
		{
			inline: true,
			files: {
				"client.tsx": `"use client";import {useLayoutEffect} from 'preact/hooks';export function C({n}){useLayoutEffect(()=>()=>{window.stops.push(n);if(n>1)throw Error('island '+n)},[]);return <p>{n}</p>}`,
			},
		},
	);
	await host(module, async (cdp) => {
		const cleanup = (fail: boolean) =>
			cdp.evaluate(`(()=>{
 window.stops=[];const fig=start();const original=MutationObserver.prototype.disconnect;
 if(${fail})MutationObserver.prototype.disconnect=function(){original.call(this);throw Error('binding')};
 try{fig.destroy()}catch(e){return [e.message,stops,slot.children.length,document.querySelectorAll('style').length]}finally{MutationObserver.prototype.disconnect=original;fig.destroy()}})()`);
		expect([await cleanup(false), await cleanup(true)]).toEqual([
			["island 3", [3, 2, 1], 0, 1],
			["binding", [3, 2, 1], 0, 1],
		]);
	});
}, 30000);

test("inline ignores undefined tokens instead of installing invalid CSS", async () => {
	const { module } = await packSource("Time", { inline: true });
	await host(module, async (cdp) => {
		expect(
			await cdp.evaluate(
				`(()=>{const fig=start({tokens:{'--ink':'blue'}});fig.setTokens({'--ink':undefined});return fig.root.style.getPropertyValue('--ink')})()`,
			),
		).toBe("blue");
	});
}, 30000);

test("sidebar-only fragments are identified by name; explicit ids need no warning", async () => {
	const { warnings } = await packSource(
		'---\nnavigation: sidebar\n---\n[Jump](#alpha) [End](#done%3A1)\n\n## Alpha\n\n<div id="done:1"/>',
		{ inline: true },
	);
	expect(warnings.join(" ")).toContain("#alpha");
	expect(warnings.join(" ")).not.toContain("#done");
});

test("reject a View an island can reveal", async () => {
	await expect(clientLesson('<View name="extra">Next</View>')).rejects.toThrow(/inline.*View/);
});
test("warn for a note an island can reveal", async () => {
	expect(
		(
			await clientLesson(
				'<Question name="first" options={["A","B"]} legend="First?" note={false}/>',
			)
		).warnings,
	).toEqual([]);
	const { warnings } = await clientLesson(
		'<Question name="first" options={["A","B"]} legend="First?" note/>',
	);
	expect(warnings).toEqual([expect.stringContaining("notes")]);
});
test("ordinary function arguments are not JSX tags", async () => {
	await expect(clientLesson('<style>{"p{color:red}"}</style>')).rejects.toThrow(/inline.*style/);
	expect((await clientLesson('pick("style", {a:1})')).warnings).toEqual([]);
});
