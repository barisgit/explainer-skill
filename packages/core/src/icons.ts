import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CORE_ROOT } from "./paths.ts";

// Search and diagnostics only. Neither pack's normal path nor the page loads this index.
function catalogue(): Record<string, string[]> {
	return JSON.parse(readFileSync(join(CORE_ROOT, "vendor/icons/tags.json"), "utf8"));
}
const key = (s: string) => s.toLowerCase().replace(/[-_ ]/g, "");

export function findIcons(word: string): string[] {
	const query = key(word);
	if (!query) {
		return [];
	}
	const names: string[] = [],
		tags: string[] = [];
	for (const [name, terms] of Object.entries(catalogue())) {
		if (key(name).includes(query)) {
			names.push(name);
		} else if (terms.some((t) => key(t).includes(query))) {
			tags.push(name);
		}
	}
	// Play before Airplay, Check before CalendarCheck. Keep the upstream order for ties.
	const shortest = (a: string, b: string) => a.length - b.length;
	return [...names.sort(shortest), ...tags.sort(shortest)];
}

/** Edit distance, one row per letter of the mistyped name. */
function distance(a: string, b: string) {
	let row = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (const letter of a) {
		const next = [Number(row[0]) + 1];
		for (let i = 0; i < b.length; i++) {
			next.push(
				Math.min(
					Number(next[i]) + 1,
					Number(row[i + 1]) + 1,
					Number(row[i]) + Number(letter !== b[i]),
				),
			);
		}
		row = next;
	}
	return Number(row[b.length]);
}

/** Bun names the resolved file in a missing-export diagnostic, not the import the author wrote. */
export function iconDiagnostic(message: string): string {
	const name = /No matching export in ".*vendor\/icons\/index\.js" for import "([^"]+)"/.exec(
		message.replaceAll("\\", "/"),
	)?.[1];
	if (!name) {
		return message;
	}
	const query = key(name);
	const close = Object.keys(catalogue())
		.map((icon) => ({ icon, score: distance(query, key(icon)) }))
		.sort((a, b) => a.score - b.score)
		.slice(0, 3);
	return `No icon "${name}" in kit/icons. Did you mean ${close.map((c) => c.icon).join(", ")}?`;
}
