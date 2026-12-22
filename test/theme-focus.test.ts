import { afterAll, expect, test } from "bun:test";
import {
	FRAMES,
	inPage,
	onPixels,
	packAndRun,
	packedMdx,
	pageContract,
	scratch,
	WIDTHS,
} from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);
const HEAD = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="kit:theme.css"></head><body><main class="page">`;

test("contents links keep their focus outline inside the rail's scroll clips", async () => {
	const page = `${HEAD}<nav class="toc is-open"><button class="toc-toggle" aria-expanded="true">Contents</button><ol>${Array.from({ length: 40 }, (_, i) => `<li><a href="#s${i}">Section ${i}</a></li>`).join("")}</ol></nav></main><script>
${pageContract({
	"keyboard focus is visible and not clipped": `(() => {
			const links = document.querySelectorAll(".toc a");
			return [links[0], links[links.length - 1]].every(link => {
				link.focus();
				const style = getComputedStyle(link);
				if (!link.matches(":focus-visible") || style.outlineStyle === "none") return false;
				const edge = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
				const box = link.getBoundingClientRect();
				for (let parent = link.parentElement; parent; parent = parent.parentElement) {
					const clip = getComputedStyle(parent);
					const bounds = parent.getBoundingClientRect();
					if (clip.overflowX !== "visible" && (box.left - edge < bounds.left - 1 || box.right + edge > bounds.right + 1)) return false;
					if (clip.overflowY !== "visible" && (box.top - edge < bounds.top - 1 || box.bottom + edge > bounds.bottom + 1)) return false;
				}
				return true;
			});
		})()`,
})}</script></body></html>`;
	expect(await packAndRun(dir, "rail-focus", page)).toEqual([]);
}, 30_000);

/** Focuses the slider from the keyboard and returns the box its ring (what focusing changed on screen) fills, beside the slider's. */
const RING = `(before) => (after) => {
	const { width, data } = after;
	let [top, bottom] = [Infinity, -1];
	for (let i = 0; i < data.length; i += 4) {
		if (Math.abs(data[i] - before[i]) + Math.abs(data[i + 1] - before[i + 1]) + Math.abs(data[i + 2] - before[i + 2]) > 96) {
			const y = Math.floor(i / 4 / width);
			top = Math.min(top, y);
			bottom = Math.max(bottom, y + 1);
		}
	}
	return [top, bottom];
}`;

for (const look of ["neutral", "instrument"]) {
	test(`${look}: a focused slider's ring clears its caption, and its whole box still takes a click`, async () => {
		const file = await packedMdx(
			dir,
			`slider-ring-${look}`,
			`${look === "neutral" ? "" : `---\nlook: ${look}\n---\n`}import { Slider } from "kit";\n\n# Payload\n\n<Slider id="payload" label="Payload, gigabytes" min={0} max={100} step={1} value={40} text="40 GB" />\n`,
		);
		for (const viewport of WIDTHS) {
			await inPage(
				file,
				async (cdp) => {
					const box = await cdp.evaluate<{
						clip: { x: number; y: number; width: number; height: number };
						caption: number;
						top: number;
						bottom: number;
						hits: boolean;
					}>(`(() => {
					const input = document.getElementById("payload");
					const r = input.getBoundingClientRect(), f = input.closest(".field").getBoundingClientRect();
					const y = Math.floor(f.top) - 8;
					return {
						clip: { x: Math.floor(f.left) - 8, y, width: Math.ceil(f.width) + 16, height: Math.ceil(f.height) + 16 },
						caption: input.closest(".field").querySelector("span").getBoundingClientRect().bottom - y,
						top: r.top - y,
						bottom: r.bottom - y,
						hits: [r.top + 1, r.bottom - 1].every((at) => document.elementFromPoint(r.left + r.width / 2, at) === input),
					};
				})()`);
					await onPixels(cdp, box.clip, "({ data }) => { window.before = data; }");
					await cdp.evaluate(
						`document.getElementById("payload").focus({ focusVisible: true }), ${FRAMES}`,
						true,
					);
					const [top = 0, bottom = 0] = await onPixels<number[]>(
						cdp,
						box.clip,
						`(${RING})(window.before)`,
					);
					expect(box.hits).toBe(true);
					expect(bottom - top).toBeGreaterThan(20);
					expect(top - box.caption).toBeGreaterThanOrEqual(4);
					expect(bottom).toBeLessThanOrEqual(box.bottom);
				},
				viewport,
			);
		}
	}, 30_000);
}

test("a choice's cell and a tab draw their focus ring inside, so nothing that scrolls or clips around them cuts it", async () => {
	const file = await packedMdx(
		dir,
		"cell-ring",
		`import { Choice, Stepper } from "kit";

export const Tabs = ({ n = 2 }) => <div role="tablist">{Array.from({ length: n }, (_, i) => <button type="button" role="tab">Temperature {i}</button>)}</div>;
export const Pick = ({ id }) => <><Choice id={id} label="Time" texts={["Morning", "Evening"]} value={0} /><Tabs /></>;

# Rings

<Tabs n={14} />

<figure class="fig"><Pick id="figure" /><p>Text</p></figure>

<div class="beside">
<div>Text</div>
<div><Pick id="beside" /></div>
</div>

<div class="scrolly">
<Stepper captions={["One", "Two"]}><div><Pick id="pinned" /></div></Stepper>
</div>

<div class="scroll"><Pick id="scroll" /></div>
`,
	);
	const cut = await inPage(file, (cdp) =>
		cdp.evaluate<string[]>(`(() => {
			const cut = [];
			for (const control of document.querySelectorAll(".seg input, [role=tab]:is(:first-child, :last-child)")) {
				control.focus({ focusVisible: true });
				control.scrollIntoView({ block: "nearest", inline: "nearest" });
				const cell = control.matches("input") ? control.nextElementSibling : control, style = getComputedStyle(cell);
				const reach = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset), box = cell.getBoundingClientRect();
				if (style.outlineStyle !== "solid") cut.push("no ring on " + cell.textContent);
				for (let up = cell.parentElement; up; up = up.parentElement) {
					const r = up.getBoundingClientRect();
					if (getComputedStyle(up).overflowX !== "visible" && (box.left - reach < r.left - 0.5 || box.right + reach > r.right + 0.5)) cut.push(cell.textContent + " in " + (up.className || up.role));
				}
			}
			return cut;
		})()`),
	);
	expect(cut).toEqual([]);
}, 30_000);
