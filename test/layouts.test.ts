import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CheckResult } from "../skills/explainer/src/check.ts";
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

test("a minor section keeps a column for its heading, and without one stands on the column's start", async () => {
	const file = await pack(
		"minor",
		'---\ntitle: Minor\n---\n# Minor\n\n<p id="text">Text.</p>\n\n<section class="minor">\n\n## Method\n\n<p id="headed">How.</p>\n\n</section>\n\n<section class="minor"><p id="bare">Sources.</p></section>\n',
	);
	const [text = 0, headed = 0, bare] = await inPage(file, (cdp) =>
		cdp.evaluate<number[]>(
			`["text", "headed", "bare"].map((id) => document.getElementById(id).getBoundingClientRect().left)`,
		),
	);
	expect(headed).toBeGreaterThan(text + 200);
	expect(bare).toBe(text);
}, 30_000);

const pinnedPage = scrollyPage.replace('<div class="scrolly">', '<div class="scrolly pinned">');

const chain = readFileSync(join(import.meta.dir, "fixtures/scrolly-chain/page.mdx"), "utf8");

test("compact: captions and their Mermaid nodes share a centred row throughout a page scroll", async () => {
	const file = await pack("rows", chain);
	const rows = `(async () => {
		const panel = document.querySelector(".scrolly .mermaid");
		const items = [...document.querySelectorAll("[data-captions] li")];
		const box = el => el.getBoundingClientRect();
		const centre = el => box(el).top + box(el).height / 2;
		const node = li => panel.querySelector('svg:not([data-phone]) .pele-node[data-ref="' + li.dataset.refs + '"]');
		const left = box(items[0]).left;
		const right = Math.max(...items.map(li => box(node(li)).right));
		const gap = Math.min(...items.map(li => box(node(li)).left - box(li).right));
		const drift = [];
		const max = document.documentElement.scrollHeight - innerHeight;
		for (const y of [0, max / 2, max]) {
			scrollTo(0, y);
			await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
			for (const li of items) drift.push(Math.abs(centre(li) - centre(node(li))));
		}
		return {
			aligned: Math.max(...drift) < 1,
			centred: Math.abs((left + right) / 2 - innerWidth / 2) < 16,
			close: gap > 0 && gap < 80,
			oneScroll: panel.scrollHeight <= panel.clientHeight + 1 && getComputedStyle(panel).position !== "sticky",
		};
	})()`;
	for (const height of [480, 900]) {
		const result = await inPage(file, (cdp) => cdp.evaluate(rows, true), {
			width: 1440,
			height,
			mobile: false,
		});
		expect(result).toEqual({ aligned: true, centred: true, close: true, oneScroll: true });
	}
});

test("compact: refresh rechecks reordered refs and replacement captions of the same size", async () => {
	const file = await pack("chain-refresh", chain);
	await inPage(file, async (cdp) => {
		const states = await cdp.evaluate(
			`(async () => {
 const root = document.querySelector('[data-stepper]');
 const list = root.querySelector('[data-captions]');
 const copy = list.cloneNode(true);
 const refresh = async () => {
 Steps.refresh(root);
 await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
 return root.hasAttribute('data-aligned');
 };
 const before = await refresh();
 const [a,b] = list.children;
 [a.dataset.refs,b.dataset.refs] = [b.dataset.refs,a.dataset.refs];
 const reversed = await refresh();
 list.replaceWith(copy);
 const restored = await refresh();
 copy.firstElementChild.dataset.refs = 'bus';
 return [before,reversed,restored,await refresh()];
 })()`,
			true,
		);
		expect(states).toEqual([true, false, true, false]);
	});
}, 30_000);

test("compact: keys scroll to their pair and the player stays when one pixel cannot reach all eight steps", async () => {
	const file = await pack("chain-keys", chain);
	await inPage(
		file,
		async (cdp) => {
			const keyed = await cdp.evaluate(
				`(async () => {
			const root = document.querySelector("[data-stepper]");
			const frame = () => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
			root.focus({preventScroll: true});
			const seen = [];
			for (const key of ["End", "ArrowLeft", "Home", "ArrowRight"]) {
				root.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
				await frame();
				scrollBy(0, 1);
				await frame();
				const li = root.querySelector("li.is-now");
				const box = li.getBoundingClientRect();
				if (box.top >= 0 && box.bottom <= innerHeight) seen.push(li.dataset.refs);
			}
			return seen;
		})()`,
				true,
			);
			expect(keyed).toEqual(["cloud", "adapter", "sensor", "bus"]);
			const height = await cdp.evaluate<number>("document.documentElement.scrollHeight - 1");
			await cdp.send("Emulation.setDeviceMetricsOverride", {
				width: 1440,
				height,
				mobile: false,
				deviceScaleFactor: 1,
			});
			const visible = await cdp.evaluate(
				`(async () => {
			const player = document.querySelector(".player");
			const frames = [];
			for (let i = 0; i < 5; i++) {
				await new Promise(ok => requestAnimationFrame(ok));
				frames.push(player.offsetHeight > 0);
			}
			return frames;
		})()`,
				true,
			);
			expect(visible).toEqual([true, true, true, true, true]);
			const selected = await cdp.evaluate(
				`(async () => {
    const root = document.querySelector('[data-stepper]');
    root.dispatchEvent(new KeyboardEvent('keydown', {key:'Home', bubbles:true}));
    root.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true}));
    const now = performance.now();
    performance.now = () => now + 2000;
    scrollTo(0, 1);
    dispatchEvent(new Event('scroll'));
    await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
    return root.querySelector('li.is-now').dataset.refs;
   })()`,
				true,
			);
			expect(selected).toBe("bus");
		},
		{ width: 1440, height: 480, mobile: false },
	);
});

