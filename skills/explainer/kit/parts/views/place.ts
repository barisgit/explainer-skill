/* views place: shows the reader a place in the part of the page that is open, for kit:views.js, not referenced from pages: pack
   joins it in front of views.js. A link followed to an element, a search result and a record drawn on opening all end here:
   reveal() opens what hides it, bring() also brings it, or the words asked for in it, into sight, and goTo() puts the focus there too. */
{
	/**
	 * Opens what hides `target`: every <details> that holds it, and itself when it is one, the reminder it is in, and the step it
	 * is in. Says whether a fold opened.
	 */
	function reveal(target: Element) {
		let opened = false;
		for (let d = target.closest("details"); d; d = d.parentElement?.closest("details") ?? null) {
			opened ||= !d.open;
			d.open = true;
		}
		target.closest(".recall")?.previousElementSibling?.setAttribute("aria-expanded", "true");
		window.Steps?.reveal(target);
		return opened;
	}

	/**
	 * Brings words into sight by their own box, since the paragraph or line they are in may be larger than the window: in every
	 * box that scrolls around them, then to the middle of the window.
	 */
	function centre(words: Range) {
		for (let box = words.startContainer.parentElement; box; box = box.parentElement) {
			const at = words.getBoundingClientRect();
			const room = box.getBoundingClientRect();
			box.scrollLeft += Math.min(0, at.left - room.left) || Math.max(0, at.right - room.right);
			box.scrollTop += Math.min(0, at.top - room.top) || Math.max(0, at.bottom - room.bottom);
		}
		const { top, bottom } = words.getBoundingClientRect();
		scrollBy(0, (top + bottom - innerHeight) / 2);
	}

	/**
	 * Shows the reader a place, whether a link or a search led there: opens what hides `el` and brings it into sight, at the top of
	 * the window. `find` gives the words in it that were asked for, once it is open: they stand with the text around them, unless
	 * they are a heading's, which starts what is read.
	 */
	function bring(el: Element, find?: () => Range | undefined) {
		reveal(el);
		const words = find?.();
		const head = el.closest(".masthead, .view-head");
		// While a scrolly's steps follow the scroll, its figure stands beside the caption of the step it is on.
		const row = el.closest("[data-scrolling]")?.querySelector("[data-captions] > .is-now");
		if (head) {
			head.scrollIntoView({ block: "nearest" });
		} else if (row) {
			row.scrollIntoView({ block: "center" });
		} else if (words && !el.matches("h1, h2, h3")) {
			centre(words);
		} else {
			// A chapter's own heading is out of sight where a tab names it.
			(el.closest("section > h2")?.parentElement ?? el).scrollIntoView();
		}
	}

	/** Puts the reading position at `el`, for the keyboard and screen readers: a drawing's part at the drawing. */
	function focusOn(el: Element) {
		const at = el instanceof HTMLElement ? el : el.closest("svg")?.parentElement;
		if (at && at.tabIndex < 0 && !at.hasAttribute("tabindex")) {
			at.tabIndex = -1;
			at.addEventListener("blur", () => at.removeAttribute("tabindex"), { once: true });
		}
		at?.focus({ preventScroll: true });
	}

	function goTo(el: Element, find?: () => Range | undefined) {
		bring(el, find);
		focusOn(el);
	}

	window.ViewsPlace = { reveal, bring, focusOn, goTo };
}
