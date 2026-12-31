/*
 * Terms and their reminders within one FigScope. pack writes a Recall's text after each Term that mentions it; here the browser
 * does, as copies that follow the Recall when it renders again (a control in it would not work: a reminder is a short text). It opens at
 * once, without the packed page's easing.
 */
import { owned, targetIn } from "./scope.ts";

/** Puts each Recall's text in the box after every Term that names it; the first mention is the one that prints. */
function fill(root: HTMLElement) {
	const texts = new Map(
		owned<HTMLElement>(root, "explainer-recall").map((el) => [el.dataset.id, el]),
	);
	const printed = new Set<string | undefined>();
	for (const box of owned<HTMLElement>(root, "[data-recall-text]")) {
		// A Term in a Recall opens nothing: filling it would put a reminder in itself without end.
		if (box.parentElement?.closest("explainer-recall, [data-recall-text]")) {
			continue;
		}
		const id = box.dataset.recallText;
		const text = texts.get(id);
		if ((text?.innerHTML ?? "") !== box.innerHTML) {
			box.replaceChildren(...[...(text?.childNodes ?? [])].map((node) => node.cloneNode(true)));
		}
		box.toggleAttribute("data-first", !printed.has(id));
		printed.add(id);
	}
}

/** Fills the reminders in `root` and opens and closes them at their Terms; returns what stops it. */
export function wireRecalls(root: HTMLElement): () => void {
	const toggle = (event: Event) => {
		const term = targetIn(root, event, "button[data-recall]");
		term?.setAttribute("aria-expanded", String(term.getAttribute("aria-expanded") !== "true"));
	};
	fill(root);
	const watcher = new MutationObserver(() => fill(root));
	watcher.observe(root, { childList: true, characterData: true, subtree: true });
	root.addEventListener("click", toggle);
	return () => {
		watcher.disconnect();
		root.removeEventListener("click", toggle);
	};
}
