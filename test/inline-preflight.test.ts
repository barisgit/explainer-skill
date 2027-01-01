import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { packSource } from "@fig/core";
import { inPage, scratch } from "./support.ts";

// Full Tailwind base builds, unmodified: v3 CLI with @tailwind base; v4 compile with
// theme.css in theme and preflight.css in base, in the default index.css layer order.
const dir = scratch();
afterAll(dir.cleanup);
const image =
	"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGNwaZytkt4AAAhKAmwSS1e5AAAAAElFTkSuQmCC";
const source = `---
reply: false
---
import {Question} from 'kit';
import {Play} from 'kit/icons';

<div id="sample" style={{width:500,position:"relative"}}>
<h2>Quantities</h2>
<h4>Example</h4>
<p>Choose <Play /> now. <a href="#sample">Repeat</a> <strong>this</strong> <small>test</small> H<sub>2</sub>O <sup>1</sup>.</p>

Area $A=\\pi r^2$.

<img width="80" height="40" alt="" src="${image}" />
<img height="30" alt="" src="${image}" />
<ul><li>One</li></ul>
<ol type="a"><li>First</li></ol>
<ol><li>Second</li></ol>
<details open><summary>More</summary><p>Details</p></details>
<hr /><p><code>count</code> <abbr title="minute">min</abbr></p>
<table cellPadding="3"><tbody><tr><th>Unit</th><td align="right">4</td></tr></tbody></table>
<input placeholder="Count" /><input type="number" /><input type="range" /><button type="button">Start</button><select><option>One</option></select>
<Question name="unit" legend="Which?" options={["A","B"]} answer="A">First</Question>
<Question name="pick" legend="Pick" options={["C","D"]} />
<Question name="many" legend="Several" options={["C","D"]} multiple />
<Question name="size" legend="Size" rows={[{size:"S"},{size:"M"}]} cols={[{head:"Size",value:"size"}]} />
<Question name="count" legend="Count" answer={2}>Two</Question>
<Question name="explain" legend="Explain">Answer</Question>
<Question name="comment" legend="Comment" />
</div>`;

// Compare every standard computed property at the same measure, not the host-dependent page frame.
const snapshot = `(()=>{
 const styles={};
 for (const [i,el] of [...document.querySelectorAll('#sample *')].entries()) {
  const pseudos=el.matches('summary')?['','::before','::after']:el.matches('input,textarea')?['','::placeholder']:[''];
  for(const pseudo of pseudos){
   const s=getComputedStyle(el,pseudo);
   for(const prop of s)if(!prop.startsWith('--'))styles[i+' '+el.localName+pseudo+' '+prop]=s.getPropertyValue(prop);
  }
 }
 return styles;
})()`;

type Styles = Record<string, string>;
test("no host CSS and both Tailwind preflights preserve standalone styles and presentational hints", async () => {
	const full = await packSource(source, {});
	const inline = await packSource(source, { inline: true });
	const expected = await inPage(dir.write("page.html", full.html), (cdp) =>
		cdp.evaluate<Styles>(snapshot),
	);
	expect(
		Object.entries(expected)
			.filter(([key]) => key.endsWith(" img width"))
			.map(([, value]) => value),
	).toEqual(["80px", "60px"]);
	const differences: Record<string, string[]> = {};
	for (const version of ["none", "3.4.17", "4.1.18"]) {
		const css =
			version === "none"
				? ""
				: readFileSync(join(import.meta.dir, "fixtures/tailwind", `${version}.css.txt`), "utf8");
		const html = `<!doctype html><html lang="en"><style>${css}</style><body><div id="slot"></div><script type="module">${inline.module}\nmount(document.querySelector('#slot'));</script></body></html>`;
		const actual = await inPage(dir.write("host.html", html), (cdp) =>
			cdp.evaluate<Styles>(snapshot),
		);
		const diff = new Set<string>();
		expect(Object.keys(actual).length).toBe(Object.keys(expected).length);
		for (const [key, value] of Object.entries(expected)) {
			if (actual[key] !== value) {
				diff.add(`${key.replace(/^\d+ /, "")}: ${value} → ${actual[key]}`);
			}
		}
		if (diff.size) {
			differences[version] = [...diff];
		}
	}
	expect(differences).toEqual({});
}, 30000);
