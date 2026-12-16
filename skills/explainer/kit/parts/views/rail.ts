/* views rail: one Contents button for the desktop rail and the narrow disclosure. */
window.ViewsRail = (nav, toggle) => {
	const bar = document.querySelector("body > .reader-bar");
	(bar ?? nav).prepend(toggle);
	const wide = matchMedia("(min-width: 64rem)");
	let pinned = true;
	function setOpen(open: boolean) {
		if (wide.matches && bar) {
			pinned = open;
			document.documentElement.classList.toggle("has-toc", open);
		}
		nav.hidden = Boolean(bar && wide.matches && !open);
		nav.classList.toggle("is-open", open);
		toggle.setAttribute("aria-expanded", String(open));
	}
	function reset() {
		setOpen(wide.matches && pinned);
		// The rail's width rules apply only on wide screens.
		if (!wide.matches) {
			document.documentElement.classList.add("has-toc");
		}
	}
	reset();
	wide.addEventListener("change", reset);
	toggle.addEventListener("click", () => setOpen(!nav.classList.contains("is-open")));
	document.addEventListener("click", (e) => {
		const el = e.target;
		if (wide.matches || !(el instanceof Element) || toggle.contains(el)) {
			return;
		}
		if (!nav.contains(el) || el.closest("a")) {
			setOpen(false);
		}
	});
	document.addEventListener("keydown", (e) => {
		if (e.key === "Escape" && !wide.matches && nav.classList.contains("is-open")) {
			setOpen(false);
			toggle.focus({ preventScroll: true });
		}
	});
};
