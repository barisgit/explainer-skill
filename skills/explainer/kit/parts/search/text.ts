/* search text: what kit:search.js searches and how it matches, not referenced from pages: pack joins it in front of search.js.
   blocks(root) reads the page as a reader does, a paragraph, table row, code line or diagram node at a time; entries() are those
   of the overview and every View with where each stands. The records of the Views the browser fills are read by the same rules
   where pack draws them (src/mdx/record-text.ts), which writes their lines into the page. spots() and ranges() find words in a
   text or a block whatever their case, diacritics and typographic signs. */
{
	/** Not the page's own text (navigation, the values of controls, texts for screen readers, footnote marks), a copy of what is
	 *  there already, or an answer the reader has yet to open. A Chart's and a Plot's texts are redrawn with them. */
	const SKIP =
		"nav, .back, button:not(.term), select, input, textarea, output, script, style, template, [hidden], [aria-hidden=true], .vh, .controls, .controls-state, .toolbar, .facets, .player, .plot-strip, fieldset.answer, .chart, .plot, .sim-corner, .sim-panel, .code-language, .recall:not([data-first]), svg[data-phone], svg title, svg desc, svg defs, annotation, [data-footnote-ref], [data-footnote-backref], .explain, details.answer, [data-verdict], [data-readout], [role=status], .reply-ui, .keep-clear";
	const BLOCKS =
		"p, li, dt, dd, h1, h2, h3, h4, h5, h6, tr, caption, figcaption, summary, legend, label, blockquote, pre, .code-line, .recall, .tree a, div, section, article, figure, header, footer, details, main, svg text";
	/** A part of a drawing: a block with all its texts, whatever block is inside it. */
	const PART = "svg g[data-ref]";
	/** Parts of one block that stand apart without a space between them in the markup. */
	const CELLS =
		"td, th, tspan, svg text, .tree summary > *, .tree a > *, .tree .tree-row > *, .tree .tree-head > *, .numeric-entry > *";
	/** What the router, a fold, a Term or a diagram's copy for phones hides, and shows again for a result in it. */
	const OPENS = "[data-view], [data-overview], [data-chapter-away], .recall, svg";
	/**
	 * Whether the page's own CSS keeps an element off the screen, where no result could lead. A bare element is taken to show:
	 * a rule names what it hides by a class or another attribute, and the style of all that closed views hold is slow to ask.
	 */
	const unseen = (el: Element) =>
		el.attributes.length > 0 && getComputedStyle(el).display === "none" && !el.matches(OPENS);
	const FILTER = (node: Node) =>
		node instanceof Element && (node.matches(SKIP) || unseen(node))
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

	/** Joins pieces of text into their blocks, in the order each starts; those of two cells, or with a break between, stand a space apart. */
	function join<Block, Node>(pieces: Iterable<SearchPiece<Block, Node>>) {
		const found = new Map<Block, SearchBlock<Block, Node>>();
		let last: unknown;
		for (const { el, cell, apart, text, node } of pieces) {
			const block = found.get(el) ?? { el, text: "", nodes: [] };
			found.set(el, block);
			if (block.text && (apart || cell !== last)) {
				block.text += " ";
			}
			block.nodes.push([node, block.text.length]);
			block.text += text;
			last = cell;
		}
		return [...found.values()].filter((block) => block.text.trim());
	}

	function* pieces(root: Element): Generator<SearchPiece<Element, Text>> {
		const walker = document.createTreeWalker(
			root,
			NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
			FILTER,
		);
		let apart = false;
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			if (!(node instanceof Text)) {
				apart ||= node.nodeName === "BR";
				continue;
			}
			const parent = node.parentElement;
			const el = parent?.closest(PART) ?? parent?.closest(BLOCKS);
			if (parent && el) {
				const cell = parent === el ? el : parent.closest(CELLS);
				yield { el, cell: cell && el.contains(cell) ? cell : el, apart, text: node.data, node };
				apart = false;
			}
		}
	}

	/** The blocks of text in `root`, itself included, in document order; a block's own text leaves out the blocks inside it. */
	const blocks = (root: Element): SearchBlock[] => join(pieces(root));

	/** A block to list: where it leads, its text and its level as a heading, 0 for none. */
	interface Line {
		to: Element | string;
		text: string;
		level: number;
	}

	/** A heading that holds a formula, a line break or a footnote mark has its text in one line from pack (data-plain). */
	const plain = (el: Element) => el.getAttribute("data-plain");

	const linesOf = (root: Element): Line[] =>
		blocks(root).map(({ el, text }) => ({
			to: el,
			text: clean(plain(el) ?? text),
			level: Number(/^H([1-6])$/.exec(el.tagName)?.[1] ?? 0),
		}));

	/** The entries of `lines` in order, each under the last heading before it in its place; `head` is the place's own heading. */
	function listed(
		lines: Line[],
		stopOf: (line: Line) => { place: SearchPlace; head: boolean },
	): SearchEntry[] {
		let within: SearchPlace | undefined;
		let section = "";
		return lines.map((line) => {
			const { to, text, level } = line;
			const { place, head } = stopOf(line);
			section = place === within ? section : "";
			within = place;
			if (head) {
				return { to, place, section: "", text, name: [place.name, ...place.others].join(" ") };
			}
			if (!level) {
				return { to, place, section, text };
			}
			section = text;
			return { to, place, section: "", text, name: "" };
		});
	}

	/** The entries of the overview: each section with a heading is a chapter, by its name in the navigation; the rest is the page's. */
	function overview(root: Element): SearchEntry[] {
		const page = { place: { name: document.title, others: [] }, heading: root.querySelector("h1") };
		const chapters = new Map(
			[...root.querySelectorAll(":scope > section")].flatMap((section) => {
				const heading = section.querySelector(":scope > h2");
				const nav = clean(section.getAttribute("data-nav") ?? heading?.getAttribute("data-nav"));
				const name = heading && (nav || clean(plain(heading) ?? blocks(heading)[0]?.text));
				return name ? [[section, { place: { name, others: [] }, heading }]] : [];
			}),
		);
		return listed(linesOf(root), ({ to }) => {
			const section = to instanceof Element && to.closest("[data-overview] > section");
			const { place, heading } = (section && chapters.get(section)) || page;
			return { place, head: to === heading };
		});
	}

	/** A block's text as pack writes it for a record, and its level when it is a heading. */
	type RecordLine = [text: string, level?: number];

	/** Every View by its route: the static ones as the page holds them, the records of the others as pack wrote them. */
	function views(): [string, Line[]][] {
		const records: Record<string, RecordLine[]> = JSON.parse(
			document.querySelector("script#explainer-search")?.textContent ?? "{}",
		);
		return [
			...[...document.querySelectorAll<HTMLElement>("[data-view]:not([data-fill])")].map(
				(root): [string, Line[]] => [
					(root.dataset.view ?? "").replace(/\?/g, "%3F"),
					linesOf(root),
				],
			),
			...Object.entries(records).map(([to, lines]): [string, Line[]] => [
				to,
				lines.map(([text, level = 0]) => ({ to, text, level })),
			]),
		];
	}

	/** The entries of the Views, each under its heading, which opens it at its top; one without a heading is listed by its link. */
	function viewEntries(): SearchEntry[] {
		const namesOf = Views.names();
		const all = views().map(([to, lines]) => {
			const heading = lines.find(({ level }) => level === 1 || level === 2);
			const others = namesOf(to);
			return { to, lines, heading, others, name: heading?.text ?? others[0] ?? to };
		});
		const times = new Map<string, number>();
		for (const { name } of all) {
			times.set(name, (times.get(name) ?? 0) + 1);
		}
		return all.flatMap(({ to, lines, heading, others, name }) => {
			// Views of one heading are told apart by the links to them.
			const told = times.get(name) === 1 ? name : `${name} (${others[0]})`;
			const place = { name: told, others };
			const head = { to, text: told, level: 1 };
			return listed(
				heading ? lines.map((line) => (line === heading ? head : line)) : [head, ...lines],
				(line) => ({ place, head: line === head }),
			);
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
		SKIP,
		BLOCKS,
		PART,
		CELLS,
		fold,
		clean,
		join,
		blocks,
		spots,
		ranges,
		entries() {
			const page = document.querySelector("[data-overview]");
			return [...(page ? overview(page) : []), ...viewEntries()];
		},
	};
}
