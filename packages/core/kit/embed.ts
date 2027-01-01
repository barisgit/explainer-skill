/* embed: a page inside a host's (pack's embed option). It tells the parent window its height, the reader's answers, a copied reply
   and where the reader goes, and takes the host's colour scheme, tokens and chrome. The messages are @fig/embed's (bridge.ts there);
   mountFig is the host's side. Opened on its own the page says nothing. */
// biome-ignore lint/complexity/noExcessiveLinesPerFunction: the IIFE only scopes the kit file's names away from the page; the code in it is split into small functions
(() => {
	type FrameEvent = import("@fig/embed").FigFrameEvent;
	type Answer = Omit<import("@fig/embed").FigAnswerEvent, "type">;
	type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

	const host = window.parent;
	if (host === window) {
		return;
	}
	const root = document.documentElement;
	// The page cannot know its host's origin (a srcdoc page has no referrer to trust), so it speaks to whichever page frames it.
	const post = (event: FrameEvent) => host.postMessage(event, "*");

	// In a srcdoc frame a relative URL is read against the host's, and the page's path alone is no URL, so what views.js puts in
	// place of the address (a Records view, or none) would name the host's page or throw.
	if (location.protocol === "about:") {
		const base = document.createElement("base");
		base.href = "about:srcdoc";
		document.head.prepend(base);
		const replaceState = history.replaceState.bind(history);
		history.replaceState = (state, unused, url) =>
			replaceState(state, unused, url && !/^(#|about:)/.test(String(url)) ? base.href : url);
	}

	// ---- height ----
	/** Sizes in the window's height follow the iframe, and so the page, without end: they become px, as pack makes those it sees. */
	function fixHeights(el: Element) {
		const style = el.getAttribute("style");
		const fixed = style?.replace(
			/(?<![\w.])(\d+(?:\.\d+)?|\.\d+)[sdl]?vh\b/gi,
			(_, n) => `${Number(n) * 8}px`,
		);
		if (fixed && fixed !== style) {
			el.setAttribute("style", fixed);
		}
	}
	function fixHeightsIn(node: Node) {
		if (node instanceof Element) {
			for (const el of [node, ...node.querySelectorAll('[style*="vh" i]')]) {
				fixHeights(el);
			}
		}
	}
	fixHeightsIn(root);
	new MutationObserver((changes) => {
		for (const { type, target, addedNodes } of changes) {
			for (const node of type === "attributes" ? [] : addedNodes) {
				fixHeightsIn(node);
			}
			if (type === "attributes" && target instanceof Element) {
				fixHeights(target);
			}
		}
	}).observe(root, { subtree: true, childList: true, attributeFilter: ["style"] });

	/** The root's own box: its content's height, whatever the iframe's is, so it shrinks as well as grows. */
	const height = () => Math.ceil(root.getBoundingClientRect().height);
	let sent = 0;
	let queued = false;
	function resized() {
		if (queued) {
			return;
		}
		queued = true;
		requestAnimationFrame(() => {
			queued = false;
			const now = height();
			if (now !== sent) {
				sent = now;
				post({ type: "fig:resize", height: now });
			}
		});
	}

	// ---- dialogs ----
	// The iframe's middle may be far from what the host's window shows, so a dialog opens beside what opened it.
	let opener = 0;
	for (const type of ["click", "keydown"]) {
		document.addEventListener(
			type,
			({ target }) => {
				if (target instanceof Element && !target.closest("dialog")) {
					const { top, bottom } = target.getBoundingClientRect();
					opener = target === document.body ? opener : (top + bottom) / 2;
				}
			},
			true,
		);
	}
	new MutationObserver((changes) => {
		for (const { target } of changes) {
			if (target instanceof HTMLDialogElement && target.open && root.contains(target)) {
				const height = target.offsetHeight;
				const top = Math.max(8, Math.min(opener - height / 2, innerHeight - height - 8));
				Object.assign(target.style, { top: `${top}px`, bottom: "auto", marginBlock: "0" });
			}
		}
	}).observe(root, { subtree: true, attributeFilter: ["open"] });

	// ---- the host's commands ----
	function setScheme(scheme: unknown) {
		if (scheme !== "light" && scheme !== "dark" && scheme !== "auto") {
			return;
		}
		// The charts, Sims and viewer watch this attribute, as they do for the reader's own choice in kit:scheme.js.
		if (scheme === "auto") {
			delete root.dataset.scheme;
		} else {
			root.dataset.scheme = scheme;
		}
		const picker = document.querySelector<HTMLSelectElement>(".scheme-picker");
		if (picker) {
			picker.value = scheme === "auto" ? "system" : scheme;
		}
	}

	/** A canvas chart holds the colours it was drawn with and draws again only when --ink changes, so --ink changes for a moment. */
	function redrawCharts() {
		if (!document.querySelector(".chart:not(.plot)")) {
			return;
		}
		const ink = root.style.getPropertyValue("--ink");
		root.style.setProperty("--ink", "rgb(1 2 3)");
		// After charts.js's observer, a microtask too, and before anything paints.
		queueMicrotask(() => root.style.setProperty("--ink", ink));
	}

	function setTokens(tokens: unknown) {
		if (typeof tokens !== "object" || tokens === null) {
			return;
		}
		for (const [name, value] of Object.entries(tokens)) {
			if (/^--[a-zA-Z0-9_-]+$/.test(name) && typeof value === "string") {
				root.style.setProperty(name, value);
			}
		}
		redrawCharts();
	}

	function setChrome({ masthead, rail }: { masthead?: unknown; rail?: unknown }) {
		if (typeof masthead === "boolean") {
			root.dataset.embedMasthead = masthead ? "shown" : "hidden";
		}
		if (typeof rail === "boolean") {
			root.dataset.embedRail = rail ? "shown" : "hidden";
		}
	}

	addEventListener("message", ({ source, data }: MessageEvent) => {
		if (source !== host || typeof data !== "object" || data === null) {
			return;
		}
		if (data.type === "fig:scheme") {
			setScheme(data.scheme);
		} else if (data.type === "fig:tokens") {
			setTokens(data.tokens);
		} else if (data.type === "fig:chrome") {
			setChrome(data);
		}
	});

	// ---- answers ----
	const clean = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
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

	/** A Question's name; one without options has it in its field's id only, written as answer-ids.ts writes ids. */
	const nameOf = (c: Control) =>
		c.name ||
		c.id.replace(/_([0-9a-f]+)_/g, (whole, code) => {
			const point = Number.parseInt(code, 16);
			return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
		});

	function answer(field: Element, control: Control, given: Omit<Answer, "name" | "label">) {
		post({
			type: "fig:answer",
			name: nameOf(control),
			label: clean(field.getAttribute("aria-label") || field.querySelector("legend")?.textContent),
			...given,
		});
	}

	document.addEventListener("change", ({ target, isTrusted }) => {
		if (
			!(
				target instanceof HTMLInputElement ||
				target instanceof HTMLSelectElement ||
				target instanceof HTMLTextAreaElement
			)
		) {
			return;
		}
		const field = target.closest("fieldset[data-reply], fieldset.self-check");
		// A note goes with the reply, and a control inside a self-check's explanation answers nothing.
		if (!field || field.matches(".numeric") || target.matches("[data-note], .explain *")) {
			return;
		}
		// keep.js announces what it restores or clears with events of its own, which are not trusted.
		const given =
			target instanceof HTMLInputElement && /^(radio|checkbox)$/.test(target.type)
				? choice(field, target)
				: { value: target.value };
		answer(field, target, { ...given, touched: isTrusted });
	});

	/** Whether `event` is the reader checking the number in `input`: its button, or Enter. */
	const checksNumber = (event: Event, input: Element) =>
		event instanceof KeyboardEvent
			? event.key === "Enter" && event.target === input
			: event.type === "click" &&
				event.target instanceof Element &&
				Boolean(event.target.closest(".numeric-entry > button"));

	/** A number is answered when it is checked, or when keep.js restores or clears it. keep.js, which runs first, has graded it. */
	function numberChecked(event: Event) {
		const el = event.target instanceof Element ? event.target : null;
		const field = el?.closest<HTMLElement>("fieldset.numeric");
		const input = field?.querySelector<HTMLInputElement>(".numeric-entry > input");
		if (!field || !input) {
			return;
		}
		const touched = checksNumber(event, input);
		if (!touched && (event.type !== "change" || event.isTrusted)) {
			return;
		}
		const value = input.value.trim();
		const result = field.dataset.numericResult;
		if (result === "right" || result === "wrong") {
			answer(field, input, { value, touched, correct: result === "right" });
		} else if (!(touched || value)) {
			answer(field, input, { value, touched });
		}
	}
	for (const type of ["click", "keydown", "change"]) {
		document.addEventListener(type, numberChecked);
	}

	// ---- the reply and the route ----
	document.addEventListener("reply", (event) => {
		if (event instanceof CustomEvent) {
			post({ type: "fig:reply", detail: event.detail });
		}
	});
	addEventListener("hashchange", () => post({ type: "fig:navigate", hash: location.hash }));

	// scheme.js builds its picker on this event too, and registers first, so the host's first commands find it.
	document.addEventListener("DOMContentLoaded", () => {
		sent = height();
		post({ type: "fig:ready", height: sent, title: document.title });
		new ResizeObserver(resized).observe(root);
	});
})();
