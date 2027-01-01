import { owned } from "./scope.ts";

/** Whether `node` is or holds a part of a stepper. */
const holdsPart = (node: Node) =>
	node instanceof Element && (node.matches("[data-step]") || node.querySelector("[data-step]"));

/** The scope root that currently owns each live stepper, so moving a stepper between scopes never lets the old scope dispose it. */
const stepperOwners = new WeakMap<Element, HTMLElement>();

/**
 * Wires every stepper in `root` (`[data-stepper]`), those added later too, and reads one again when a part of it comes, goes or
 * renders its class anew, which drops the step's. Returns what stops the watching and takes the steppers down.
 */
export function bindSteppers(root: HTMLElement, steps: typeof Steps): () => void {
	const known = new Set<Element>();
	const release = (el: Element) => {
		if (stepperOwners.get(el) === root) {
			stepperOwners.delete(el);
			steps.dispose(el);
		}
	};
	const wire = (records: MutationRecord[]) => {
		const changed = new Set(
			records
				.filter((r) =>
					r.type === "attributes"
						? holdsPart(r.target)
						: [...r.addedNodes, ...r.removedNodes].some(holdsPart),
				)
				.map(({ target }) => target instanceof Element && target.closest("[data-stepper]")),
		);
		const here = owned(root, "[data-stepper]");
		for (const el of here) {
			if (!known.has(el) || changed.has(el)) {
				known.add(el);
				stepperOwners.set(el, root);
				steps.refresh(el);
			}
		}
		for (const el of known) {
			if (!here.includes(el)) {
				known.delete(el);
				release(el);
			}
		}
	};
	wire([]);
	const watcher = new MutationObserver(wire);
	// A refresh writes a class only where it is wrong, so its own changes settle.
	watcher.observe(root, { childList: true, subtree: true, attributeFilter: ["class"] });
	return () => {
		watcher.disconnect();
		for (const el of known) {
			release(el);
		}
	};
}
