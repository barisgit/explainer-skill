/*
 * Questions within one FigScope: a self-check's verdict, by kit:keep.js's rules, and the reader's answers for the host, in the
 * terms an embedded page reports them (kit:embed.js). Nothing is kept across loads: that is the host's, which hears each answer.
 */
import type { FigAnswerEvent } from "@fig/embed";
import { owned, targetIn } from "./scope.ts";

/** An answer as a host hears it: an embedded page's `fig:answer`, without the message around it. */
export type FigLiveAnswer = Omit<FigAnswerEvent, "type">;
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const clean = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

/** A Question's name; one without options has it in its field's id only, written as answer-ids.ts writes ids. */
const nameOf = (c: Control) =>
	c.name ||
	c.id.replace(/_([0-9a-f]+)_/g, (whole, code) => {
		const point = Number.parseInt(code, 16);
		return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
	});

/** What names a question: its label or legend, else the heading before it in its own section and FigScope, as pack takes it. */
function labelOf(root: HTMLElement, field: HTMLElement) {
	if (!field.matches("[data-legend-from-heading]")) {
		return clean(field.getAttribute("aria-label") || field.querySelector("legend")?.textContent);
	}
	const section = field.closest("section");
	const before = owned(root, "h2, h3, h4, h5, h6").filter(
		(h) =>
			h.closest("section") === section &&
			h.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING,
	);
	return clean(before.at(-1)?.textContent);
}

const isRecommended = (c: HTMLInputElement) =>
	Boolean(c.labels?.[0]?.querySelector("[data-recommended]"));

/** What the options of `control`'s group say: the values chosen, and how they compare with the right or recommended one. */
function choice(field: Element, control: HTMLInputElement) {
	const group = [...field.querySelectorAll("input")].filter(
		(c) => c.type === control.type && c.name === control.name,
	);
	const chosen = group.filter((c) => c.checked);
	return {
		value: chosen.map((c) => c.value).join("\n"),
		...(field.matches(".self-check") && chosen.length
			? { correct: chosen.every((c) => c.hasAttribute("data-right")) }
			: {}),
		...(group.some(isRecommended)
			? { recommended: group.every((c) => c.checked === isRecommended(c)) }
			: {}),
	};
}

/** The decimal mark of the language around `el`. */
function decimalMark(el: Element) {
	try {
		const lang = el.closest("[lang]")?.getAttribute("lang") || "en";
		const parts = new Intl.NumberFormat(lang).formatToParts(0.5);
		return parts.find(({ type }) => type === "decimal")?.value ?? ".";
	} catch {
		return "."; // a lang that is no language tag
	}
}

/** The verdict on a number as written: "" for an empty field, invalid for what is no number, which keeps the solution shut. */
function grade(input: HTMLInputElement) {
	const text = input.value.trim().replace(/^−/, "-");
	if (!text) {
		return "";
	}
	const mark = decimalMark(input);
	const plain = mark === "." || !text.includes(".") ? text.replace(mark, ".") : "";
	const value = Number(plain);
	if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(plain) || !Number.isFinite(value)) {
		return "invalid";
	}
	return value >= Number(input.dataset.numberMin) && value <= Number(input.dataset.numberMax)
		? "right"
		: "wrong";
}

/** The last verdict on a field, including changes by the live Question component. */
const said = new WeakMap<Element, string>();

/** A pending announcement or animation belongs to this binding, even if an island removes its field. */
function feedback() {
	const timers = new Map<HTMLElement, number>();
	const frames = new Map<HTMLElement, number>();
	function move(field: HTMLElement, how: string) {
		clearTimeout(timers.get(field));
		field.removeAttribute("data-verdict-motion");
		void field.offsetWidth;
		field.dataset.verdictMotion = how;
		timers.set(
			field,
			window.setTimeout(() => {
				timers.delete(field);
				field.removeAttribute("data-verdict-motion");
			}, 400),
		);
	}
	function say(field: HTMLElement, verdict: string) {
		const status = field.querySelector(":scope > [role=status]");
		if (!status) {
			return;
		}
		const before = said.get(field) ?? "";
		said.set(field, verdict);
		status.textContent = "";
		if (!verdict) {
			return;
		}
		if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
			move(field, /right|wrong/.test(before) ? "change" : "in");
		}
		// Repeating the same wrong answer should still announce it.
		const previous = frames.get(field);
		if (previous !== undefined) {
			cancelAnimationFrame(previous);
		}
		frames.set(
			field,
			requestAnimationFrame(() => {
				frames.delete(field);
				if (said.get(field) === verdict) {
					const word = field.querySelector(`:scope > p > [data-verdict=${verdict}]`);
					status.textContent = word?.textContent ?? "";
				}
			}),
		);
	}
	function stop() {
		for (const [field, timer] of timers) {
			clearTimeout(timer);
			field.removeAttribute("data-verdict-motion");
		}
		for (const frame of frames.values()) {
			cancelAnimationFrame(frame);
		}
		timers.clear();
		frames.clear();
	}
	return { say, stop };
}

