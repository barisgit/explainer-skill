/* tabs: navigation: tabs turns the overview's headed sections into parallel chapters. Views owns the hash,
   including links into a chapter, Back and reload. The same sections stay mounted for answers, plots and print. */
window.ViewsTabs = (chapters, label, anchorId) => {
	const first = chapters[0];
	if (!first || chapters.length < 2) {
		return null;
	}
	const list = document.createElement("div");
	list.className = "chapter-tabs";
	list.setAttribute("role", "tablist");
	list.setAttribute("aria-label", label);
	first.section.before(list);
	let requested: HTMLButtonElement | undefined;
	const pairs = chapters.map(({ section, text, route }, i) => {
		const button = document.createElement("button");
		button.type = "button";
		button.textContent = text;
		button.setAttribute("role", "tab");
		button.setAttribute("aria-controls", section.id);
		list.append(button);
		section.setAttribute("role", "tabpanel");
		section.setAttribute("aria-labelledby", anchorId(button, `tab-${section.id}`, "tab", i + 1));
		section.tabIndex = 0;
		const hash = encodeURIComponent(route ?? button.id);
		section.dataset.chapterRoute = hash;
		const heading = section.querySelector(":scope > h2");
		if (
			heading &&
			!heading.id &&
			!heading.children.length &&
			heading.textContent?.replace(/\s+/g, " ").trim() === text
		) {
			heading.setAttribute("data-tab-title", "");
		}
		button.onclick = () => {
			if (button.getAttribute("aria-selected") === "true") {
				return;
			}
			// At the top, keep the shared opening visible. Further down, land below the pinned strip.
			if (scrollY === 0) {
				section.style.setProperty("--chapter-start", `${document.body.offsetHeight}px`);
			}
			requested = button;
			location.hash = hash;
		};
		return { button, section };
	});
	list.addEventListener("keydown", (event) => {
		if (event.ctrlKey || event.metaKey || event.altKey) {
			return;
		}
		const i = pairs.findIndex(({ button }) => button === event.target);
		const n = pairs.length;
		const keys: Record<string, number> = {
			ArrowLeft: (i + n - 1) % n,
			ArrowRight: (i + 1) % n,
			Home: 0,
			End: n - 1,
		};
		const index = keys[event.key];
		if (i < 0 || index === undefined) {
			return;
		}
		event.preventDefault();
		const next = pairs[index]?.button;
		next?.focus({ preventScroll: true });
		next?.click();
	});
	function bringIntoSight(button: HTMLButtonElement, section: HTMLElement) {
		if (requested === button) {
			button.focus({ preventScroll: true });
			requestAnimationFrame(() => section.style.removeProperty("--chapter-start"));
		}
		const box = button.getBoundingClientRect(),
			tray = list.getBoundingClientRect();
		list.scrollLeft += Math.min(0, box.left - tray.left) + Math.max(0, box.right - tray.right);
	}
	return (anchor) => {
		const target = document.getElementById(anchor);
		const here = pairs.find((p) => p.section.contains(target) || p.button === target) ?? pairs[0];
		if (!here) {
			return;
		}
		for (const { button, section } of pairs) {
			const selected = section === here.section;
			section.toggleAttribute("data-chapter-away", !selected);
			button.setAttribute("aria-selected", String(selected));
			button.tabIndex = selected ? 0 : -1;
		}
		// Measured once the swap is whole: with both chapters shown, the browser would hold the reader's place in the one that goes.
		bringIntoSight(here.button, here.section);
		requested = undefined;
	};
};
