import { afterAll, expect, test } from "bun:test";
import { type Camera, scene } from "../skills/explainer/kit/components/scene.ts";
import { packedMdx, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

/**
 * A 400 by 200 view whose canvas records each fill and text as "fill <fillStyle>" and "text <text>", and whose theme gives a
 * token back as its colour, so a test reads which token was drawn when.
 */
function fakeView(camera?: Camera) {
	const drawn: string[] = [];
	const alphas: number[] = [];
	const state: { fillStyle?: unknown; globalAlpha?: number; [key: string | symbol]: unknown } = {};
	const record = (name: string) => (text?: unknown) => {
		if (name === "fill") {
			drawn.push(`fill ${String(state.fillStyle)}`);
			alphas.push(Number(state.globalAlpha ?? 1));
		} else if (name === "fillText") {
			drawn.push(`text ${String(text)}`);
		}
	};
	const ctx = new Proxy(state, {
		get: (target, key) => (key in target ? target[key] : record(String(key))),
	}) as unknown as CanvasRenderingContext2D;
	const view: Parameters<typeof scene>[0] = {
		ctx,
		w: 400,
		h: 200,
		theme: { color: (token) => token, rgb: () => [100, 100, 100], font: "Geist", dark: false },
		...(camera && { camera }),
	};
	return { view, drawn, alphas };
}

const FRONT: Camera = { yaw: 0, pitch: 0, distance: Number.POSITIVE_INFINITY };

test("at yaw 0 and pitch 0 x is right, y up and z toward the reader; one unit is zoom times a quarter of the short side", () => {
	const s = scene(fakeView().view, FRONT);
	expect(s.point([0, 0, 0])).toEqual([200, 100, 0]);
	expect(s.point([1, 0, 0])).toEqual([250, 100, 0]);
	expect(s.point([0, 1, 0])).toEqual([200, 50, 0]);
	expect(s.point([0, 0, 1])[2]).toBeGreaterThan(s.point([0, 0, -1])[2]);
	expect(scene(fakeView().view, { ...FRONT, zoom: 2 }).point([1, 0, 0])[0]).toBe(300);
});

test("fit scales and moves the scene so its points fill the canvas less the margin, whatever the zoom would give", () => {
	const s = scene(fakeView().view, FRONT, {
		fit: [
			[-1, 0, 0],
			[3, 0, 0],
			[0, 1, 0],
			[0, -1, 0],
		],
		margin: [10, 10, 10, 30],
	});
	// The points span 4 by 2 units; the canvas leaves 360 by 180 px: 90 px a unit, the span centred in that room.
	expect(s.point([-1, 0, 0])).toEqual([30 + (360 - 360) / 2, 100, 0]);
	expect(s.point([3, 0, 0])[0]).toBe(390);
	expect(s.point([0, 1, 0])[1]).toBe(10);
	expect(s.point([0, -1, 0])[1]).toBe(190);
});

test("an orbiting Sim's scene never grows past the size its authored camera gives the fit, and stays centred", () => {
	const bar: [number, number, number][] = [-2, 2].flatMap((x) =>
		[-0.5, 0.5].flatMap((y) => [-0.1, 0.1].map((z): [number, number, number] => [x, y, z])),
	);
	const side: Camera = { yaw: 90, pitch: 0, distance: Number.POSITIVE_INFINITY };
	const unit = (view: Parameters<typeof scene>[0]) => {
		const s = scene(view, side, { fit: bar, margin: 0 });
		return [s.point([0, 0, 0])[1] - s.point([0, 1, 0])[1], s.point([0, 0, 0])[0]];
	};
	// End on, the bar is 0.2 by 1 units: the fit alone fills the 200 px height with it.
	expect(unit(fakeView().view)).toEqual([200, 200]);
	// From the front the authored camera saw it 4 units wide in 400 px: 100 px a unit, kept as the reader turns it.
	expect(unit({ ...fakeView().view, authored: { yaw: 0, pitch: 0 } })).toEqual([100, 200]);
});

test("fade draws strokes fainter with depth, 1 - fade at the farthest depth drawn, and leaves faces whole", () => {
	const { view, alphas } = fakeView();
	const s = scene(view, FRONT, { fade: 0.6 });
	for (const z of [-1, 0, 1]) {
		s.dot([0, 0, z], 2, { fill: "--ink" });
	}
	s.poly(
		[
			[-1, -1, -2],
			[1, -1, -2],
			[1, 1, -2],
		],
		{ fill: "--face", shade: false },
	);
	s.flush();
	// Without a fit the cue spans the scene's depths, -2 (the face, which stays opaque) to 1: alpha 1 - 0.6 there, 1 at 1.
	expect(alphas.map((a) => +a.toFixed(2))).toEqual([1, 0.6, 0.8, 1]);
	// With a fit the cue spans the fit's depths instead, and a dot past them keeps its bounds: 1 - fade behind, 1 in front.
	const fitted = fakeView();
	const f = scene(fitted.view, FRONT, {
		fit: [
			[0, 0, -1],
			[0, 0, 1],
		],
		fade: 0.6,
	});
	for (const z of [-3, 0, 3]) {
		f.dot([0, 0, z], 2, { fill: "--ink" });
	}
	f.flush();
	expect(fitted.alphas.map((a) => +a.toFixed(2))).toEqual([0.4, 0.7, 1]);
});

test("perspective draws the near end of an edge larger; the camera turns the world, an argument over view.camera", () => {
	const near = scene(fakeView().view, { yaw: 0, pitch: 0 });
	expect(near.point([1, 0, 1])[0]).toBeGreaterThan(near.point([1, 0, -1])[0]);
	// From the right (yaw 90) [1, 0, 0] is the nearest point, straight ahead; looking down (pitch 90) [0, 1, 0] is.
	const right = scene(fakeView({ yaw: 90, pitch: 0 }).view).point([1, 0, 0]);
	expect(right[0]).toBeCloseTo(200);
	expect(right[2]).toBeCloseTo(1);
	expect(scene(fakeView({ yaw: 90, pitch: 0 }).view, FRONT).point([1, 0, 0])[0]).toBe(250);
	expect(scene(fakeView().view, { yaw: 0, pitch: 90 }).point([0, 1, 0])[2]).toBeCloseTo(1);
});

test("flush draws far before near whatever the order queued, and labels last", () => {
	const { view, drawn } = fakeView();
	const s = scene(view, FRONT);
	const square = (z: number): [number, number, number][] => [
		[-1, -1, z],
		[1, -1, z],
		[1, 1, z],
		[-1, 1, z],
	];
	s.label("name", [0, 0, 5]);
	s.poly(square(1), { fill: "--near", shade: false });
	s.dot([0, 0, 0], 3, { fill: "--middle" });
	s.poly(square(-1), { fill: "--far", shade: false });
	expect(drawn).toEqual([]);
	s.flush();
	expect(drawn).toEqual(["fill --far", "fill --middle", "fill --near", "text name"]);
	s.flush();
	expect(drawn).toHaveLength(4);
});

test("a face turned to the light is lighter, either side up, and a tube leaves out its far side", () => {
	const { view, drawn } = fakeView();
	const s = scene(view, FRONT);
	// Normals [-1, 1, 1] (up, left, toward the reader, as the light) and [-1, 1, -1], which shows its other side, [1, -1, 1].
	s.poly(
		[
			[0, 0, 0],
			[1, 1, 0],
			[0, 1, -1],
		],
		{ fill: "--a" },
	);
	s.poly(
		[
			[0, 0, 0],
			[1, 1, 0],
			[1, 0, -1],
		],
		{ fill: "--a" },
	);
	s.flush();
	expect(drawn).toEqual(["fill rgb(145,145,145)", "fill rgb(60,60,60)"]);
	drawn.length = 0;
	s.tube(
		[
			[0, 0, 0],
			[1, 0, 0],
		],
		0.1,
		{ sides: 8 },
	);
	s.flush();
	expect(drawn).toHaveLength(4);
});

/** A page whose client module draws on a Stage, with scene or without. */
const stagePage = (name: string, imports: string, body: string) =>
	packedMdx(dir, name, `import { Figure } from "./${name}.tsx";\n\n# Stage\n\n<Figure />\n`, {
		[`${name}.tsx`]: `"use client";
import { ${imports} } from "kit";
export function Figure() {
	return <Stage label="A figure" draw={(view) => { ${body} }} />;
}
`,
	});

test("only a page that calls scene carries it", async () => {
	const without = await Bun.file(
		await stagePage("plain", "Stage", "view.ctx.fillRect(0, 0, 10, 10);"),
	).text();
	const withScene = await Bun.file(
		await stagePage(
			"cube",
			"Stage, scene",
			`const s = scene(view); s.tube([[0, 0, 0], [1, 0, 0]], 0.1); s.flush();`,
		),
	).text();
	// The light's direction, which nothing else in the kit writes.
	expect(withScene).toContain("-0.48,0.72,0.5]");
	expect(without).not.toContain("-0.48,0.72,0.5]");
	expect(without).toContain("data-stage");
}, 30_000);