/** Takes back the verdict on `field`: a number is graded again only when the reader checks it. */
export function clearVerdict(field: HTMLElement): void {
	if (field.matches(".numeric")) {
		field.dataset.numericResult = "";
	}
	said.delete(field);
	const status = field.querySelector(":scope > [role=status]");
	if (status) {
		status.textContent = "";
	}
}

const NUMBER = ".numeric > .numeric-entry > input[data-number-min]";

const QUESTION = "fieldset[data-reply], fieldset.self-check";

const holdsControl = (node: Node) =>
	node instanceof Element &&
	(node.matches("input,textarea") || node.querySelector("input,textarea"));

/** Apply only saved answers, never a note or an input in a worked solution. CSS reads checked directly. */
function restore(root: HTMLElement, answers: Map<string, string>, seen: WeakSet<Control>) {
	const controls = owned<HTMLInputElement | HTMLTextAreaElement>(
		root,
		`:is(${QUESTION}) :is(input,textarea):not([data-note], .explain *)`,
	);
	for (const control of controls) {
		if (seen.has(control)) {
			continue;
		}
		seen.add(control);
		const value = answers.get(nameOf(control));
		if (value === undefined) {
			continue;
		}
		if (control instanceof HTMLInputElement && /^(radio|checkbox)$/.test(control.type)) {
			control.checked = value.split("\n").includes(control.value);
		} else {
			control.value = value;
			if (control instanceof HTMLInputElement && control.matches(NUMBER)) {
				control.closest("fieldset")?.setAttribute("data-numeric-result", grade(control));
			}
		}
	}
}

/**
 * Checks the self-checks in `root` as the reader answers, and calls `onAnswer` for every Question answered: a choice as it
 * changes, a written answer when its field is left, a number when it is checked and is one. A Question without a legend is
 * named by the heading before it. Returns what stops it.
 */
export function wireQuestions(
	root: HTMLElement,
	onAnswer?: (answer: FigLiveAnswer) => void,
	answers?: Readonly<Record<string, string>>,
): () => void {
	// Only the inline host supplies a map. Restore each control once, never over a draft.
	const saved = answers && new Map(Object.entries(answers));
	const seen = new WeakSet<Control>();
	const { say, stop } = feedback();
	const listening = new AbortController();
	const tell = (
		field: HTMLElement,
		control: Control,
		given: Omit<FigLiveAnswer, "name" | "label">,
	) => {
		const name = nameOf(control);
		saved?.set(name, given.value);
		onAnswer?.({ name, label: labelOf(root, field), ...given });
	};

	function changed(event: Event) {
		const field = targetIn<HTMLElement>(root, event, QUESTION);
		const control = targetIn<Control>(root, event, "input, select, textarea");
		// A note is not an answer, and a control inside a self-check's explanation answers nothing.
		if (
			!(field && control) ||
			field.matches(".numeric") ||
			control.matches("[data-note], .explain *")
		) {
			return;
		}
		const given =
			control instanceof HTMLInputElement && /^(radio|checkbox)$/.test(control.type)
				? choice(field, control)
				: { value: control.value };
		if ("correct" in given) {
			say(field, given.correct ? "right" : "wrong");
		}
		tell(field, control, { ...given, touched: event.isTrusted });
	}

	function check(input: HTMLInputElement) {
		const field = input.closest<HTMLElement>(".numeric");
		if (!field) {
			return;
		}
		const verdict = grade(input);
		field.dataset.numericResult = verdict;
		say(field, verdict);
		if (verdict === "right" || verdict === "wrong") {
			const value = input.value.trim();
			tell(field, input, { value, correct: verdict === "right", touched: true });
		}
	}

	const on = <K extends keyof HTMLElementEventMap>(
		type: K,
		heard: (e: HTMLElementEventMap[K]) => void,
	) => root.addEventListener(type, heard, { signal: listening.signal });
	on("change", changed);
	on("click", (event) => {
		const button = targetIn(root, event, ".numeric > .numeric-entry > button");
		const input = button?.parentElement?.querySelector<HTMLInputElement>("input");
		if (input) {
			check(input);
		}
	});
	on("keydown", (event) => {
		const input = targetIn<HTMLInputElement>(root, event, NUMBER);
		if (input && event.key === "Enter" && !event.isComposing) {
			event.preventDefault(); // a host's form is not submitted by checking a number
			check(input);
		}
	});
	on("input", (event) => {
		const field = targetIn<HTMLInputElement>(root, event, NUMBER)?.closest<HTMLElement>(".numeric");
		if (field) {
			clearVerdict(field); // a verdict is of the number as it was checked
		}
	});
	const refresh = (records?: MutationRecord[]) => {
		if (saved && (!records || records.some((r) => [...r.addedNodes].some(holdsControl)))) {
			restore(root, saved, seen);
		}
		for (const field of owned<HTMLElement>(root, "fieldset[data-legend-from-heading]")) {
			field.setAttribute("aria-label", labelOf(root, field));
		}
	};
	refresh();
	const watcher = new MutationObserver(refresh);
	watcher.observe(root, { childList: true, characterData: true, subtree: true });
	return () => {
		stop();
		listening.abort();
		watcher.disconnect();
	};
}
