/* The states steppers and Explores give the parts of a ref, as kit:link.js writes them, within one FigScope. */
import { owned } from "./scope.ts";

export const refsOf = (el: Part): string[] => (el.dataset.ref ?? "").split(/\s+/).filter(Boolean);

/** One declaration: the JSON map of ref to state ("" for none) in data-ref-states. */
function declared(el: Part): [string, unknown][] {
	try {
		const map: unknown = JSON.parse(el.dataset.refStates ?? "");
		return map !== null && typeof map === "object" ? Object.entries(map) : [];
	} catch {
		return [];
	}
}

/** Each declared ref's states in page order, and the refs of the steppers in motion. */
function givenStates(root: HTMLElement) {
	const given = new Map<string, Set<string>>();
	const stepped = new Set<string>();
	for (const el of owned<Part>(root, "[data-ref-states]")) {
		const moving = el.matches("[data-stepper][data-step-motion]");
		for (const [ref, state] of declared(el)) {
			if (moving) {
				stepped.add(ref);
			}
			const states = given.get(ref) ?? new Set();
			if (typeof state === "string" && state) {
				states.add(state);
			}
			given.set(ref, states);
		}
	}
	return { given, stepped };
}

/** Writes `value` as the kit's state of `el`, or clears it; an unchanged one is left. */
function write(el: Part, value: string) {
	if (!value) {
		el.removeAttribute("data-state");
		delete el.dataset.kitState;
	} else if (el.getAttribute("data-state") !== value || el.dataset.kitState === undefined) {
		el.setAttribute("data-state", value);
		el.dataset.kitState = "";
	}
}

/** Writes data-state on every part in `root` a declaration names (now wins over not-yet), and clears those none names any more. */
export function writeStates(root: HTMLElement): void {
	const { given, stepped } = givenStates(root);
	for (const el of owned<Part>(root, "[data-ref], [data-kit-state], [data-step-ref]")) {
		const refs = refsOf(el);
		el.toggleAttribute(
			"data-step-ref",
			refs.some((ref) => stepped.has(ref)),
		);
		const named = refs.some((ref) => given.has(ref));
		if (named || el.dataset.kitState !== undefined) {
			const states = new Set(refs.flatMap((ref) => [...(given.get(ref) ?? [])]));
			if (states.has("now")) {
				states.delete("not-yet");
			}
			write(el, [...states].join(" "));
		}
	}
}