test("compact: scrolling the page reveals every lit node of a tall Mermaid chain (#366)", async () => {
	const file = await pack("chain", chain);
	const sweep = `(async () => {
		const panel = document.querySelector(".scrolly .mermaid");
		const svg = panel.querySelector("svg");
		const visible = new Set();
		const max = document.documentElement.scrollHeight - innerHeight;
		for (let y = 0; y < max + 24; y += 24) {
			scrollTo(0, y);
			await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
			const node = svg.querySelector('.pele-node[data-state~="now"]');
			const box = node.getBoundingClientRect();
			const pin = panel.getBoundingClientRect();
			const px = parseFloat(getComputedStyle(node.querySelector("text")).fontSize) * svg.getScreenCTM().a;
			if (px >= 13 && box.top >= Math.max(0, pin.top) && box.bottom <= Math.min(innerHeight, pin.bottom)) {
				visible.add(node.dataset.ref);
			}
		}
		return { visible: [...visible], fits: panel.scrollHeight <= panel.clientHeight + 1 };
	})()`;
	for (const height of [480, 900]) {
		const seen = await inPage(file, (cdp) => cdp.evaluate(sweep, true), {
			width: 1440,
			height,
			mobile: false,
		});
		expect(seen).toEqual({
			visible: ["sensor", "bus", "device", "pipeline", "window", "outbox", "adapter", "cloud"],
			fits: true,
		});
	}
});

test("a short pin caps the stage enlargement without shrinking below the readable minimum", async () => {
	const source = scrollyPage
		.replace('class="scrolly"', 'class="scrolly pinned"')
		.replace(/<svg .*<\/svg>/, "```mermaid\nflowchart TB\n A --> B\n```");
	const file = await pack("small-stage", source);
	await inPage(
		file,
		async (cdp) => {
			const height = await cdp.evaluate<number>(`(() => {
 const panel = document.querySelector('.mermaid');
 panel.style.setProperty('--reader-offset', '40px');
 return panel.querySelector('svg').getBoundingClientRect().height;
 })()`);
			expect(height).toBeLessThanOrEqual(149);
			expect(height).toBeGreaterThan(100);
		},
		{ width: 1440, height: 300, mobile: false },
	);
});

test("check warns only where the scrolly pin cuts off the drawing at its readable minimum", async () => {
	const file = await pack("short-pin", chain.replace('class="scrolly"', 'class="scrolly pinned"'));
	// At 562px only bottom padding scrolls. At 480px the last node needs that scroll too.
	const result = await runCli([
		"check",
		file,
		"--quick",
		"--viewport",
		"1440x562",
		"--viewport",
		"1440x480",
		"--json",
	]);
	expect(result.code).toBe(0);
	const { shots } = JSON.parse(result.stdout) as CheckResult;
	const clipped = shots.filter((shot) =>
		shot.warnings.some((w) => w.includes("scrolly") && w.includes("cut off")),
	);
	expect(clipped.map((shot) => shot.viewport)).toEqual(["1440x480"]);
}, 30_000);

