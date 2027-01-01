/* viewer: Expand a drawing or image in a dialog. The viewer takes a still of the visible figure, not another
   live chart or set of linked parts. Put data-zoom="off" on a figure or its container to leave it out. */
{
	const inline = window.__figInline;
	const host = inline?.root ?? document.body;
	const signal = inline?.signal;
	const LABELS = {
		expandFigure: "Expand figure",
		viewerFigure: "Figure",
		zoomOut: "Zoom out",
		zoomIn: "Zoom in",
		fitFigure: "Fit",
		close: "Close",
	};
	const text = (key: keyof typeof LABELS) => window.kitLabels?.[key] || LABELS[key];
	const button = (label: string, face = label) => {
		const b = document.createElement("button");
		b.type = "button";
		b.setAttribute("aria-label", label);
		b.textContent = face;
		return b;
	};

	const viewer = document.createElement("dialog");
	viewer.className = "figure-viewer";
	const bar = document.createElement("div");
	bar.className = "viewer-bar";
	const name = document.createElement("strong");
	const less = button(text("zoomOut"), "−");
	const fit = button(text("fitFigure"));
	const more = button(text("zoomIn"), "+");
	const close = button(text("close"));
	bar.append(name, less, fit, more, close);
	const area = document.createElement("div");
	area.className = "viewer-area";
	area.tabIndex = 0;
	const art = document.createElement("div");
	art.className = "viewer-art";
	// SVG paint servers can keep their local ids without becoming page anchors, refs or live kit elements.
	const picture = art.attachShadow({ mode: "open" });
	area.append(art);
	viewer.append(bar, area);
	host.append(viewer);

	// A content-height frame has no useful viewport. For a same-origin embed, put just the still and its
	// controls in a shadow tree in the host. A sandboxed or cross-origin frame cannot leave its document.
	let portal: HTMLElement | undefined;
	function putBack() {
		if (portal) {
			host.append(viewer);
			portal.remove();
			portal = undefined;
		}
	}
	function inHost() {
		const parentDoc =
			!inline && document.documentElement.hasAttribute("data-embed") && frameElement?.ownerDocument;
		if (!parentDoc || portal) {
			return;
		}
		const css = [...document.querySelectorAll("style")].find((s) =>
			s.textContent?.includes("/* viewer.css:"),
		);
		if (!css) {
			return;
		}
		portal = parentDoc.createElement("div");
		portal.dataset.figViewer = "";
		const shadow = portal.attachShadow({ mode: "open" });
		const style = parentDoc.createElement("style");
		// Embed packing rewrites vh for the frame. Here the viewport really is the reader's.
		style.textContent = `${css.textContent} .figure-viewer { box-sizing:border-box; height:90vh; height:90dvh; max-height:none; }`;
		const theme = getComputedStyle(document.documentElement);
		portal.style.colorScheme = theme.colorScheme;
		for (const [token] of style.textContent.matchAll(/--[\w-]+/g)) {
			portal.style.setProperty(token, theme.getPropertyValue(token));
		}
		shadow.append(style, viewer);
		parentDoc.body.append(portal);
	}
	if (!inline && document.documentElement.hasAttribute("data-embed")) {
		addEventListener("pagehide", putBack);
	}

	let zoom = 1;
	const size = (value: number) => {
		const x = (area.scrollLeft + area.clientWidth / 2) / area.scrollWidth;
		const y = (area.scrollTop + area.clientHeight / 2) / area.scrollHeight;
		zoom = Math.min(4, Math.max(1, value));
		less.disabled = zoom === 1;
		more.disabled = zoom === 4;
		fit.textContent = zoom === 1 ? text("fitFigure") : `${zoom * 100}%`;
		art.style.width = art.style.height = `${zoom * 100}%`;
		area.scrollLeft = x * area.scrollWidth - area.clientWidth / 2;
		area.scrollTop = y * area.scrollHeight - area.clientHeight / 2;
	};
	less.onclick = () => size(zoom - 0.5);
	more.onclick = () => size(zoom + 0.5);
	fit.onclick = () => size(1);
	close.onclick = () => viewer.close();
	// Click and Escape here operate the dialog, not the page's pinned link or note beneath it.
	viewer.addEventListener("click", (event) => event.stopPropagation());
	viewer.addEventListener("keydown", (event) => event.stopPropagation());
	let opener: HTMLButtonElement | undefined;
	viewer.onclose = () => {
		if (!viewer.open) {
			picture.replaceChildren();
			putBack();
			opener?.focus({ preventScroll: true });
			opener = undefined;
		}
	};
	viewer.setAttribute("closedby", "any");
	// Older dialogs retarget backdrop clicks to themselves. A drag out of the picture is not a dismissal.
	if (!("closedBy" in HTMLDialogElement.prototype)) {
		const outside = (e: MouseEvent) => {
			const r = viewer.getBoundingClientRect();
			return (
				e.target === viewer &&
				(e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
			);
		};
		let startedOutside = false;
		viewer.onpointerdown = (e) => {
			startedOutside = outside(e);
		};
		viewer.onclick = (e) => {
			if (startedOutside && outside(e)) {
				viewer.close();
			}
		};
	}

	// Freeze paint, type and the current step in the copy. Source selectors depend on the surrounding page,
	// which cannot follow into the shadow tree. Geometry stays vector, including when a Plot has no viewBox.
	const paint =
		"color fill fill-opacity stroke stroke-width stroke-opacity stroke-dasharray stroke-linejoin stroke-linecap opacity font-family font-weight font-style font-size text-anchor paint-order visibility".split(
			" ",
		);
	const drawing = (svg: SVGSVGElement) => {
		const copy = svg.cloneNode(true) as SVGSVGElement;
		const originals = [svg, ...svg.querySelectorAll("*")];
		for (const [i, node] of [copy, ...copy.querySelectorAll<SVGElement>("*")].entries()) {
			const source = originals[i];
			if (!source || !node.style) {
				continue;
			}
			const style = getComputedStyle(source);
			for (const prop of paint) {
				node.style.setProperty(prop, style.getPropertyValue(prop));
			}
			node.removeAttribute("data-ref");
			node.removeAttribute("tabindex");
		}
		copy.removeAttribute("id");
		if (!copy.hasAttribute("viewBox")) {
			copy.setAttribute("viewBox", `0 0 ${svg.clientWidth} ${svg.clientHeight}`);
		}
		copy.setAttribute("preserveAspectRatio", "xMidYMid meet");
		return copy;
	};
	const shown = (el: Element) => el.clientWidth > 0 && el.clientHeight > 0;
	const sourceOf = (item: HTMLElement) => {
		if (item instanceof HTMLImageElement) {
			return item;
		}
		return (
			Array.from(
				item.querySelectorAll<SVGSVGElement>(
					":scope > svg, .plot-area > svg:first-child, .chart-drawn > svg",
				),
			).find(shown) ?? item.querySelector("canvas")
		);
	};
	type Source = SVGSVGElement | HTMLCanvasElement | HTMLImageElement;
	const snapshot = (item: HTMLElement, src: Source) => {
		if (src instanceof SVGSVGElement) {
			return drawing(src);
		}
		if (src instanceof HTMLImageElement) {
			const image = new Image();
			image.alt = src.alt;
			image.src = src.currentSrc || src.src;
			image.style.filter = getComputedStyle(src).filter;
			return image;
		}
		// renderToCanvas composites ECharts' layers and can return its own live canvas. Never move it.
		const chart = window.echarts?.getInstanceByDom(item);
		const frame = chart?.renderToCanvas({ pixelRatio: 2 }) ?? src;
		const copy = document.createElement("canvas");
		copy.width = frame.width;
		copy.height = frame.height;
		copy.getContext("2d")?.drawImage(frame, 0, 0);
		return copy;
	};
	const caption = (item: HTMLElement, src: Source) =>
		item.getAttribute("aria-label") ||
		item.getAttribute("alt") ||
		src.getAttribute("aria-label") ||
		src.parentElement?.getAttribute("aria-label") ||
		item.closest("figure")?.querySelector("figcaption")?.textContent?.trim() ||
		item.closest("section")?.querySelector("h2")?.textContent ||
		text("viewerFigure");
	const expand = (item: HTMLElement, trigger: HTMLButtonElement) => {
		const src = sourceOf(item);
		if (!src || viewer.open) {
			return;
		}
		const copy = snapshot(item, src);
		Object.assign(copy.style, {
			display: "block",
			width: "100%",
			height: "100%",
			maxWidth: "none",
			objectFit: "contain",
		});
		name.textContent = caption(item, src);
		viewer.setAttribute("aria-label", name.textContent);
		picture.replaceChildren(copy);
		opener = trigger;
		inHost();
		viewer.showModal();
		size(1);
		close.focus();
	};

	// Portals keep buttons out of Preact, ECharts and reply's content paths. No new wrapper, grid item or
	// positioned ancestor changes the page's direct-child layout, pinned figures or horizontal scrollers.
	const selector = ".mermaid, .schematic, .tree-diagram, .chart, .plot, img";
	const buttons = new Map<HTMLElement, HTMLButtonElement>();
	const make = (item: HTMLElement) => {
		const trigger = button(text("expandFigure"));
		trigger.className = "figure-zoom";
		trigger.setAttribute("aria-haspopup", "dialog");
		trigger.title = text("expandFigure");
		trigger.innerHTML =
			'<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2H14v4.5M14 2 9 7M6.5 14H2V9.5M2 14l5-5"/></svg>';
		trigger.onclick = (event) => {
			event.stopPropagation();
			expand(item, trigger);
		};
		host.append(trigger);
		buttons.set(item, trigger);
		return trigger;
	};
	const eligible = (item: HTMLElement) => {
		if (
			item.closest(
				'[data-zoom="off"], [data-chapter-away], details:not([open]), [hidden], [inert], [aria-hidden="true"], button, a, summary',
			)
		) {
			return false;
		}
		if (!shown(item) || getComputedStyle(item).visibility !== "visible") {
			return false;
		}
		if (item instanceof HTMLImageElement) {
			return (
				!!item.alt.trim() &&
				item.naturalWidth > 0 &&
				item.clientWidth >= 80 &&
				item.clientHeight >= 48 &&
				!item.closest(".chart, .plot")
			);
		}
		return true;
	};
	const place = (item: HTMLElement, trigger: HTMLButtonElement) => {
		const rect = item.getBoundingClientRect();
		const box = inline?.root.getBoundingClientRect();
		const left = box ? box.left + host.clientLeft - host.scrollLeft : -scrollX;
		const top = box ? box.top + host.clientTop - host.scrollTop : -scrollY;
		trigger.style.left = `${Math.min(rect.right, document.documentElement.clientWidth) - left}px`;
		trigger.style.top = `${rect.top - top}px`;
		trigger.toggleAttribute("data-pointed", item.matches(":hover, :focus-within"));
	};
	const page = host.querySelector("main") ?? host;
	const refresh = () => {
		const found = new Set<HTMLElement>();
		for (const item of page.querySelectorAll<HTMLElement>(selector)) {
			if (!eligible(item)) {
				continue;
			}
			const src = sourceOf(item);
			if (src) {
				found.add(item);
				const trigger = buttons.get(item) ?? make(item);
				trigger.setAttribute("aria-label", `${text("expandFigure")}: ${caption(item, src)}`);
				place(item, trigger);
			}
		}
		for (const [item, trigger] of buttons) {
			if (!found.has(item)) {
				trigger.remove();
				buttons.delete(item);
			}
		}
	};
	let pending: number | undefined;
	const schedule = () => {
		if (pending === undefined && !signal?.aborted) {
			pending = requestAnimationFrame(() => {
				pending = undefined;
				refresh();
			});
		}
	};
	const sizing = new ResizeObserver(schedule);
	sizing.observe(page);
	const watch = new MutationObserver((changes) => {
		if (changes.some(({ target }) => !(target instanceof SVGElement))) {
			schedule();
		}
	});
	watch.observe(page, {
		subtree: true,
		childList: true,
		attributes: true,
		attributeFilter: [
			"hidden",
			"class",
			"data-zoom",
			"open",
			"inert",
			"data-chapter-away",
			"aria-hidden",
		],
	});
	watch.observe(inline?.root ?? document.documentElement, {
		attributeFilter: ["data-scheme"],
	});
	const options = signal ? { signal } : {};
	signal?.addEventListener("abort", () => {
		sizing.disconnect();
		watch.disconnect();
		if (pending !== undefined) {
			cancelAnimationFrame(pending);
		}
		opener = undefined;
		viewer.close();
		buttons.clear();
	});
	matchMedia("(prefers-color-scheme: dark)").addEventListener("change", schedule, options);
	for (const event of ["load", "resize", "animationend", "hashchange"]) {
		addEventListener(event, schedule, { capture: true, ...options });
	}
	// Crossing a plot's many SVG parts must not rescan the document. Scrolling only moves existing buttons.
	for (const event of ["pointerover", "pointerout", "focusin", "focusout"]) {
		page.addEventListener(
			event,
			(e) => {
				const item = e.target instanceof Element && e.target.closest<HTMLElement>(selector);
				if (item) {
					buttons.get(item)?.toggleAttribute("data-pointed", item.matches(":hover, :focus-within"));
				}
			},
			options,
		);
	}
	addEventListener(
		"scroll",
		() => {
			for (const [item, trigger] of buttons) {
				place(item, trigger);
			}
		},
		{ capture: true, ...options },
	);
	refresh();
}
