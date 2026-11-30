/* A made-up kiosk build: twelve tasks in two phases, each with an owner, a status and an estimate. */
import type { RecordsProps } from "kit";

const data = [
	["A1", "Pick the screen", "design", "Mira", "done", 6],
	["A2", "Sketch the enclosure", "design", "Mira", "done", 14],
	["A3", "Choose the card reader", "hardware", "Tom", "doing", 8],
	["A4", "Power budget", "hardware", "Tom", "done", 5],
	["A5", "Menu flow", "software", "Ines", "doing", 18],
	["A6", "Receipt printer driver", "software", "Ines", "todo", 22],
	["B1", "Enclosure prototype", "hardware", "Tom", "todo", 30],
	["B2", "Payment tests", "software", "Ines", "todo", 16],
	["B3", "Signage", "design", "Mira", "todo", 9],
	["B4", "Field trial", "hardware", "Tom", "todo", 40],
	["B5", "Accessibility review", "design", "Mira", "doing", 7],
	["B6", "Remote updates", "software", "Ines", "todo", null],
].map(([id, title, area, owner, status, hours]) => ({
	id,
	title,
	phase: String(id).slice(0, 1),
	area,
	owner,
	status,
	hours,
}));

export const plan = {
	id: "plan",
	data,
	idField: "id",
	fields: {
		id: { label: "Id", kind: "text" },
		title: { label: "Task", kind: "text" },
		phase: { label: "Phase", kind: "text" },
		area: {
			label: "Area",
			kind: "category",
			values: [
				{ value: "design", label: "Design", color: "var(--c1)" },
				{ value: "hardware", label: "Hardware", color: "var(--c3)" },
				{ value: "software", label: "Software", color: "var(--c5)" },
			],
		},
		owner: { label: "Owner", kind: "text" },
		status: {
			label: "Status",
			kind: "category",
			values: [
				{ value: "todo", label: "To do" },
				{ value: "doing", label: "Doing" },
				{ value: "done", label: "Done" },
			],
		},
		hours: { label: "Hours", kind: "number", unit: "h", sum: true },
	},
	columns: ["id", "title", "area", "owner", "hours"],
	groupBy: ["phase"],
	groups: [
		{ path: ["A"], title: "Phase A: design and parts" },
		{ path: ["B"], title: "Phase B: prototype and trial" },
	],
} satisfies RecordsProps;
