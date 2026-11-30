/* recall: a Term opens and closes its reminder (kit Recall). pack includes it for a Term.
   The state is the Term's aria-expanded, which the theme shows the box after it by; nothing else is kept. The box grows and
   shrinks to its height over the theme's --dur, so the text after it moves rather than jumps; still under reduced motion. */
(() => {
	const still = matchMedia("(prefers-reduced-motion: reduce)");
	const SIDES = ["height", "paddingTop", "paddingBottom", "marginTop", "marginBottom"] as const;

	/** Eases `box` from shut to open or back; inline styles keep it shown and clipped until the move ends. */
	function move(box: HTMLElement, open: boolean) {
		for (const run of box.getAnimations()) {
			run.cancel();
		}
		box.style.display = "block";
		box.style.overflow = "hidden";
		const style = getComputedStyle(box);
		const full: Keyframe = { opacity: 1 };
		const shut: Keyframe = { opacity: 0 };
		for (const side of SIDES) {
			full[side] = style[side];
			shut[side] = "0px";
		}
		const dur = style.getPropertyValue("--dur");
		const run = box.animate(open ? [shut, full] : [full, shut], {
			duration: Number.parseFloat(dur) * (dur.endsWith("ms") ? 1 : 1000) || 220,
			easing: style.getPropertyValue("--ease") || "ease-out",
		});
		run.onfinish = run.oncancel = () => {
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
		if (box instanceof HTMLElement && !still.matches) {
			move(box, open);
		}
	});
})();
