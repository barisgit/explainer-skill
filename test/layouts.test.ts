import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { inPage, kitScriptsIn, runCli, scratch } from "./support.ts";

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

/** The layout files a packed page carries: layouts.css by its header comment, scrolly.js as a kit script. */
const carries = (file: string) => ({
	layouts: readFileSync(file, "utf8").includes("layouts: where a figure stands"),
	scrolly: kitScriptsIn(file).includes("scrolly"),
});

test("layouts.css and scrolly.js come only with a page that uses them", async () => {
	const plain = await pack("plain", scrollyPage.replace('<div class="scrolly">', "<div>"));
	expect(carries(plain)).toEqual({ layouts: false, scrolly: false });
	const scrolly = await pack("scrolly", scrollyPage);
	expect(carries(scrolly)).toEqual({ layouts: true, scrolly: true });
	const side = await pack(
		"side",
		'---\ntitle: Side\n---\n# Side\n\n<figure class="fig"><svg viewBox="0 0 10 10" /><p class="fig-side">Key</p></figure>\n',
	);
	expect(carries(side)).toEqual({ layouts: true, scrolly: false });
});

const pinnedPage = scrollyPage.replace('<div class="scrolly">', '<div class="scrolly pinned">');

/** The step shown, the captions shown, and whether the player shows, after scrolling caption `at` (1-based) to the window's 60%. */
type Read = { step: number; shown: number; player: boolean };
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

