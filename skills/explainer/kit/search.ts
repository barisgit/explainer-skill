/* search: finds words anywhere in a page with a contents rail, tabs or Views, where the browser's find misses other tabs and other
   views, and in some browsers closed folds. pack includes it for such a page; there is nothing to write. Cmd+K or Ctrl+K, or
   Search in the reader bar, opens it. Every word typed must be found, in any order, in a text or the headings over it, whatever its case, diacritics
   and typographic signs; headings and view names come first. Choosing a result goes there as a link would (Back returns), opens
   the folds and goes to the step it is in, and marks the words until the reader's next click or key.
   The page has the first say on the key: a handler of its own that calls preventDefault() or stops the event keeps it, and so
   does a text field the reader is typing in.
   Left out: answers to questions, the texts of Charts, Plots and controls, what the page's CSS hides, and rows a Records filter or
   view does not draw. A View filled from records is searched by what its render draws of each. */
{
	const LABELS = {
		search: "Search",
		searchNone: "No matches",
		searchCount: "Results: {total}",
		searchSome: "First {shown} of {total}",
		close: "Close",
	};
	const text = (key: keyof typeof LABELS) => window.kitLabels?.[key] || LABELS[key];
	/** Results drawn at once; a longer list is said to be cut. */
	const MOST = 60;
	/** Characters of a long text shown before its first match, and in all. */
	const BEFORE = 40;
	const EXCERPT = 180;
	const LIST = "explainer-search-list";
	const { fold, clean, blocks, spots, ranges, entries } = window.SearchText;

	const make = <K extends keyof HTMLElementTagNameMap>(
		tag: K,
		className: string,
		attrs: Record<string, string> = {},
	) => {
		const el = document.createElement(tag);
		el.className = className;
		for (const [name, value] of Object.entries(attrs)) {
			el.setAttribute(name, value);
		}
		return el;
	};

	const dialog = make("dialog", "page-search", { "data-keep": "off" });
	const input = make("input", "", {
		role: "combobox",
		inputmode: "search",
		enterkeyhint: "go",
		"aria-autocomplete": "list",
		"aria-controls": LIST,
		"aria-expanded": "true",
		autocomplete: "off",
		autocapitalize: "off",
		autocorrect: "off",
		spellcheck: "false",
	});
	const close = make("button", "search-close", { type: "button" });
	const bar = make("div", "search-bar");
	bar.append(input, close);
	const status = make("p", "search-status", { role: "status" });
	const list = make("div", "", { id: LIST, role: "listbox" });
	const results = make("div", "search-results", { tabindex: "-1" });
	results.append(list);
	dialog.append(bar, status, results);
	document.body.append(dialog);

	/** An entry with its texts folded: its own (with the names its place goes by, on that place's heading), and the headings over it. */
	interface Indexed extends SearchEntry {
		own: string;
		over: string;
	}
	let index: Indexed[] = [];
	let words: string[] = [];
	/** The results drawn, each with its option; `active` is the one Enter opens. */
	let shown: { entry: SearchEntry; option: HTMLElement }[] = [];
	let active = -1;
	let origin: HTMLElement | null = null;

	/** The entries that hold every word, some of them perhaps in the headings over it: headings and names first, then in page order. */
	function matching() {
		const hits = index.filter(({ own, over }) => {
			const missing = words.filter((word) => !own.includes(word));
			return missing.length < words.length && missing.every((word) => over.includes(word));
		});
		return [
			...hits.filter((hit) => hit.name !== undefined),
			...hits.filter((hit) => hit.name === undefined),
		];
	}

	/** `full` with the words marked. */
	function marked(full: string) {
		const parts: (Node | string)[] = [];
		let at = 0;
		for (const [start, end] of spots(full, words)) {
			const mark = document.createElement("mark");
			mark.textContent = full.slice(start, end);
			parts.push(full.slice(at, start), mark);
			at = end;
		}
		return [...parts, full.slice(at)];
	}

	/** Where the first of the words stands in a text, read a stretch at a time, since a record may hold a book. */
	function firstMatch(full: string) {
		for (let at = 0; at < full.length; at += EXCERPT) {
			const stretch = full.slice(at, at + 2 * EXCERPT);
			const folded = fold(stretch);
			if (words.some((word) => folded.includes(word))) {
				return at + (spots(stretch, words)[0]?.[0] ?? 0);
			}
		}
		return 0;
	}

	/** A long text from a little before its first match, cut between words where it has spaces. */
	function excerpt(full: string) {
		const first = firstMatch(full);
		const space = full.indexOf(" ", first - BEFORE) + 1;
		const from = first <= BEFORE ? 0 : space && space <= first ? space : first - BEFORE;
		const cut = full.lastIndexOf(" ", from + EXCERPT);
		const to = full.length <= from + EXCERPT ? full.length : cut > first ? cut : from + EXCERPT;
		return `${from ? "… " : ""}${full.slice(from, to)}${to < full.length ? " …" : ""}`;
	}

	function optionFor(entry: SearchEntry, i: number) {
		const option = make("div", "search-option", { role: "option", id: `${LIST}-${i}` });
		option.toggleAttribute("data-heading", entry.name !== undefined);
		if (entry.section) {
			const section = make("span", "search-section");
			section.append(...marked(entry.section));
			option.append(section);
		}
		const found = make("span", "search-text");
		found.append(...marked(excerpt(entry.text)));
		option.append(found);
		option.onclick = () => choose(entry);
		option.onpointermove = () => activate(i);
		return option;
	}

	/** The results under the chapter or view they are in. One whose own heading matched needs no other. */
	function groups(found: SearchEntry[]) {
		const places = new Map<SearchPlace, SearchEntry[]>();
		for (const entry of found) {
			places.set(entry.place, [...(places.get(entry.place) ?? []), entry]);
		}
		return [...places].map(([place, inside], n) => {
			const group = make("div", "search-group", { role: "group", "aria-label": place.name });
			if (!inside[0]?.name) {
				const name = make("p", "search-place", { id: `${LIST}-place-${n}`, "aria-hidden": "true" });
				name.append(...marked(place.name));
				group.append(name);
			}
			for (const entry of inside) {
				const option = optionFor(entry, shown.length);
				shown.push({ entry, option });
				group.append(option);
			}
			return group;
		});
	}

	function activate(i: number, scroll = false) {
		shown[active]?.option.setAttribute("aria-selected", "false");
		active = Math.max(0, Math.min(shown.length - 1, i));
		const option = shown[active]?.option;
		if (option) {
			option.setAttribute("aria-selected", "true");
			input.setAttribute("aria-activedescendant", option.id);
		} else {
			input.removeAttribute("aria-activedescendant");
		}
		if (scroll) {
			option?.scrollIntoView({ block: "nearest" });
		}
	}

	/** Draws what the field asks for: with no words, the chapters and views to go to. */
	function draw() {
		words = [...new Set(fold(input.value).split(" ").filter(Boolean))];
		const found = words.length ? matching() : index.filter((entry) => entry.name);
		const some = found.slice(0, MOST);
		shown = [];
		if (words.length) {
			list.replaceChildren(...groups(some));
		} else {
			shown = some.map((entry, i) => ({ entry, option: optionFor(entry, i) }));
			list.replaceChildren(...shown.map(({ option }) => option));
		}
		active = -1;
		activate(0);
		results.scrollTop = 0;
		const count = found.length > MOST ? "searchSome" : found.length ? "searchCount" : "searchNone";
		status.textContent =
			words.length || found.length > MOST
				? text(count).replace("{shown}", String(MOST)).replace("{total}", String(found.length))
				: "";
	}

	/** Above the on-screen keyboard, which covers the page without making it shorter. */
	function keepClear() {
		if (window.visualViewport) {
			dialog.style.setProperty("--search-room", `${window.visualViewport.height}px`);
		}
	}

	function open(from: Element | null) {
		origin = from instanceof HTMLElement ? from : null;
		index = entries().map((entry) => ({
			...entry,
			own: fold(`${entry.text} ${entry.name ?? ""}`),
			over: fold(`${entry.place.name} ${entry.section}`),
		}));
		for (const el of [dialog, input, list]) {
			el.setAttribute("aria-label", text("search"));
		}
		input.placeholder = text("search");
		close.textContent = text("close");
		keepClear();
		dialog.showModal();
		input.focus();
		input.select();
		draw();
	}

	/* ---- The place a result names ---- */

	/** The block of `root` with this text, the `n`th of those that have it, else the one that holds the most of the words. */
	function blockWith(root: Element | null, text: string, n: number) {
		const held = (block: SearchBlock) => {
			const own = fold(block.text);
			return words.filter((word) => own.includes(word)).length;
		};
		const all = root ? blocks(root) : [];
		return (
			all.filter((block) => clean(block.text) === text)[n] ??
			all.filter(held).sort((a, b) => held(b) - held(a))[0]
		);
	}

	/** The block `el` is as the page shows it: a diagram has a second copy for narrow screens, and one of the two shows. */
	function shownBlock(el: Element) {
		const own = blocks(el.closest("svg") ?? el);
		const block = own.find((other) => other.el === el);
		const copy = [...(el.closest("svg")?.parentElement?.children ?? [])].find(
			(svg) => svg.matches("svg") && svg.getClientRects().length > 0,
		);
		if (!block || !copy || copy.contains(el)) {
			return block;
		}
		const text = clean(block.text);
		const alike = own.filter((other) => clean(other.text) === text);
		return blockWith(copy, text, alike.indexOf(block));
	}

	let unmark = () => {};
	/** Marks the ranges until the reader's next click or key, or until the page goes elsewhere. */
	function mark(found: Range[]) {
		if (typeof Highlight !== "function") {
			return;
		}
		const highlight = new Highlight(...found);
		// Over the reader's notes, which a search can find words in.
		highlight.priority = 3;
		CSS.highlights.set("explainer-search", highlight);
		const events = ["click", "keydown", "hashchange"];
		unmark = () => {
			CSS.highlights.delete("explainer-search");
			for (const event of events) {
				removeEventListener(event, unmark, true);
			}
		};
		for (const event of events) {
			addEventListener(event, unmark, true);
		}
	}

	/** The words of `block` that show. */
	const inSight = (block: SearchBlock | undefined) =>
		block ? ranges(block, words).filter((range) => range.getClientRects().length) : [];

	/** The entry as the page is now: a component may have drawn its text anew while the list was open. */
	const current = (entry: SearchEntry) =>
		typeof entry.to === "string" || entry.to.isConnected
			? entry
			: entries().find(({ place, text }) => place.name === entry.place.name && text === entry.text);

	/** Where the text of an entry of the open view stands: of a record, in what the browser drew of it. */
	function inView(entry: SearchEntry) {
		const alike: SearchEntry[] = index.filter(
			({ to, text }) => to === entry.to && text === entry.text,
		);
		const view = document.querySelector("[data-view].active");
		return blockWith(view, entry.text, alike.indexOf(entry))?.el;
	}

	function choose(chosen: SearchEntry) {
		const entry = current(chosen);
		if (!entry) {
			dialog.close();
			return;
		}
		origin = null;
		dialog.close();
		unmark();
		const { to, name } = entry;
		Views.go(to);
		const el = typeof to === "string" ? inView(entry) : to;
		let found: Range[] = [];
		const find = () => {
			found = el ? inSight(shownBlock(el)) : [];
			return found[0];
		};
		// A view chosen by its name has opened at its top.
		if (!el || (typeof to === "string" && name)) {
			find();
		} else {
			Views.show(el, find);
		}
		mark(found);
	}

	/* ---- Keys and presses ---- */

	input.oninput = draw;
	// Handled in the dialog, so the page's own keys and presses (a pinned link, an open note) do not follow them.
	dialog.addEventListener("click", (event) => event.stopPropagation());
	dialog.addEventListener("keydown", (event) => {
		event.stopPropagation();
		if (event.isComposing || event.target !== input) {
			return;
		}
		const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
		if (step) {
			event.preventDefault();
			activate(active + step, true);
		} else if (event.key === "Enter") {
			event.preventDefault();
			const entry = shown[active]?.entry;
			if (entry) {
				choose(entry);
			}
		}
	});
	close.onclick = () => dialog.close();
	// The field keeps the focus, and with it the keys, whatever is pressed in the list.
	results.onmousedown = (event) => event.preventDefault();
	// A press that starts and ends outside closes; one dragged out of the field does not.
	let outside = false;
	dialog.onpointerdown = (event) => {
		outside = event.target === dialog;
	};
	dialog.onclick = (event) => {
		if (outside && event.target === dialog) {
			dialog.close();
		}
	};
	dialog.onclose = () => {
		origin?.focus({ preventScroll: true });
		origin = null;
	};
	window.visualViewport?.addEventListener("resize", keepClear);

	const typing = (el: EventTarget | undefined) =>
		el instanceof HTMLElement &&
		(el.isContentEditable ||
			el.matches(
				"textarea, input:not([type=checkbox], [type=radio], [type=range], [type=button], [type=submit])",
			));
	const onKey = (event: KeyboardEvent) => {
		if (!event.defaultPrevented) {
			event.preventDefault();
			open(document.activeElement);
		}
	};
	// The listener that opens is added while the key is on its way down, so it runs after every listener of the page's own.
	addEventListener(
		"keydown",
		(event) => {
			removeEventListener("keydown", onKey);
			// The key itself where the layout gives it another alphabet's letter.
			const k = event.key.toLowerCase() === "k" || (event.code === "KeyK" && event.key > "\x7f");
			if (!k || event.metaKey === event.ctrlKey) {
				return;
			}
			if (event.altKey || event.shiftKey || event.repeat) {
				return;
			}
			if (dialog.open) {
				event.preventDefault();
				dialog.close();
			} else if (!(typing(event.composedPath()[0]) || document.querySelector("dialog:modal"))) {
				addEventListener("keydown", onKey);
			}
		},
		true,
	);

	// After scheme.js has built the reader bar, and before reply.js adds Notes to it.
	document.addEventListener("DOMContentLoaded", () => {
		const button = make("button", "reader-search", {
			type: "button",
			"aria-haspopup": "dialog",
			"aria-keyshortcuts": "Meta+K Control+K",
			"aria-label": text("search"),
			title: `${text("search")} (⌘K, Ctrl+K)`,
		});
		button.innerHTML =
			'<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="m10.4 10.4 3.6 3.6"/></svg><span></span>';
		button.querySelector("span")?.append(text("search"));
		button.onclick = () => open(button);
		document.querySelector(".reader-bar > .scheme-control")?.before(button);
	});
}