test("the B-tree split keeps both trees and their captions in order throughout the scroll", async () => {
	const file = dir.path("btree.html");
	const source = join(import.meta.dir, "../examples/btree-index/page.mdx");
	expect((await runCli(["pack", source, "-o", file])).code).toBe(0);
	// The tree spacing must not make pack omit the page's two plots when scripts are off.
	const drawn = readFileSync(file, "utf8").match(
		/<div class="plot-area"[^>]*><div class="chart-drawn"[^>]*><svg/g,
	);
	expect(drawn ?? []).toHaveLength(2);
	const sweep = `(async () => {
			const root = document.querySelector('.scrolly [data-stepper]');
			const top = root.getBoundingClientRect().top + scrollY;
			const steps = new Set();
			const gaps = [];
			const seen = new Set();
			const faded = new Set();
			for (let offset = -innerHeight * 0.85; offset <= root.offsetHeight; offset += 40) {
				scrollTo(0, top + offset);
				await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
				const stage = root.firstElementChild.getBoundingClientRect();
				const boxes = [...root.querySelectorAll('.tree-diagram > svg, figcaption')]
					.map(el => el.getBoundingClientRect()).filter(box => box.height);
				if (boxes.length !== 4) throw Error('Expected two trees and two captions');
				for (let i = 1; i < boxes.length; i++) gaps.push(boxes[i].top - boxes[i-1].bottom);
				boxes.forEach((box,i) => {
					if (box.top >= 0 && box.bottom <= Math.min(innerHeight,stage.bottom + 1)) seen.add(i);
				});
				for (const term of root.querySelectorAll('[data-captions] [data-ref]')) {
					if (getComputedStyle(term).opacity !== '1') faded.add(term.textContent);
				}
				steps.add([...root.querySelectorAll('[data-captions] li')].findIndex(li => li.classList.contains('is-now')) + 1);
			}
			return { steps: [...steps], ordered: Math.min(...gaps) >= 0, seen: seen.size, faded: [...faded] };
		})()`;
	for (const height of [400, 900]) {
		const result = await inPage(file, (cdp) => cdp.evaluate(sweep, true), {
			width: 1440,
			height,
			mobile: false,
		});
		expect(result).toEqual({ steps: [1, 2, 3, 4], ordered: true, seen: 4, faded: [] });
	}
}, 30_000);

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

/**
 * Scrolls a page whose block has the sticky figure, and says where the step changes fall against the figure's pin: the scroll
 * range the steps may use (the pin span, widened to three quarters of a window), the step shown at its start and at its end,
 * and the scroll of each change.
 */
const RANGE = `(async () => {
	const frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
	const root = document.querySelector('.scrolly [data-stepper]');
	const items = [...root.querySelectorAll('[data-captions] > li')];
	const figure = [...root.children].find((el) => getComputedStyle(el).position === 'sticky');
	const now = () => items.findIndex((li) => li.classList.contains('is-now')) + 1;
	const max = document.documentElement.scrollHeight - innerHeight;
	scrollTo(0, 0);
	await frame();
	const box = root.getBoundingClientRect();
	const pin = parseFloat(getComputedStyle(figure).top);
	const span = [box.top - pin, box.bottom - pin - figure.getBoundingClientRect().height];
	const wide = Math.max(0, 0.75 * innerHeight - (span[1] - span[0])) / 2;
	const lo = Math.max(0, span[0] - wide);
	const hi = Math.min(max, span[1] + wide);
	const changes = [];
	for (let y = 0; y <= max; y += 40) {
		scrollTo(0, y);
		await frame();
		if (now() !== changes.at(-1)?.step) changes.push({ step: now(), y });
	}
	scrollTo(0, lo);
	await frame();
	const atStart = now();
	scrollTo(0, hi);
	await frame();
	return { tag: figure.tagName, lo, hi, atStart, atEnd: now(), changes, max };
})()`;

for (const [name, repeat] of [
	["taller than the window", 10],
	["a little taller than its figure", 2],
] as const) {
	test(`compact: with captions ${name}, the steps run within the figure's pin, first to last`, async () => {
		const text = "The backlog is a long story that takes many lines at the column width. ".repeat(
			repeat,
		);
		const source = scrollyPage
			.replace("Text before the steps.", filler)
			.replace(JSON.stringify(captions), JSON.stringify(captions.map((c) => `${c} ${text}`)))
			.replace("<svg viewBox", '<svg style="display:block" viewBox');
		const output = await pack(`compact-pin-${repeat}`, source);
		const run = await inPage(output, (cdp) => cdp.evaluate<Range>(RANGE, true), {
			width: 1440,
			height: 900,
			mobile: false,
		});
		expect(run.tag).toBe("svg");
		expect(run.hi).toBeGreaterThan(run.lo);
		expect(run.atStart).toBe(1);
		expect(run.atEnd).toBe(4);
		const changes = run.changes.slice(1);
		expect(changes.map((c) => c.step)).toEqual([2, 3, 4]);
		for (const { y } of changes) {
			expect(y).toBeGreaterThanOrEqual(run.lo - 40);
			expect(y).toBeLessThanOrEqual(run.hi + 40);
		}
		// Equal captions share the range equally: step n begins a quarter of it after the step before.
		for (const { step, y } of changes) {
			const at = run.lo + ((step - 1) / 4) * (run.hi - run.lo);
			expect(Math.abs(y - at)).toBeLessThanOrEqual(0.1 * (run.hi - run.lo) + 40);
		}
	});
}

interface Range {
	tag: string;
	lo: number;
	hi: number;
	atStart: number;
	atEnd: number;
	changes: { step: number; y: number }[];
	max: number;
}
