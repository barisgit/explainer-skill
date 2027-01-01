/* steps: stepper from attributes: data-stepper on a container, data-step="2 4" on parts (HTML or hand-built SVG), <ol data-captions>; adds Back, Next, the count and arrow keys. Needs kit:theme.css.
   <figure class="fig" data-stepper>             any element; the controls are added before the captions (else at its end),
                                                 or a direct div.player child is wired instead when it holds all five: Back,
                                                 Play, Next, the range and the output (kit Stepper renders one with kit
                                                 Transport); one missing any of them is left alone and steps.js builds its own
     <g data-step="2">  <p data-step="0 3">      a part appears at the first listed step and is lit (is-now) on every listed one;
                                                 0 = visible from the start, lit later; a part without data-step never changes
     <ol data-captions><li>Step 1 text</li><li data-refs="m2 call">Step 2 text</li></ol>   one li per step; the current one shows
   </figure>
   data-refs on a caption names refs (kit link) its step shows and lights, anywhere on the page, Mermaid parts included: a ref
   is not-yet (faded, not hidden) before the first step naming it and now (lit) on each step that names it, written as data-state by kit:link.js.
   Steps count from 1; the number of steps is the number of captions, else the highest step used. The stepper opens on the last
   step (the complete picture, same as print and without JS); data-start="1" on the stepper opens it on step 1 instead (any
   number works; study pages start at the beginning).
   The stepper has Back, Next and the count, plus a scrubber from five steps. In data-controls, use scrubber or no-scrubber
   to override the default, and play to add Play for a sequence that is really time: it restarts from step 1 on request.
   A Mermaid diagram steps through its parts' refs in data-refs (pack refuses data-steps on one).
   Labels: the texts the stepper adds are English. A page in another language sets them, with those of the other kit scripts, in the
   page's frontmatter labels, one key: text per line (back: Nazaj). Keys here:
   back "Back", play "Play", pause "Pause", next "Next", stepControls "Step controls" (the controls' accessible name), step "Step"
   (the scrubber's), stepper "Step-through; use the arrow keys" (the stepper's, unless it has an aria-label). A key left out stays English.
   Controls: <button data-go="-1"> is Back and <button data-go="1"> is Next (check --do click:'[data-go="1"]' steps forward), then
   <button data-play> (Play) and the range input if shown. Focus the stepper (Tab or click inside) and use Left/Right/Home/End.
   Listen for steps: el.addEventListener("stepchange", (e) => e.detail.step). A stepper with no data-step parts or data-refs must
   redraw on it; check warns about one whose steps change only the captions.
   Changing the content: a page may swap scenarios by replacing the captions (ol.innerHTML = ...) or the parts. Replacing
   the children of the [data-captions] list is picked up by itself; after any other replacement call Steps.refresh(el, step?). It re-reads
   captions and parts, so the step count follows the new content; each stepper counts for itself, so steppers on one page may
   have different lengths. Position: it stays on the current step (clamped to the new count), or on the new last step if it was on the last;
   Steps.refresh(el, 1) restarts. A stepper left with fewer than 2 steps hides its controls and shows everything; they return when it grows.
   A [data-stepper] the page adds after load starts with Steps.refresh(el); Steps.dispose(el) takes one down before the page drops it:
   no controls, everything shown, no listeners. A stepper inside another steps on its own: neither moves the other's parts.
   stepchange fires when the step or the count changes, never for a refresh that changes neither: the page redraws its own state after
   replacing content, whether or not the event fires. The opening step is announced once the page has loaded (after its scripts and
   DOMContentLoaded handlers), so a listener added while loading hears it, also with data-start; one added after load misses it.
   The parts and caption ease when the reader steps, not on opening or restore. Under reduced motion there are no transitions;
   Play still advances because the reader asked for it. */
