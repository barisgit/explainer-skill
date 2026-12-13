/* recall: a Term opens and closes its reminder (kit Recall). pack includes it for a Term.
   The state is the Term's aria-expanded, which the theme shows the box after it by; nothing else is kept. The box grows and
   shrinks to its height over the theme's --dur, so the text after it moves rather than jumps; still under reduced motion. */
(() => {
	const still = matchMedia("(prefers-reduced-motion: reduce)");
	const SIDES = ["height", "paddingTop", "paddingBottom", "marginTop", "marginBottom"] as const;
	const SHUT: Keyframe = { opacity: 0, ...Object.fromEntries(SIDES.map((side) => [side, "0px"])) };

	/** The move each box is making, until it ends. */
	const moving = new WeakMap<HTMLElement, Animation>();

	/** Where `box` is: its sides and opacity as drawn now, mid-move or at rest. */
	function frame(style: CSSStyleDeclaration): Keyframe {
		const at: Keyframe = { opacity: style.opacity };
		for (const side of SIDES) {
			at[side] = style[side];
		}
		return at;
	}

	/** The theme's --dur in ms, 220 without one. */
	function duration(style: CSSStyleDeclaration) {
		const dur = style.getPropertyValue("--dur");
		return Number.parseFloat(dur) * (dur.endsWith("ms") ? 1 : 1000) || 220;
	}

	/**
	 * Eases `box` from shut to open or back; inline styles keep it shown and clipped until the move ends. A toggle during a move
	 * cancels it and moves on from where the box is, over the share of the way left, so one move and its cleanup own the box at a
	 * time. Not `reverse()`: Chrome could miss the end of a reversed move, leaving a shut box shown.
	 */
	function move(box: HTMLElement, open: boolean) {
		const running = moving.get(box);
		const from = running ? frame(getComputedStyle(box)) : undefined;
		if (running) {
			running.onfinish = running.oncancel = null;
			running.cancel();
		}
		box.style.display = "block";
		box.style.overflow = "hidden";
		const style = getComputedStyle(box);
		const full = { ...frame(style), opacity: 1 };
		const start = from ?? (open ? SHUT : full);
		const left = open ? 1 - Number(start.opacity) : Number(start.opacity);
		const run = box.animate([start, open ? full : SHUT], {
			duration: duration(style) * Math.max(left, 0.2),
			easing: style.getPropertyValue("--ease") || "ease-out",
		});
		moving.set(box, run);
		run.onfinish = run.oncancel = () => {
			moving.delete(box);
			box.style.removeProperty("display");
			box.style.removeProperty("overflow");
		};
	}

	document.addEventListener("click", (event) => {
		const term =
			event.target instanceof Element ? event.target.closest("button[data-recall]") : null;
		if (!term) {
			return;
		}
		const open = term.getAttribute("aria-expanded") !== "true";
		term.setAttribute("aria-expanded", String(open));
		const box = term.nextElementSibling;
		if (!(box instanceof HTMLElement)) {
			return;
		}
		if (still.matches) {
			moving.get(box)?.finish();
		} else {
			move(box, open);
		}
	});
})();
