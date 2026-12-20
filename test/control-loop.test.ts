import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { inPage, packedMdx, packMdx, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const page = `import { ControlLoop } from "kit";

# Motor speed

<ControlLoop id="speed" label="Subtract measured speed from the target" controller="C(s)" plant="G(s)" sensor="H(s)" />

The <span data-ref="speed.feedback">return path</span> carries the measurement.
`;

test("the loop packs with a distinct ref for each signal, junction, block and return path", async () => {
	const { result, output } = await packMdx(dir, "loop", page);
	expect(result.code).toBe(0);
	expect(result.stdout).not.toContain("warning:");
	const html = readFileSync(output, "utf8");
	const svg =
		html.match(
			/<svg [^>]*aria-label="Subtract measured speed from the target"[\s\S]*?<\/svg>/,
		)?.[0] ?? "";
	expect([...svg.matchAll(/data-ref="speed\.([^"]+)"/g)].map((hit) => hit[1]).sort()).toEqual([
		"controller",
		"drive",
		"error",
		"feedback",
		"input",
		"output",
		"plant",
		"sensor",
		"sum",
	]);
	for (const text of ["C(s)", "G(s)", "H(s)", "+", "−"]) {
		expect(svg).toContain(`>${text}</text>`);
	}
});

test("an author SVG with the same class still warns about orphan refs", async () => {
	const { result } = await packMdx(
		dir,
		"orphan",
		`${page}\n<svg class="control-loop"><g data-ref="typo" /></svg>`,
	);
	expect(result.stdout).toContain('data-ref="typo" is the only element');
});

const measure = `(() => {
	const svg = document.querySelector("svg.dg");
	const box = el => el.getBoundingClientRect();
	const part = ref => svg.querySelector('[data-ref="speed.' + ref + '"]');
	const sum = box(part("sum").querySelector("circle"));
	const sign = text => box([...part("sum").querySelectorAll("text")].find(el => el.textContent === text));
	const plus = sign("+"), minus = sign("−");
	const fits = [...svg.querySelectorAll("rect")].every(rect => {
		const name = box(rect.parentElement.querySelector("text"));
		return box(rect).left < name.left && name.right < box(rect).right;
	});
	const [toSensor, toSum] = [...part("feedback").querySelectorAll("path[fill=none]:not(.hit)")].map(box);
	const sensor = box(part("sensor").querySelector("rect"));
	const touches = (a, b) => Math.abs(a - b) < 0.5;
	document.querySelector('span[data-ref="speed.feedback"]').click();
	return {
		readable: [...svg.querySelectorAll("text")].every(el => parseFloat(getComputedStyle(el).fontSize) * el.getScreenCTM().a >= 13),
		fits: fits && svg.parentElement.scrollWidth <= svg.parentElement.clientWidth,
		positive: plus.right < sum.left && plus.bottom < sum.top + sum.height / 2,
		negative: minus.top > sum.bottom && minus.right < sum.left + sum.width / 2,
		closed: touches(toSensor.top, sum.top + sum.height / 2) && touches(toSensor.left, sensor.right)
			&& touches(sensor.left, toSum.right) && touches(toSum.top, sum.bottom) && touches(toSum.left, sum.left + sum.width / 2),
		lit: [...svg.querySelectorAll(".is-lit")].map(el => el.dataset.ref),
	};
})()`;

test("the signs sit by the incoming arrows, transfer names fit and prose lights the return path", async () => {
	const file = await packedMdx(dir, "sizes", page);
	for (const width of [390, 1440]) {
		const result = await inPage(file, (cdp) => cdp.evaluate(measure, true), {
			width,
			height: 844,
			mobile: width === 390,
		});
		expect(result).toEqual({
			readable: true,
			fits: true,
			positive: true,
			negative: true,
			closed: true,
			lit: ["speed.feedback"],
		});
	}
}, 30_000);

test("full-width labels fit their blocks and a narrow print column keeps the whole loop", async () => {
	const file = await packedMdx(dir, "paper", page.replace("G(s)", "比例积分控制器"));
	await inPage(file, async (cdp) => {
		const sizes = `(() => {
			const svg = document.querySelector("svg.control-loop");
			svg.parentElement.style.width = "240px";
			const plant = svg.querySelector('[data-ref="speed.plant"]');
			const label = plant.querySelector("text").getBBox();
			const block = plant.querySelector("rect").getBBox();
			return [svg.clientWidth <= svg.parentElement.clientWidth, block.width >= 7 * 13 + 12 && label.width < block.width];
		})()`;
		expect(await cdp.evaluate(sizes)).toEqual([false, true]);
		await cdp.send("Emulation.setEmulatedMedia", { media: "print" });
		expect(await cdp.evaluate(sizes)).toEqual([true, true]);
	});
});

test("positive unity feedback uses two plus signs and no sensor or controller", async () => {
	const html = readFileSync(
		await packedMdx(
			dir,
			"unity",
			`import { ControlLoop } from "kit";

# Positive feedback

<ControlLoop id="speed" label="Add the output to the reference" plant="K" sign="+" />`,
		),
		"utf8",
	);
	expect(html.match(/>\+<\/text>/g)).toHaveLength(2);
	expect(html).not.toMatch(/data-ref="speed\.(sensor|controller|drive)"/);
	expect(html).toContain('data-ref="speed.feedback"');
});

test("a mistyped feedback sign in MDX cannot silently reverse the loop", async () => {
	const { result } = await packMdx(dir, "sign", page.replace("plant=", 'sign="negative" plant='));
	expect(result.stderr).toContain("ControlLoop");
	expect(result.stderr).toContain("sign");
	expect(result.code).not.toBe(0);
});
