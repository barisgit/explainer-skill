/* scrolly: a Stepper in <div class="scrolly"> steps as its captions scroll past (kit layouts). pack includes it, with kit:layouts.css,
   for that markup. From 56rem the captions stand as text beside the figure, and scrolling sets the step. Compact (the default): the
   steps run first to last while the figure stands at its pin on screen, from the block's top reaching the pin to its bottom pushing
   the figure on (a pin held for less than three quarters of a window, a block no taller than its figure never pins it: that much scroll around its middle), within the scroll the
   page has, so the first step shows at the page's top and the last at its end; each step holds for its caption's share of the
   captions' height. A compact Mermaid chain can instead scroll as one column of caption/node pairs.
   Pinned (class="scrolly pinned"): the caption crossing 60% of the window is the
   step. The player hides while scrolling sets the step, and the arrow keys (stepper focused) scroll to theirs, so scroll and step
   never disagree; a compact block on a page too short to scroll keeps its player. Narrower, and in print, it is the plain Stepper
   with its controls. It sets steps through Steps.refresh, the stepper's own contract, and eases them as a reader's step does. */
// biome-ignore lint/complexity/noExcessiveLinesPerFunction: the IIFE only scopes the kit file's names away from the page; the code in it is split into small functions
(() => {
	const WIDE = matchMedia("screen and (min-width: 56rem)");
	const STILL = matchMedia("(prefers-reduced-motion: reduce)");
	/** steps.js's motion window: the 220 ms transition and a frame to start it. */
	const MOTION_MS = 280;
	/** How long a scroll the script started may take before scroll positions count again. */
	const HOLD_MS = 1200;
	/** The pinned form's reading line: a caption is current once its top passes 60% of the window, so it reads near the middle. */
	const PINNED_LINE = 0.6;
	/** The least scroll a compact block's steps run over, in windows, where the figure has no scroll of its own at its pin. */
	const MIN_RUN = 0.75;

	interface Scrolly {
		root: HTMLElement;
		pinned: boolean;
		/** The step the script set last, so a stepchange it caused is told from the reader's. */
		step: number;
		/** While the script scrolls to a step: that step, and until when scroll positions are ignored. */
		hold: { step: number; until: number } | null;
		motion: number | undefined;
	}

	const captionsOf = (root: HTMLElement) => [
		...root.querySelectorAll<HTMLElement>(":scope > [data-captions] > li"),
	];
	const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

	/** Match by ref, not SVG paint order. Try the natural-size drawing and its narrower caption
	 * column together. Keep the usual pin if the captions would collide or the nodes branch. */
	function alignChain(root: HTMLElement) {
		const svg = root.querySelector<SVGSVGElement>(
			":scope > .mermaid:is(:first-child, [data-captions] + *) > svg.pele-flowchart:not([data-phone])",
		);
		if (!svg || !WIDE.matches || root.parentElement?.classList.contains("pinned")) {
			root.removeAttribute("data-aligned");
			return;
		}
		const captions = captionsOf(root);
		const nodes = [...svg.querySelectorAll<SVGGElement>(".pele-node")];
		const byRef = new Map(nodes.map((node) => [node.dataset.ref, node]));
		const list = captions[0]?.parentElement;
		if (
			!list ||
			captions.length < 2 ||
			nodes.length !== captions.length ||
			captions.some((li) => !li.dataset.refs || !byRef.has(li.dataset.refs))
		) {
			root.removeAttribute("data-aligned");
			return;
		}
		root.toggleAttribute("data-aligned", true);
		let bottom =
			list.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(list).paddingTop);
		let axis: number | undefined;
		const gaps = captions.map((li) => {
			const box = byRef.get(li.dataset.refs)?.getBoundingClientRect();
			if (!box?.height) {
				return -1;
			}
			const x = box.left + box.width / 2;
			axis ??= x;
			const height = li.getBoundingClientRect().height;
			const top = box.top + (box.height - height) / 2;
			const gap = top - bottom;
			bottom = top + height;
			return Math.abs(x - axis) < 1 ? gap : -1;
		});
		if (gaps.some((gap) => gap < 0) || root.scrollWidth > root.clientWidth + 1) {
			root.removeAttribute("data-aligned");
			return;
		}
		for (const [i, li] of captions.entries()) {
			li.style.setProperty("--caption-gap", `${gaps[i]}px`);
		}
	}

	/** The block's sticky figure (an HTML or SVG child, as layouts.css pins either), or null. */
	function stickyFigure(root: HTMLElement): (HTMLElement | SVGElement) | null {
		for (const el of root.children) {
			if (
				(el instanceof HTMLElement || el instanceof SVGElement) &&
				getComputedStyle(el).position === "sticky"
			) {
				return el;
			}
		}
		return null;
	}

	/** The window scroll over which a compact block's steps run first to last; empty when the page cannot scroll through it. */
	function runway(root: HTMLElement): { start: number; end: number } {
		const box = root.getBoundingClientRect();
		const top = box.top + window.scrollY;
		const h = window.innerHeight;
		const max = document.documentElement.scrollHeight - h;
		if (root.hasAttribute("data-aligned")) {
			// Follow the rows past the window's middle. The player below them must not create
			// the very scroll that hides it on a page that would otherwise fit.
			const player = root.querySelector<HTMLElement>(":scope > .player")?.offsetHeight ?? 0;
			const room = Math.max(0, max - player);
			return {
				start: clamp(top - h / 2, 0, room),
				end: clamp(top + box.height - player - h / 2, 0, room),
			};
		}
		const figure = stickyFigure(root);
		const figureHeight = figure ? figure.getBoundingClientRect().height : box.height;
		const stuck = figure ? Number.parseFloat(getComputedStyle(figure).top) : Number.NaN;
		const pinned = Number.isFinite(stuck) ? stuck : (h - figureHeight) / 2;
		// While the figure stands at its pin it is whole on screen: from the block's top reaching the pin to its bottom pushing the figure on.
		let start = top - pinned;
		let end = top + box.height - pinned - figureHeight;
		// Where the figure stands at its pin for less than MIN_RUN of a window (a block no taller than its figure never pins it), the steps run that long around its middle.
		const room = (MIN_RUN * h - (end - start)) / 2;
		if (room > 0) {
			start -= room;
			end += room;
		}
		return { start: clamp(start, 0, max), end: clamp(end, 0, max) };
	}

	interface Run {
		start: number;
		end: number;
		tops: number[];
	}

	/** The compact block measured once: its runway and captions' tops; null where the page cannot scroll through it. */
	function measure(root: HTMLElement): Run | null {
		const { start, end } = runway(root);
		const tops = slots(root);
		if (!tops || end <= start) {
			return null;
		}
		// Every aligned step needs a whole scroll pixel, even on a page barely taller than its window.
		if (
			root.hasAttribute("data-aligned") &&
			tops.some((top, i) => ((tops[i + 1] ?? 1) - top) * (end - start) < 1)
		) {
			return null;
		}
		return { start, end, tops };
	}

	/** Each step starts at its caption, or halfway across the gap for aligned pairs. Fractions of the list height. */
	function slots(root: HTMLElement): number[] | null {
		const list = root.querySelector<HTMLElement>(":scope > [data-captions]");
		const box = list?.getBoundingClientRect();
		if (!box?.height) {
			return null;
		}
		const rows = root.hasAttribute("data-aligned");
		let previous = box.top;
		return captionsOf(root).map((li) => {
			const item = li.getBoundingClientRect();
			const start = rows ? (previous + item.top) / 2 : item.top;
			previous = item.bottom;
			return (start - box.top) / box.height;
		});
	}

	/** The step scrolling puts the reader on, or 0 where scrolling sets none. */
	function scrolledStep(s: Scrolly, run: Run | null): number {
		const captions = captionsOf(s.root);
		if (s.pinned) {
			const at = window.innerHeight * PINNED_LINE;
			return Math.max(1, captions.filter((li) => li.getBoundingClientRect().top <= at).length);
		}
		if (!run) {
			return 0;
		}
		const { start, end, tops } = run;
		const progress = clamp((window.scrollY - start) / (end - start), 0, 1);
		// The last step at the runway's end, though its caption's top is short of the list's bottom.
		return progress >= 1
			? captions.length
			: Math.max(1, tops.filter((top) => top <= progress).length);
	}

	/** Where the window scrolls to show `step`: its caption on the reading line, or the middle of its share of the runway. */
	function scrollFor(s: Scrolly, step: number): number | null {
		const caption = captionsOf(s.root)[step - 1];
		if (!caption) {
			return null;
		}
		if (s.pinned) {
			return (
				window.scrollY + caption.getBoundingClientRect().top - window.innerHeight * PINNED_LINE + 1
			);
		}
		const run = measure(s.root);
		if (!run) {
			return null;
		}
		const { start, end, tops } = run;
		const from = tops[step - 1] ?? 0;
		const to = tops[step] ?? 1;
		return start + ((from + to) / 2) * (end - start);
	}

	/** Shows `step`, easing the change like a reader's step unless it is the first sync. */
	function show(s: Scrolly, step: number, ease: boolean) {
		if (ease) {
			// steps.js scopes its transitions to data-step-motion; set in the same task as the step's classes, one style pass takes both.
			clearTimeout(s.motion);
			s.root.dataset.stepMotion = step < s.step ? "back" : "forward";
			s.motion = window.setTimeout(() => delete s.root.dataset.stepMotion, MOTION_MS);
		}
		s.step = step;
		Steps.refresh(s.root, step);
	}

	function sync(s: Scrolly, ease: boolean) {
		const step =
			WIDE.matches && s.root.hasAttribute("data-live")
				? scrolledStep(s, s.pinned ? null : measure(s.root))
				: 0;
		// layouts.css hides the player while this attribute is on: scrolling is the control then.
		s.root.toggleAttribute("data-scrolling", step > 0);
		if (!step) {
			return;
		}
		if (s.hold && (step === s.hold.step || performance.now() > s.hold.until)) {
			s.hold = null;
		}
		if (!s.hold && step !== s.step) {
			show(s, step, ease);
		}
	}

	/** A step the reader took with the stepper's keys (or its player, where it shows): scroll to where scrolling shows that step. */
	function follow(s: Scrolly, step: number) {
		if (!WIDE.matches || step === s.step) {
			return;
		}
		s.step = step;
		const top = scrollFor(s, step);
		if (top === null) {
			return;
		}
		s.hold = { step, until: performance.now() + HOLD_MS };
		window.scrollTo({ top, behavior: STILL.matches ? "auto" : "smooth" });
	}

	/** Align the pairs or centre the sticky figure in the window (layouts.css reads --scrolly-top). */
	function layout(root: HTMLElement) {
		alignChain(root);
		const el = stickyFigure(root);
		if (el) {
			const top = Math.max(24, (window.innerHeight - el.getBoundingClientRect().height) / 2);
			el.style.setProperty("--scrolly-top", `${Math.round(top)}px`);
		}
	}
	const sized = new ResizeObserver((entries) => {
		for (const root of new Set(entries.map((entry) => entry.target.parentElement))) {
			if (root) {
				layout(root);
			}
		}
		// A font or height change moves the captions under the scroll: the step follows without waiting for the reader.
		for (const s of all) {
			sync(s, false);
		}
	});

	/** Equal-size replacements and ref edits do not trigger ResizeObserver or stepchange.
	 * Watch only the drawing and captions, not the player or the state attributes we write. */
	function watchContent(s: Scrolly) {
		const { root } = s;
		let children: Element[] = [];
		const changes = new MutationObserver((records) => {
			if (records.some((record) => record.target === root)) {
				observe();
			}
			layout(root);
			sync(s, false);
		});
		function observe() {
			changes.disconnect();
			changes.observe(root, { childList: true });
			for (const el of children) {
				sized.unobserve(el);
			}
			children = [...root.children];
			for (const el of children) {
				sized.observe(el);
				if (el.matches("[data-captions], .mermaid")) {
					changes.observe(el, {
						subtree: true,
						childList: true,
						attributeFilter: ["data-refs", "data-ref"],
					});
				}
			}
		}
		observe();
	}

	const all: Scrolly[] = [];
	for (const root of document.querySelectorAll<HTMLElement>(".scrolly > [data-stepper]")) {
		const pinned = root.parentElement?.classList.contains("pinned") ?? false;
		const s: Scrolly = { root, pinned, step: 0, hold: null, motion: undefined };
		all.push(s);
		watchContent(s);
		root.addEventListener("stepchange", (event) => {
			const step = event instanceof CustomEvent ? Number(event.detail?.step) : 0;
			if (step) {
				follow(s, step);
			}
		});
		layout(root);
		sync(s, false);
	}

	let queued = false;
	const onScroll = () => {
		if (!queued) {
			queued = true;
			requestAnimationFrame(() => {
				queued = false;
				for (const s of all) {
					sync(s, true);
				}
			});
		}
	};
	const resync = () => {
		for (const s of all) {
			layout(s.root);
			sync(s, false);
		}
	};
	if (all.length) {
		addEventListener("scroll", onScroll, { passive: true });
		addEventListener("resize", resync, { passive: true });
		// A view opening shows a scrolly that had no boxes; crossing into the wide layout puts the step where the reader is.
		addEventListener("hashchange", resync);
		WIDE.addEventListener("change", resync);
	}
})();
