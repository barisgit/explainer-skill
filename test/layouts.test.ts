import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { inPage, runCli, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const captions = [
	"The queue is empty.",
	"A burst arrives.",
	"Workers catch up.",
	"The backlog clears.",
];
const scrollyPage = `---
title: Scrolly
---
import { Stepper } from "kit";

# Scrolly

Text before the steps.

<div class="scrolly">

<Stepper captions={${JSON.stringify(captions)}}>

<svg viewBox="0 0 100 40"><rect data-step="1" width="20" height="20" /><rect data-step="2" x="25" width="20" height="20" /><rect data-step="3" x="50" width="20" height="20" /><rect data-step="4" x="75" width="20" height="20" /></svg>

</Stepper>

</div>

Text after the steps.
`;

async function pack(name: string, source: string): Promise<string> {
	const output = dir.path(`${name}.html`);
	const result = await runCli(["pack", dir.write(`${name}/page.mdx`, source), "-o", output]);
	expect(result.stderr).toBe("");
	expect(result.code).toBe(0);
	return output;
}

/** The kit files a packed page carries, by the header comments pack keeps in front of them. */
const carries = (html: string) => ({
	layouts: html.includes("layouts: where a figure stands"),
	scrolly: html.includes("scrolly: a Stepper in"),
});

test("layouts.css and scrolly.js come only with a page that uses them", async () => {
	const plain = await pack("plain", scrollyPage.replace('<div class="scrolly">', "<div>"));
	expect(carries(readFileSync(plain, "utf8"))).toEqual({ layouts: false, scrolly: false });
	const scrolly = await pack("scrolly", scrollyPage);
	expect(carries(readFileSync(scrolly, "utf8"))).toEqual({ layouts: true, scrolly: true });
	const side = await pack(
		"side",
		'---\ntitle: Side\n---\n# Side\n\n<figure class="fig"><svg viewBox="0 0 10 10" /><p class="fig-side">Key</p></figure>\n',
	);
	expect(carries(readFileSync(side, "utf8"))).toEqual({ layouts: true, scrolly: false });
});

/** The step shown, the captions shown, and whether the player shows, after scrolling caption `at` (1-based) to the window's 60%. */
const READ = (at: number) => `(async () => {
	const root = document.querySelector('.scrolly [data-stepper]');
	const items = [...root.querySelectorAll('[data-captions] > li')];
	const target = items[${at} - 1];
	if (target) scrollBy(0, target.getBoundingClientRect().top - innerHeight * 0.6 + 2);
	await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
	return {
		step: items.findIndex((li) => li.classList.contains('is-now')) + 1,
		shown: items.filter((li) => { const s = getComputedStyle(li); return s.display !== 'none' && s.visibility !== 'hidden'; }).length,
		player: getComputedStyle(root.querySelector('.player')).display !== 'none',
	};
})()`;

test("from 56rem the captions are the text and scrolling sets the step; keys scroll to theirs; a phone and print get the plain Stepper", async () => {
	const output = await pack("scrolly-run", scrollyPage);
	const wide = await inPage(output, async (cdp) => {
		const seen: unknown[] = [];
		for (const at of [0, 2, 4, 3]) {
			seen.push(await cdp.evaluate(READ(at), true));
		}
		// The reader's key: the stepper moves and the page scrolls its caption to the reading line.
		const keyed = await cdp.evaluate<boolean>(
			`(async () => {
			const root = document.querySelector('.scrolly [data-stepper]');
			root.focus();
			root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
			await new Promise((ok) => setTimeout(ok, 300));
			const li = root.querySelectorAll('[data-captions] > li')[3];
			const top = li.getBoundingClientRect().top;
			return li.classList.contains('is-now') && Math.abs(top - innerHeight * 0.6) < 4;
		})()`,
			true,
		);
		// Print is the plain Stepper's: every caption, every part at full strength.
		await cdp.send("Emulation.setEmulatedMedia", { media: "print" });
		const printed = await cdp.evaluate(`(() => {
			const root = document.querySelector('.scrolly [data-stepper]');
			return {
				captions: [...root.querySelectorAll('[data-captions] > li')].filter((li) => getComputedStyle(li).display !== 'none').length,
				faded: [...root.querySelectorAll('[data-step]')].filter((el) => getComputedStyle(el).opacity !== '1').length,
				pinned: [...root.children].some((el) => getComputedStyle(el).position === 'sticky'),
			};
		})()`);
		return { seen, keyed, printed };
	});
	expect(wide.seen).toEqual([
		{ step: 1, shown: 4, player: false },
		{ step: 2, shown: 4, player: false },
		{ step: 4, shown: 4, player: false },
		{ step: 3, shown: 4, player: false },
	]);
	expect(wide.keyed).toBe(true);
	expect(wide.printed).toEqual({ captions: 4, faded: 0, pinned: false });
	const phone = await inPage(output, (cdp) => cdp.evaluate(READ(0), true), {
		width: 390,
		height: 844,
		mobile: true,
	});
	expect(phone).toEqual({ step: 4, shown: 1, player: true });
});