// biome-ignore lint/complexity/noExcessiveLinesPerFunction: the IIFE only scopes the kit file's names away from the page; the code in it is split into small functions
(() => {
	const PLAY_MS = 3000;
	// The 220 ms transition starts at the next paint; leave it time to finish before disarming.
	const MOTION_WINDOW_MS = 280;
	const steppers = new WeakMap<Element, Stepper>();
	// Until the page's own scripts have run, steppers show their state but announce nothing: a listener the page adds later must hear the opening step.
	let loaded = false;

	/** The English texts, by kitLabels key. */
	const LABELS = {
		back: "Back",
		play: "Play",
		pause: "Pause",
		next: "Next",
		stepControls: "Step controls",
		step: "Step",
		stepper: "Step-through; use the arrow keys",
	};
	/** The page's text for `key`, else the English one. Read at each use, so kitLabels may be set after this script. */
	const kitText = (key: keyof typeof LABELS) => window.kitLabels?.[key] || LABELS[key];

	/** An element the stepper's own markup is known to contain. */
	function need<T extends Element>(root: ParentNode, selector: string): T {
		const el = root.querySelector<T>(selector);
		if (!el) {
			throw new Error(`kit:steps.js: no ${selector}`);
		}
		return el;
	}

	// Texts are set as text afterwards: a page's label is never parsed as markup.
	const button = (attrs: string, primary = false) =>
		`<button type="button" class="btn${primary ? " primary" : ""}" ${attrs}></button>`;

	/** The controls a player holds: Back, Play, Next, the range and the output. */
	const CONTROLS = {
		back: "[data-go='-1']",
		play: "[data-play]",
		next: "[data-go='1']",
		range: "input[type=range]",
		readout: "output",
	};

	/**
	 * The stepper's player: the one the Stepper component rendered (kit Transport, hidden until wired) when it holds every
	 * control, else one built here, as for a stepper written as attributes. test/stepper-player.test.ts keeps the two equal once
	 * wired.
	 */
	function playerOf(root: HTMLElement): HTMLElement {
		const rendered = root.querySelector<HTMLElement>(":scope > div.player");
		if (rendered && Object.values(CONTROLS).every((selector) => rendered.querySelector(selector))) {
			return rendered;
		}
		const bar = document.createElement("div");
		bar.className = "player";
		bar.setAttribute("role", "group");
		bar.innerHTML = `${button('data-go="-1"')}${button('data-play aria-pressed="false"', true)}${button('data-go="1"')}<input type="range" min="1" data-keep="off"><output></output>`;
		return bar;
	}

	/** One stepper: its controls, the current step and the content it steps through. */
	class Stepper {
		parts: { el: Part; steps: number[] }[] = [];
		/** The steps whose captions name each ref in data-refs. */
		refSteps = new Map<string, number[]>();
		captions: Element[] = [];
		total = 0;
		step = 0;
		timer: number | undefined;
		motionTimer: number | undefined;
		announced = "";
		wired = false;
		readonly root: HTMLElement;
		readonly bar: HTMLElement;
		/** Ends the listeners on the stepper and its player. */
		readonly listening = new AbortController();
		readonly back: HTMLButtonElement;
		readonly play: HTMLButtonElement;
		readonly next: HTMLButtonElement;
		readonly range: HTMLInputElement;
		readonly readout: HTMLOutputElement;
		readonly watcher: MutationObserver;
		/** The page wrote the player itself (kit Stepper does). */
		readonly rendered: boolean;
		/** The page named the stepper itself; the kit's name is only a fallback. */
		readonly named: boolean;
		/** Original accessibility/focus attributes before wiring, restored on disposal. */
		readonly savedAttrs: [string, string | null][];

		constructor(root: HTMLElement) {
			this.root = root;
			this.named = root.hasAttribute("aria-label");
			this.savedAttrs = ["tabindex", "role", "aria-label"].map((name) => [
				name,
				root.getAttribute(name),
			]);
			if (root.dataset.labels !== undefined) {
				// v0.7.0 read per-stepper labels; a page written for it would otherwise turn English without a word.
				console.warn(
					"kit:steps.js: data-labels is no longer read; set the texts in the page's frontmatter labels (kit labels)",
				);
			}
			this.bar = playerOf(root);
			this.rendered = this.bar.parentElement === root;
			this.back = need(this.bar, CONTROLS.back);
			this.play = need(this.bar, CONTROLS.play);
			this.next = need(this.bar, CONTROLS.next);
			this.range = need(this.bar, CONTROLS.range);
			this.readout = need(this.bar, CONTROLS.readout);
			this.bindControls();
			this.bindKeys();
			// Replacing the captions' children re-reads without the page's help. Re-pointed at every refresh, since the list itself may be new.
			this.watcher = new MutationObserver(() => this.refresh());
		}

		/** Whether `el` is in this stepper itself, not in one inside it or in a live page's FigScope inside it. */
		owns(el: Element) {
			return (
				el.parentElement?.closest("[data-stepper]") === this.root &&
				el.closest(".fig-scope") === this.root.closest(".fig-scope")
			);
		}

		show(target: number, animate = false) {
			const step = Math.max(1, Math.min(this.total, target));
			if (step !== this.step) {
				this.stepMotion(animate && this.step > 0 ? step - this.step : 0);
			}
			this.step = step;
			for (const { el, steps } of this.parts) {
				el.classList.toggle("is-on", Math.min(...steps) <= this.step);
				el.classList.toggle("is-now", steps.includes(this.step));
			}
			for (const [i, caption] of this.captions.entries()) {
				caption.classList.toggle("is-now", i === this.step - 1);
			}
			this.declareStates();
			this.back.disabled = this.step === 1;
			this.next.disabled = this.step === this.total;
			this.range.value = String(this.step);
			this.readout.textContent = `${this.step} / ${this.total}`;
			if (loaded) {
				this.announce();
			}
		}

		/**
		 * Scopes the transitions to a step change, so later hovering and theme changes stay instant. The attribute names the
		 * direction of `by` steps (forward or back), which the new caption comes in from; 0 ends the motion.
		 */
		stepMotion(by: number) {
			clearTimeout(this.motionTimer);
			if (by) {
				this.root.dataset.stepMotion = by > 0 ? "forward" : "back";
				this.motionTimer = window.setTimeout(
					() => delete this.root.dataset.stepMotion,
					MOTION_WINDOW_MS,
				);
			} else {
				delete this.root.dataset.stepMotion;
			}
		}

		/**
		 * Declares the states of the refs the captions name, for kit:link.js to write: now on a step that names the ref, not-yet
		 * before the first, none after. Step 0 (too few steps to step) declares nothing, so every part shows.
		 */
		declareStates() {
			const states = [...this.refSteps].map(([ref, steps]) => [
				ref,
				steps.includes(this.step)
					? "now"
					: this.step && this.step < Math.min(...steps)
						? "not-yet"
						: "",
			]);
			if (states.length && this.step) {
				this.root.dataset.refStates = JSON.stringify(Object.fromEntries(states));
			} else {
				delete this.root.dataset.refStates;
			}
		}

		playLabel(key: "play" | "pause") {
			this.play.textContent = kitText(key);
			this.play.title = kitText(key);
		}

		/**
		 * Writes the texts the stepper adds. Runs at every refresh and once more when the page's scripts have run, so labels the page
		 * sets after this script reach a stepper drawn before them.
		 */
		writeTexts() {
			this.bar.setAttribute("aria-label", kitText("stepControls"));
			this.back.textContent = kitText("back");
			this.playLabel(this.timer ? "pause" : "play");
			this.next.textContent = kitText("next");
			this.range.setAttribute("aria-label", kitText("step"));
			// A stepper too short to step is not a control group (refresh), so it gets no name either.
			if (this.wired && !this.named) {
				this.root.setAttribute("aria-label", kitText("stepper"));
			}
		}

		/** Fires stepchange when the step or the count differs from the last announcement. */
		announce() {
			const state = `${this.step}/${this.total}`;
			if (this.step && this.announced !== state) {
				this.announced = state;
				this.root.dispatchEvent(
					new CustomEvent("stepchange", {
						bubbles: true,
						detail: { step: this.step, steps: this.total },
					}),
				);
			}
		}

		stop() {
			clearInterval(this.timer);
			this.timer = undefined;
			this.playLabel("play");
			this.play.setAttribute("aria-pressed", "false");
		}

		bindControls() {
			const { signal } = this.listening;
			this.bar.addEventListener(
				"click",
				(e) => {
					const go =
						e.target instanceof Element ? e.target.closest<HTMLElement>("[data-go]") : null;
					if (go) {
						this.stop();
						this.show(this.step + Number(go.dataset.go), e.isTrusted);
					}
				},
				{ signal },
			);
			this.range.addEventListener(
				"input",
				(e) => {
					this.stop();
					this.show(Number(this.range.value), e.isTrusted);
				},
				{ signal },
			);
			this.play.addEventListener(
				"click",
				(e) => {
					if (this.timer) {
						return this.stop();
					}
					if (this.step === this.total) {
						this.show(1, e.isTrusted);
					}
					this.playLabel("pause");
					this.play.setAttribute("aria-pressed", "true");
					this.timer = setInterval(
						() => (this.step < this.total ? this.show(this.step + 1, e.isTrusted) : this.stop()),
						PLAY_MS,
					);
				},
				{ signal },
			);
		}

		/** Whether a key pressed in `el` is not this stepper's: a field's own, or for a stepper inside this one. */
		leavesKeys(el: Element) {
			return (
				el.matches("input, textarea, select") ||
				el.closest("[data-stepper]") !== this.root ||
				el.closest(".fig-scope") !== this.root.closest(".fig-scope")
			);
		}

		bindKeys() {
			this.root.addEventListener(
				"keydown",
				(e) => {
					if (
						!this.wired ||
						(e.target instanceof Element && this.leavesKeys(e.target)) ||
						e.altKey ||
						e.ctrlKey ||
						e.metaKey
					) {
						return;
					}
					const { step, total } = this;
					const forward = getComputedStyle(this.bar).direction === "rtl" ? -1 : 1;
					const keys: Record<string, number> = {
						ArrowLeft: step - forward,
						ArrowRight: step + forward,
						Home: 1,
						End: total,
					};
					const target = keys[e.key];
					if (target === undefined) {
						return;
					}
					e.preventDefault();
					this.stop();
					this.show(target, e.isTrusted);
				},
				{ signal: this.listening.signal },
			);
		}

		/**
		 * Goes to the step `el` is in, unless the current one shows it as its own: the one whose caption holds it, else the first by
		 * which every part and ref around it has appeared. One outside the stepper that shows already changes nothing.
		 */
		reveal(el: Element) {
			const parts = this.parts.filter((part) => part.el.contains(el)).map(({ steps }) => steps);
			const refs = [...this.refSteps]
				.filter(([ref]) => el.closest(`[data-ref~="${CSS.escape(ref)}"]`))
				.map(([, steps]) => steps);
			const around = [...parts, ...refs];
			const first = Math.max(0, ...around.map((steps) => Math.min(...steps)));
			const own = around.some((steps) => steps.includes(this.step)) || !this.root.contains(el);
			const caption = this.captions.findIndex((li) => li.contains(el)) + 1;
			const step = caption || (own && first <= this.step ? 0 : first);
			if (this.wired && step) {
				this.stop();
				this.show(step);
			}
		}

		/** Re-reads captions and parts; returns the captions list element, if any. */
		readContent() {
			const own = <T extends Element>(selector: string) =>
				[...this.root.querySelectorAll<T>(selector)].filter((el) => this.owns(el));
			this.parts = own<Part>("[data-step]").map((el) => ({
				el,
				steps: (el.dataset.step ?? "").trim().split(/\s+/).map(Number),
			}));
			const captionList = own("[data-captions]")[0] ?? null;
			this.captions = [...(captionList?.children ?? [])];
			this.refSteps = new Map();
			for (const [i, caption] of this.captions.entries()) {
				for (const ref of (caption.getAttribute("data-refs") ?? "").split(/\s+/).filter(Boolean)) {
					this.refSteps.set(ref, [...(this.refSteps.get(ref) ?? []), i + 1]);
				}
			}
			this.total = this.captions.length || Math.max(0, ...this.parts.flatMap((p) => p.steps));
			this.watcher.disconnect();
			if (captionList) {
				this.watcher.observe(captionList, { childList: true });
			}
			return captionList;
		}

		/**
		 * Puts the controls before the captions (else at the end of the stepper) and makes the stepper keyboard-reachable.
		 * Read the step count and overrides on refresh so the controls follow a changing scenario.
		 */
		mount(captionList: Element | null) {
			const { root, bar } = this;
			const asked = (root.dataset.controls ?? "").split(/\s+/);
			this.play.hidden = !asked.includes("play");
			const showScrubber = asked.includes("scrubber") || this.total >= 5;
			this.range.hidden = !showScrubber || asked.includes("no-scrubber");
			// One primary action: Play where it shows, else Next.
			this.next.classList.toggle("primary", this.play.hidden);
			if (this.play.hidden) {
				this.stop();
			}
			if (captionList) {
				if (bar.nextElementSibling !== captionList) {
					captionList.before(bar);
				}
			} else if (bar.parentElement !== root) {
				root.append(bar);
			}
			captionList?.setAttribute("aria-live", "polite");
			this.range.max = String(this.total);
			// The theme draws a tick under the scrubber per step.
			this.range.style.setProperty("--_steps", String(this.total));
			root.tabIndex = 0;
			root.setAttribute("role", "group");
			root.dataset.live = "";
		}

		/** No controls, and without data-live everything shows (the no-JS picture). */
		rest() {
			this.stop();
			this.bar.hidden = true;
			delete this.root.dataset.live;
			// Inside a live stepper the theme still ghosts a part that is not on, and only this one marks its own.
			for (const { el } of this.parts) {
				// toggle leaves a class that is right unwritten, so a live page watching classes settles.
				el.classList.toggle("is-on", true);
				el.classList.toggle("is-now", false);
			}
			this.stepMotion(0);
			this.step = this.total = 0; // so growing again reopens on the last step
			this.announced = "";
			this.declareStates();
		}

		/** Takes back what wiring added, so registering the stepper again starts over; a player the page wrote stays, hidden. */
		dispose() {
			this.listening.abort();
			this.watcher.disconnect();
			this.rest();
			if (!this.rendered) {
				this.bar.remove();
			}
			for (const [name, value] of this.savedAttrs) {
				if (value === null) {
					this.root.removeAttribute(name);
				} else {
					this.root.setAttribute(name, value);
				}
			}
		}

		/** Re-reads the content and re-applies the step: `wanted`, else the current one (or the new last step if it was on the last). */
		refresh(wanted?: number) {
			const wasLast = this.step === this.total;
			const opening = this.step === 0;
			const captionList = this.readContent();
			this.wired = this.total >= 2;
			this.bar.hidden = !this.wired;
			if (!this.wired) {
				this.rest(); // too short to step through
				return;
			}
			this.mount(captionList);
			this.writeTexts();
			// Opening (the first read, or growing back from too few steps) shows data-start, else the last step (the complete picture);
			// later reads keep the place, and a stepper on its last step stays on it.
			const stay = wasLast ? this.total : this.step;
			this.show(wanted ?? (opening ? Number(this.root.dataset.start) || this.total : stay));
		}
	}

	const all = new Set<Stepper>();
	/** Wires a stepper root; refresh() then reads its content and shows the opening step. */
	function register(root: HTMLElement) {
		const stepper = new Stepper(root);
		steppers.set(root, stepper);
		all.add(stepper);
		return stepper;
	}
	if (!(window as Window & { __figScopedSteps?: boolean }).__figScopedSteps) {
		for (const root of document.querySelectorAll<HTMLElement>("[data-stepper]")) {
			register(root).refresh();
		}
	}

	/** The first announcement waits for DOMContentLoaded handlers too (the timeout runs after them), so any listener added during load hears it. */
	function announceOpening() {
		setTimeout(() => {
			loaded = true;
			for (const stepper of all) {
				stepper.writeTexts();
				stepper.announce();
			}
		});
	}
	if (window.__figInline) {
		loaded = true;
	} else if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", announceOpening, { once: true });
	} else {
		announceOpening();
	}

	window.Steps = {
		refresh(el, step) {
			const stepper =
				steppers.get(el) ??
				(el instanceof HTMLElement && el.matches("[data-stepper]") ? register(el) : undefined);
			if (!stepper) {
				throw new Error("Steps.refresh needs an element with data-stepper");
			}
			stepper.refresh(step);
		},
		reveal(el) {
			for (const stepper of all) {
				stepper.reveal(el);
			}
		},
		dispose(el) {
			const stepper = steppers.get(el);
			if (stepper) {
				stepper.dispose();
				steppers.delete(el);
				all.delete(stepper);
			}
		},
	};
})();
