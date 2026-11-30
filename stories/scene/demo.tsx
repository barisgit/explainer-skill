"use client";
/* scene's states: a coil (a tube along a helix) on a floor with its field arrow and labels, a shaded cube, per camera, and line
   art: sine waves one behind another, with and without the depth cue. */
import { type Camera, Stage, type StageView, scene, type Vec3 } from "kit";

/** A helix of `turns` turns, radius 0.6, from y = -0.8 to 0.8. */
const helix = (turns: number): Vec3[] =>
	Array.from({ length: turns * 24 + 1 }, (_, i) => {
		const a = (i / 24) * 2 * Math.PI;
		return [0.6 * Math.cos(a), -0.8 + (1.6 * i) / (turns * 24), 0.6 * Math.sin(a)];
	});

function coil(view: StageView, camera?: Camera) {
	const s = scene(view, camera);
	s.poly(
		[
			[-1.1, -1, -1.1],
			[1.1, -1, -1.1],
			[1.1, -1, 1.1],
			[-1.1, -1, 1.1],
		],
		{ fill: "--accent-soft", shade: false },
	);
	s.tube(helix(5), 0.05, { fill: "--warn" });
	s.arrow([0, -1.1, 0], [0, 1.4, 0], { color: "--info", width: 2 });
	s.dot([0.6, -0.8, 0], 4, { fill: "--ink" });
	s.label("B", [0.15, 1.4, 0], { color: "--info", align: "left" });
	s.label("I", [0.75, -0.8, 0], { align: "left" });
	s.flush();
}

/** A unit cube: six faces in one token, so only the shading tells them apart. */
function cube(view: StageView, camera?: Camera) {
	const s = scene(view, camera);
	const faces: Vec3[][] = [0, 1, 2].flatMap((axis) =>
		[-0.8, 0.8].map((side) =>
			[
				[-0.8, -0.8],
				[0.8, -0.8],
				[0.8, 0.8],
				[-0.8, 0.8],
			].map(([a = 0, b = 0]) => {
				const p: Vec3 = [0, 0, 0];
				p[axis] = side;
				p[(axis + 1) % 3] = a;
				p[(axis + 2) % 3] = b;
				return p;
			}),
		),
	);
	for (const face of faces) {
		s.poly(face, { fill: "--accent", color: "--ink", width: 1 });
	}
	s.flush();
}

/** Line art: five sine waves, one behind another, orthographic, the far ones faded by the depth cue (fade), with or without. */
function waves(view: StageView, fade: number) {
	const s = scene(
		view,
		{ yaw: 35, pitch: 20, distance: Number.POSITIVE_INFINITY, zoom: 1.4 },
		{ fade },
	);
	for (let k = 1; k <= 5; k++) {
		const z = 1 - (k - 1) * 0.5;
		const pts = Array.from({ length: 81 }, (_, i): Vec3 => {
			const x = -1.2 + (2.4 * i) / 80;
			return [x, (0.6 / k) * Math.sin(k * Math.PI * x), z];
		});
		s.line(pts, { color: k === 1 ? "--accent" : "--ink", width: 1.5 });
		s.line(
			[
				[-1.2, 0, z],
				[1.2, 0, z],
			],
			{ color: "--rule-strong", width: 1 },
		);
	}
	s.arrow([1.35, 0, 1], [1.35, 0, -1.3], { color: "--muted", width: 1.25 });
	s.label("depth", [1.35, 0, -1.45], { color: "--muted", align: "left" });
	s.flush();
}

/** The cameras the states name; a page's props are JSON, which has no Infinity. */
const CAMERAS: Record<string, Camera> = {
	front: { yaw: 0, pitch: 0, distance: Number.POSITIVE_INFINITY },
	above: { yaw: 40, pitch: 60, zoom: 1.3 },
};

export function SceneDemo(props: {
	subject: "coil" | "cube" | "waves" | "flat waves";
	camera?: "front" | "above";
}) {
	const { subject } = props;
	const camera = props.camera && CAMERAS[props.camera];
	const draw = (view: StageView) => {
		if (subject === "coil") {
			coil(view, camera);
		} else if (subject === "cube") {
			cube(view, camera);
		} else {
			waves(view, subject === "waves" ? 0.75 : 0);
		}
	};
	return <Stage label={`A ${subject} drawn with scene`} height="18rem" draw={draw} />;
}