test("pinned: from 56rem the caption crossing 60% of the window is the step; keys scroll to theirs; a phone and print get the plain Stepper", async () => {
	const output = await pack("scrolly-run", pinnedPage);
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

/** Made-up paragraphs that make the page scroll before or after the compact block. */
const filler = Array.from(
	{ length: 8 },
	(_, i) =>
		`Paragraph ${i + 1} of the surrounding text, long enough to take a few lines at the reading width so the page scrolls past the steps.`,
).join("\n\n");

/**
 * The steps a reader passes scrolling the page from its top to its end in 40 px moves (each change once), the gap between two
 * captions, and whether the player shows.
 */
const PASS = `(async () => {
	const frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
	const root = document.querySelector('.scrolly [data-stepper]');
	const items = [...root.querySelectorAll('[data-captions] > li')];
	const now = () => items.findIndex((li) => li.classList.contains('is-now')) + 1;
	const max = document.documentElement.scrollHeight - innerHeight;
	scrollTo(0, 0);
	await frame();
	const seen = [now()];
	for (let y = 40; y < max + 40; y += 40) {
		scrollTo(0, Math.min(y, max));
		await frame();
		if (now() !== seen.at(-1)) seen.push(now());
	}
	return {
		seen,
		gap: Math.round(items[1].getBoundingClientRect().top - items[0].getBoundingClientRect().bottom),
		player: getComputedStyle(root.querySelector('.player')).display !== 'none',
	};
})()`;

test("compact: captions at their natural spacing, and every step from the first to the last as the page scrolls, the block at its top or its end", async () => {
	const near = {
		top: await pack("compact-top", scrollyPage.replace("Text after the steps.", filler)),
		end: await pack("compact-end", scrollyPage.replace("Text before the steps.", filler)),
	};
	for (const output of Object.values(near)) {
		const pass = await inPage(output, (cdp) =>
			cdp.evaluate<{ seen: number[]; gap: number; player: boolean }>(PASS, true),
		);
		expect(pass.seen).toEqual([1, 2, 3, 4]);
		expect(pass.gap).toBeLessThan(40);
		expect(pass.player).toBe(false);
	}
});

test("compact: a key scrolls to where its step shows; a page too short to scroll keeps the player; phone and print get the plain Stepper", async () => {
	const output = await pack("compact-keys", scrollyPage.replace("Text after the steps.", filler));
	const { keyed, narrow, wide } = await inPage(output, async (cdp) => {
		const keyed = await cdp.evaluate<unknown[]>(
			`(async () => {
			const root = document.querySelector('.scrolly [data-stepper]');
			const items = [...root.querySelectorAll('[data-captions] > li')];
			const seen = [];
			root.focus();
			for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft']) {
				root.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
				await new Promise((ok) => setTimeout(ok, 100));
				const y = scrollY;
				// A nudge of the scroll leaves the step where the key put it: the page scrolled to that step's own stretch.
				scrollBy(0, 1);
				await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
				seen.push([items.findIndex((li) => li.classList.contains('is-now')) + 1, y > 0]);
			}
			return seen;
		})()`,
			true,
		);
		// Crossing 56rem by resize: the plain Stepper keeps the step, and wide again the step follows the scroll.
		const size = (width: number) =>
			cdp.send("Emulation.setDeviceMetricsOverride", {
				width,
				height: 800,
				deviceScaleFactor: 1,
				mobile: false,
			});
		await size(800);
		const narrow = await cdp.evaluate<Read>(READ(0), true);
		await size(1200);
		const wide = await cdp.evaluate<Read>(READ(0), true);
		await cdp.evaluate("scrollBy(0, 1)");
		const nudged = await cdp.evaluate<Read>(READ(0), true);
		return { keyed, narrow, wide: { ...wide, steady: wide.step === nudged.step } };
	});
	expect(narrow).toEqual({ step: 3, shown: 1, player: true });
	expect(wide).toEqual({ step: 3, shown: 4, player: false, steady: true });
	expect(keyed).toEqual([
		[2, true],
		[3, true],
		[4, true],
		[3, true],
	]);
	const short = await pack("compact-short", scrollyPage);
	// No scroll to step by: the Stepper keeps its opening step (the last) and its player.
	const still = await inPage(short, async (cdp) => ({
		read: await cdp.evaluate(READ(0), true),
		scrolls: await cdp.evaluate("document.documentElement.scrollHeight > innerHeight"),
	}));
	expect(still).toEqual({ read: { step: 4, shown: 4, player: true }, scrolls: false });
	const printed = await inPage(output, async (cdp) => {
		await cdp.send("Emulation.setEmulatedMedia", { media: "print" });
		return cdp.evaluate(`(() => {
			const root = document.querySelector('.scrolly [data-stepper]');
			return {
				captions: [...root.querySelectorAll('[data-captions] > li')].filter((li) => getComputedStyle(li).display !== 'none').length,
				faded: [...root.querySelectorAll('[data-step]')].filter((el) => getComputedStyle(el).opacity !== '1').length,
			};
		})()`);
	});
	expect(printed).toEqual({ captions: 4, faded: 0 });
	const phone = await inPage(output, (cdp) => cdp.evaluate(READ(0), true), {
		width: 390,
		height: 844,
		mobile: true,
	});
	expect(phone).toEqual({ step: 4, shown: 1, player: true });
});

test("compact: with captions taller than the window, each step changes while the figure stands whole on screen", async () => {
	const long = "The backlog is a long story that takes many lines at the column width. ".repeat(10);
	const tall = scrollyPage
		.replace("Text before the steps.", filler)
		.replace(JSON.stringify(captions), JSON.stringify(captions.map((text) => `${text} ${long}`)));
	const output = await pack("compact-tall", tall);
	const changes = await inPage(
		output,
		(cdp) =>
			cdp.evaluate<{ step: number; whole: boolean }[]>(
				`(async () => {
			const frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
			const root = document.querySelector('.scrolly [data-stepper]');
			const items = [...root.querySelectorAll('[data-captions] > li')];
			const figure = [...root.children].find((el) => getComputedStyle(el).position === 'sticky');
			const now = () => items.findIndex((li) => li.classList.contains('is-now')) + 1;
			const max = document.documentElement.scrollHeight - innerHeight;
			const out = [];
			for (let y = 0; y <= max; y += 20) {
				scrollTo(0, y);
				await frame();
				if (now() !== out.at(-1)?.step) {
					const r = figure.getBoundingClientRect();
					out.push({ step: now(), whole: r.top >= 0 && r.bottom <= innerHeight });
				}
			}
			return out;
		})()`,
				true,
			),
		{ width: 1440, height: 700, mobile: false },
	);
	expect(changes.map((c) => c.step)).toEqual([1, 2, 3, 4]);
	expect(changes.slice(1).every((c) => c.whole)).toBe(true);
});
