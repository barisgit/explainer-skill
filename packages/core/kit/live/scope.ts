/* What one live scope holds: the parts of a page below one FigScope, leaving out those of a FigScope inside it. */

/** The FigScope around `el` (itself included), or null outside any. */
const scopeOf = (el: Element) => el.closest(".fig-scope");

/** Whether `el` is `root`'s own: inside it, and not in a FigScope further in, which wires its own parts. */
export const owns = (root: HTMLElement, el: Element): boolean =>
	root.contains(el) && scopeOf(el) === scopeOf(root);

/** The elements in `root` that match `selector` and are its own, in page order. */
export const owned = <T extends Element>(root: HTMLElement, selector: string): T[] =>
	[...root.querySelectorAll<T>(selector)].filter((el) => owns(root, el));

/**
 * The nearest element of `root`'s own that matches `selector` at or around what `event` happened on; null for an event in a
 * FigScope further in, even when a part of `root` holds that scope.
 */
export function targetIn<T extends Element>(
	root: HTMLElement,
	event: Event,
	selector: string,
): T | null {
	const { target } = event;
	const el = target instanceof Element && owns(root, target) ? target.closest<T>(selector) : null;
	return el && owns(root, el) ? el : null;
}
