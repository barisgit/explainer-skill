/* scrolly: a Stepper in <div class="scrolly"> steps as its captions scroll past (kit layouts). pack includes it, with kit:layouts.css,
   for that markup. From 56rem the captions stand as text beside the pinned figure and the caption crossing the middle of the window
   is the step; the player hides there, and the arrow keys (stepper focused) scroll to their caption, so scroll and step never
   disagree. Narrower, and in print, it is the plain Stepper with its controls. It sets steps through Steps.refresh, the stepper's own contract, and eases them as a reader's step does. */
(() => {
	const WIDE = matchMedia("screen and (min-width: 56rem)");
	const STILL = matchMedia("(prefers-reduced-motion: reduce)");
	/** steps.js's motion window: the 220 ms transition and a frame to start it. */
	const MOTION_MS = 280;
	/** How long a scroll the script started may take before scroll positions count again. */
	const HOLD_MS = 1200;

	interface Scrolly {
		root: HTMLElement;
		/** The step the script set last, so a stepchange it caused is told from the reader's. */
		step: number;
		/** While the script scrolls to a step: that step, and until when scroll positions are ignored. */
		hold: { step: number; until: number } | null;
		motion: number | undefined;
	}

	const captionsOf = (root: HTMLElement) => [
		...root.querySelectorAll<HTMLElement>(":scope > [data-captions] > li"),
	];
	/** The reading line: a caption is current once its top passes 60% of the window's height, so it reads near the middle. */
	const line = () => window.innerHeight * 0.6;

	/** The step scrolling puts the reader on: the last caption whose top has passed the reading line, else the first. */
	function scrolledStep(root: HTMLElement): number {
		const at = line();
		const passed = captionsOf(root).filter((li) => li.getBoundingClientRect().top <= at).length;
		return Math.max(1, passed);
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
		if (!WIDE.matches || !s.root.hasAttribute("data-live")) {
			return;
		}
		const step = scrolledStep(s.root);
		if (s.hold && (step === s.hold.step || performance.now() > s.hold.until)) {
			s.hold = null;
		}
		if (!s.hold && step !== s.step) {
			show(s, step, ease);
		}
	}

	/** A step the reader took with the stepper's keys (its player is hidden here): scroll its caption to the reading line. */
	function follow(s: Scrolly, step: number) {
		if (!WIDE.matches || step === s.step) {
			return;
		}
		s.step = step;
		const caption = captionsOf(s.root)[step - 1];
		if (!caption) {
			return;
		}
		s.hold = { step, until: performance.now() + HOLD_MS };
		window.scrollBy({
			top: caption.getBoundingClientRect().top - line() + 1,
			behavior: STILL.matches ? "auto" : "smooth",
		});
	}

	/** Centres the pinned figure on the reading line where it is shorter than the window (layouts.css reads --scrolly-top). */
	function centre(root: HTMLElement) {
		for (const el of root.children) {
			if (el instanceof HTMLElement && getComputedStyle(el).position === "sticky") {
				const top = Math.max(24, (window.innerHeight - el.offsetHeight) / 2);
				el.style.setProperty("--scrolly-top", `${Math.round(top)}px`);
			}
		}
	}
	const sized = new ResizeObserver((entries) => {
		for (const entry of entries) {
			if (entry.target.parentElement) {
				centre(entry.target.parentElement);
			}
		}
	});

	const all: Scrolly[] = [];
	for (const root of document.querySelectorAll<HTMLElement>(".scrolly > [data-stepper]")) {
		const s: Scrolly = { root, step: 0, hold: null, motion: undefined };
		all.push(s);
		for (const el of root.children) {
			sized.observe(el);
		}
		root.addEventListener("stepchange", (event) => {
			const step = event instanceof CustomEvent ? Number(event.detail?.step) : 0;
			if (step) {
				follow(s, step);
			}
		});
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
			centre(s.root);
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
