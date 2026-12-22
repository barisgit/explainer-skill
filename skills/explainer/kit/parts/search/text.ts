/* search text: what kit:search.js searches and how it matches, not referenced from pages: pack joins it in front of search.js.
   blocks(root) reads the page as a reader does, a paragraph, table row, code line or diagram node at a time; entries() are those
   of the overview and every View with where each stands, and the records of the Views the browser fills, from the data the page
   carries. spots() and ranges() find words in a text or a block whatever their case, diacritics
   and typographic signs. */
{
	/** Not the page's own text (navigation, the values of controls, texts for screen readers), a copy of what is there already,
	 *  or an answer the reader has yet to open. A Chart's and a Plot's texts are redrawn with them. */
	const SKIP =
		"nav, .back, button:not(.term), select, input, textarea, output, script, style, template, [hidden], [aria-hidden=true], .vh, .controls, .controls-state, .toolbar, .facets, .player, .plot-strip, fieldset.answer, .chart, .plot, .sim-corner, .sim-panel, .code-language, .recall:not([data-first]), svg[data-phone], svg :is(title, desc, defs), annotation, .explain, details.answer, [data-verdict], [data-readout], [role=status], .reply-ui, .keep-clear";
	const BLOCKS =
		"p, li, dt, dd, h1, h2, h3, h4, h5, h6, tr, caption, figcaption, summary, legend, label, blockquote, pre, .code-line, .recall, .tree a, div, section, article, figure, header, footer, details, main, svg text";
	/** Parts of one block that stand apart without a space between them in the markup. */
	const CELLS =
		"td, th, tspan, svg text, .tree :is(summary, a, .tree-row, .tree-head) > *, .numeric-entry > *";
	const HEADINGS = "h1, h2, h3, h4, h5, h6";
	const FILTER = (node: Node) =>
		node instanceof Element && node.matches(SKIP)
			? NodeFilter.FILTER_REJECT
			: NodeFilter.FILTER_ACCEPT;

	/** What a keyboard types for signs a page prints and for letters that do not decompose. */
	const TYPED = {
		"'": "‘’‚′´",
		'"': "“”„″«»",
		"-": "‐‑‒–—−",
		ae: "æ",
		d: "đð",
		h: "ħ",
		i: "ı",
		l: "ł",
		o: "ø",
		oe: "œ",
		ss: "ß",
		th: "þ",
		σ: "ς",
	};
	const PRINTED = new Map(
		Object.entries(TYPED).flatMap(([typed, signs]) => [...signs].map((sign) => [sign, typed])),
	);
	const SIGNS = new RegExp(`[${[...PRINTED.keys()].join("")}]`, "g");
	/** White space to make one space of, which most spaces are already. */
	const SPACES = /[^\S ]\s*| \s+/g;
	const fold = (text: string) =>
		text
			.toLowerCase()
			.replace(SIGNS, (sign) => PRINTED.get(sign) ?? sign)
			.normalize("NFKD")
			.replace(/[\p{M}\p{Cf}]/gu, "")
			.replace(SPACES, " ");
	const clean = (text: string | null | undefined) => (text ?? "").replace(SPACES, " ").trim();

	/** The blocks of text in `root`, itself included, in document order; a block's own text leaves out the blocks inside it. */
	function blocks(root: Element): SearchBlock[] {
		const found = new Map<Element, SearchBlock>();
		const walker = document.createTreeWalker(
			root,
			NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
			FILTER,
		);
		let last: Element | null | undefined;
		let apart = false;
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			if (!(node instanceof Text)) {
				apart ||= node.nodeName === "BR";
				continue;
			}
			const parent = node.parentElement;
			const el = parent?.closest("svg g[data-ref]") ?? parent?.closest(BLOCKS);
			if (!(parent && el)) {
				continue;
			}
			const block = found.get(el) ?? { el, text: "", nodes: [] };
			found.set(el, block);
			const cell = parent.closest(CELLS) ?? el;
			if (block.text && (apart || cell !== last)) {
				block.text += " ";
			}
			block.nodes.push([node, block.text.length]);
			block.text += node.data;
			last = cell;
			apart = false;
		}
		return [...found.values()].filter((block) => block.text.trim());
	}

	/** The entries of the overview: each section with a heading is a chapter, by its name in the navigation; the rest is the page's. */
	function overview(root: Element): SearchEntry[] {
		const title = clean(root.querySelector("h1")?.textContent) || document.title;
		return read(root, (el) => {
			const section = el.closest<HTMLElement>("[data-overview] > section");
			const heading = section?.querySelector<HTMLElement>(":scope > h2");
			return section && heading
				? {
						place: clean(section.dataset.nav ?? heading.dataset.nav) || clean(heading.textContent),
						heading,
						to: section,
					}
				: { place: title, heading: root.querySelector("h1") };
		});
	}

	/** The entries of a View whose content the page holds; its heading opens it as a link would. */
	function view(root: HTMLElement): SearchEntry[] {
		const route = root.dataset.view ?? "";
		const to = route.replace(/\?/g, "%3F");
		const heading = root.querySelector("h1, h2");
		const linked = window.Views?.titles(route.split("/")[0] ?? "").get(route) ?? "";
		const place = clean(heading?.textContent) || linked || route;
		const own = read(root, () => ({ place, heading, to, alias: linked }));
		return heading ? own : [{ to, place, section: "", text: place, name: linked }, ...own];
	}

	/** Reads `root`'s blocks in order, each under the last heading before it in its place. */
	function read(
		root: Element,
		placeOf: (el: Element) => {
			place: string;
			heading: Element | null;
			to?: Element | string;
			alias?: string;
		},
	): SearchEntry[] {
		let within = "";
		let section = "";
		return blocks(root).map((block) => {
			const { el } = block;
			const { place, heading, to, alias } = placeOf(el);
			const text = clean(block.text);
			section = place === within ? section : "";
			within = place;
			if (el === heading) {
				return { to: to ?? el, el, place, section: "", text, name: alias || place };
			}
			if (!el.matches(HEADINGS)) {
				return { to: el, el, place, section, text };
			}
			section = text;
			return { to: el, el, place, section: "", text, name: "" };
		});
	}

	/** Every text and number in a record, in the order the data has them. */
	const values = (value: unknown): string[] =>
		typeof value === "string" || typeof value === "number"
			? [String(value)]
			: value && typeof value === "object"
				? Object.values(value).flatMap(values)
				: [];

	/** The records of the Views the browser fills, which are in the page only as data: what a View writes around them is not found. */
	function records(): SearchEntry[] {
		const data: { v?: string; p?: { records?: Record<string, unknown> } }[] = JSON.parse(
			document.getElementById("explainer-islands")?.textContent ?? "[]",
		);
		return data.flatMap(({ v, p }) => {
			if (v === undefined || !p?.records) {
				return [];
			}
			const titles = window.Views?.titles(v);
			return Object.entries(p.records).flatMap(([param, record]) => {
				const to = `${v}/${param.replace(/[%?#]/g, encodeURIComponent)}`;
				const place = titles?.get(`${v}/${param}`) || param;
				return [
					{ to, place, section: "", text: place, name: param },
					{ to, place, section: "", text: clean(values(record).join(" · ")) },
				];
			});
		});
	}

	/** `text` folded, with the offset in `text` each folded character is from, and one past the end. */
	function mapped(text: string) {
		let folded = "";
		const from: number[] = [];
		let at = 0;
		for (const char of text) {
			const typed = char > " " && char < "\x7f" ? char.toLowerCase() : fold(char);
			const next = folded.endsWith(" ") ? typed.trimStart() : typed;
			for (let i = 0; i < next.length; i++) {
				from.push(at);
			}
			folded += next;
			at += char.length;
		}
		return { folded, from: [...from, at] };
	}

	/** Where `words` stand in `text`, as start and end offsets in order, one stretch where they touch or overlap. */
	function spots(text: string, words: string[]): [number, number][] {
		const { folded, from } = mapped(text);
		const inside = Array.from({ length: text.length + 1 }, () => false);
		for (const word of words) {
			for (let k = folded.indexOf(word); k >= 0; k = folded.indexOf(word, k + word.length)) {
				let end = k + word.length;
				// The end is where the next character starts, so a mark over the last letter is in it.
				while (from[end] === from[end - 1]) {
					end++;
				}
				inside.fill(true, from[k], from[end]);
			}
		}
		return inside.flatMap((on, start): [number, number][] =>
			on && !inside[start - 1] ? [[start, inside.indexOf(false, start)]] : [],
		);
	}

	/** The words' places in a block, as ranges of the page. */
	const ranges = ({ text, nodes }: SearchBlock, words: string[]) =>
		spots(text, words).flatMap(([start, end]) => {
			const first = nodes.findLast(([, at]) => at <= start);
			const last = nodes.findLast(([, at]) => at < end);
			if (!(first && last)) {
				return [];
			}
			const range = document.createRange();
			range.setStart(first[0], Math.min(start - first[1], first[0].length));
			range.setEnd(last[0], Math.min(end - last[1], last[0].length));
			return [range];
		});

	window.SearchText = {
		fold,
		blocks,
		spots,
		ranges,
		entries() {
			const page = document.querySelector("[data-overview]");
			const views = [...document.querySelectorAll<HTMLElement>("[data-view]:not([data-fill])")];
			return [...(page ? overview(page) : []), ...views.flatMap(view), ...records()];
		},
	};
}
