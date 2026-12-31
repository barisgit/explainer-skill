"use client";
const wait = (busy: number) => (2 * busy) / (100 - busy);
const curve = Array.from({ length: 46 }, (_, i): [number, number] => [50 + i, wait(50 + i)]);

export const queue = (busy: number) => ({
	plot: {
		series: [
			{ type: "line", data: curve, color: "var(--accent)" },
			{
				type: "stem",
				data: [[busy, wait(busy)]],
				color: "var(--accent)",
				label: { digits: 0, unit: "min" },
			},
		],
		x: { min: 50, max: 100, step: 10, name: "Barista busy", format: { unit: "%" } },
		y: { min: 0, max: 40, step: 10, name: "Wait in line", format: { unit: "min" } },
	},
});
