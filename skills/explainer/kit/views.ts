/* views: hash router for drill-down views inside one file (#name/param, Back works, returning to the link the reader left from), with breadcrumbs, previous/next, a contents rail, Expand all, and .tree lists of hierarchical records.
   `#name/param` shows <section class="view" data-view="name"> and hides [data-overview];
   no hash shows the overview. A plain #anchor (a hash no view claims) shows its element where it is: in the open view, also on
   Back and reload, in another static view, which opens, or on the overview. The folds around the element open, a stepper goes to
   the step that shows it, and it is scrolled to; the same for a block's state (#plan?f.owner=Ana, #team?crew?view=table) when the block is in a closed fold.
   A static view may claim one param exactly: data-view="option/block-sort". Views.on(name, (el, param) => ...) fills a view for
   its param; it also runs on hashchange and on Back, so a view is a pure function of the URL.
   What follows a route's first ? is the state of something inside the view, and changing it leaves the view drawn as it is:
   #team?crew?view=table is the view #team with "crew?view=table" for what it holds. Routes compare decoded, so a link escapes a ?
   in a param as %3F (#s/a%3Fb opens data-view="s/a?b", which the View component writes as "s/a%3Fb"), and previous, next
   and the crumbs treat #v/a?panel?x=1 as #v/a while following each link with its state.
   Views.local(el) reads that part for an element (the whole hash on the overview; null while the element's view is hidden),
   and Views.setLocal(el, text) writes it in place with history.replaceState, keeping the view's trail.
   Load order: a page opened on a hash shows its view at once, but handlers run only after the page's scripts have all run
   (DOMContentLoaded), so state declared anywhere in them is ready, whatever order Views.on is called in. Views.on called after that
   (an async callback) runs its handler at once if the current hash is its view.
   Navigation needs no markup of its own. Link every view from the overview with a table or list whose link text names it briefly
   ("Nivž", "1.6.3 Login form"): an aria-label names a link explicitly; otherwise tree links use their first cell, other links their
   text, and a shared generic text ("Open") gives way to the view's heading. Start each view with <a class="back" href="#">Overview</a>, its text naming the overview. Then a view shows
   breadcrumbs of the views the reader came through, with previous and next among the views of its kind (the ones the view it
   was opened from links to, else all of them); a page with views inside views (two or more view names) gets a contents rail of
   its sections, beside the column on wide screens and a Contents disclosure on phones. A section is listed by its heading, or by
   data-nav="Price" on the section or its h2 (the section wins) when a short name finds it faster; the crumbs and previous/next keep the
   link texts. Frontmatter navigation overrides that default: sidebar asks for the rail, plain omits it and tabs gives the
   overview one tab per headed section instead. Names in the navigation wrap and are never cut off. A section with two or more <details>
   gets Expand all, which opens them at every level, at the end of the section's .toolbar when one comes before them. A
   <details class="answer"> (a question's model answer) is not counted or opened: the reader opens each answer after writing
   their own.
   Trees: one complete list of hierarchical records (phases > groups > items) on the page, opened level by level. Nest <details>
   in a .tree; a row is a <summary>, or a link to the item's view in place of a fold, and its children are cells: the label, then
   its numbers, which line up in columns across rows and levels. --tree-cols on the .tree gives one width per number column
   (unset, each is 5rem, narrower where a deep row on a phone has no room); a .tree-head first in the tree names the label and
   each column over the rows. On phones a row with two or more numbers puts them on a line under its label, in the same columns:
   at the third level a 360-pixel phone leaves about 16rem for them and their 0.5rem gaps, and a width written as minmax(0, 4rem)
   gives way where they do not fit. A leaf opens to its full text. Give every row the same cells in the same order, units
   included; an empty <span></span> keeps a column:
     <div class="tree" style="--tree-cols: 4rem 4rem">
       <div class="tree-head"><span>Task</span><span>Hours</span><span>Owner</span></div>
       <details id="spike"><summary><span>1.1 Spike boards</span><span>70 h</span><span></span></summary>
         <details><summary><span>1.1.1 Schematic review</span><span>12 h</span><span>Ana</span></summary><p>Full text.</p></details>
         <a href="#task/1.1.2"><span>1.1.2 Power stage</span><span>24 h</span><span>Ana</span></a>
       </details>
     </div>
   A link to an id inside it (<a href="#spike">Spike boards: 4 tasks, 70 h</a>) opens that branch. A row link's label names its view
   in the navigation. With kit:link.js, data-ref on a row lights it, and a closed fold that holds a lit row is tinted too. Trees
   print fully open.
   Labels: the texts the navigation adds are English. A page in another language sets them, with those of the other kit scripts, in
   the page's frontmatter labels, one key: text per line (contents: Vsebina). Keys here: contents "Contents" (the rail's name and
   its phone disclosure), breadcrumb "Breadcrumb" (the trail's accessible name), expandAll "Expand all", collapseAll "Collapse
   all", overview "Overview" (the overview's name in crumbs and rail, used only when no .back link names it). A key left out stays
   English. */
// biome-ignore lint/complexity/noExcessiveLinesPerFunction: the IIFE only scopes the kit file's names away from the page; the code in it is split into small functions
(() => {
	const root = document.documentElement;
	const views = [...document.querySelectorAll<HTMLElement>("[data-view]")];
	const handlers: Record<string, ViewHandler> = {};
	let started = false;
	/** The English texts of the navigation parts, by kitLabels key. */
	const LABELS = {
		contents: "Contents",
		breadcrumb: "Breadcrumb",
		expandAll: "Expand all",
		collapseAll: "Collapse all",
		overview: "Overview",
	};
	/** The page's text for `key`, else the English one. Read when the parts draw, which starts once the page's scripts have run. */
	const kitText = (key: keyof typeof LABELS) => window.kitLabels?.[key] || LABELS[key];
	const nav = window.ViewsNav({ views, canonical, key, decode, kitText });
	const refreshFolds = window.ViewsFolds(kitText);
	const { reveal, bring, focusOn, goTo } = window.ViewsPlace;

	/** A hash is typed by hand or copied from prose, so a malformed escape such as "100%" stays as written. */
	function decode(text: string) {
		try {
			return decodeURIComponent(text);
		} catch {
			return text;
		}
	}

	/**
	 * A hash in the form location.hash reports it: spaces and non-ASCII percent-encoded, escapes already written (%2F among them)
	 * kept. A page writes href="#kdo/nivž" and data-view="kdo/nivž" where location.hash reads "#kdo/niv%C5%BE"; hashes are
	 * compared in this form.
	 */
	function canonical(hash: string) {
		return new URL(`#${hash}`, "file:///").hash.slice(1);
	}

	/** Where the page is: the view shown (none on the overview), its name, decoded param and canonical hash ("" on the overview). */
	interface Route {
		name: string;
		view: HTMLElement | undefined;
		param: string;
		hash: string;
	}
	const OVERVIEW: Route = { name: "", view: undefined, param: "", hash: "" };
	/** The route last drawn, once routing has started. */
	let shown = OVERVIEW;

	/** Where the reader was in a route when they left it: the scroll, and the element they left from with its top in the window. */
	interface Place {
		y: number;
		from: HTMLElement | null;
		top: number;
	}
	/** The place each route was last left at, by its canonical hash ("" for the overview), and each history entry, by its key. */
	const places = new Map<string, Place>();
	/** This history entry's key; "" without the Navigation API, where Back returns to the place the route was last left at. */
	const entryKey = () => ("navigation" in window && navigation.currentEntry?.key) || "";
	/** The link the reader last followed, which the route they leave is left from. */
	let followed: Element | null = null;
	/**
	 * The place taken as the next navigation starts (the Navigation API's navigate event), before Back or Forward restores the
	 * scroll of the entry they go to, with the key of the entry left; without the API, the place is taken at hashchange.
	 */
	let leaving: { place: Place; entry: string } | null = null;
	/** Whether the navigation under way goes back through history (Navigation API), null when it is not a traversal. */
	let traversedBack: boolean | null = null;
	let motionTimer = 0;
	/** Whether a route was drawn yet: the first draw, on load, stays still. */
	let drawnOnce = false;

	/** A canonical hash split at its first ?: the route, and the local state after it ("" when there is no ?). */
	function split(hash: string) {
		const query = hash.indexOf("?");
		return query < 0
			? { path: hash, local: "" }
			: { path: hash.slice(0, query), local: hash.slice(query + 1) };
	}

	/**
	 * A hash's route as one string to compare: the part before its first ?, decoded, so #s/a%3Fb, #s/100%25 and #kdo/nivž name
	 * the views data-view="s/a%3Fb" (or "s/a?b"), "s/100%" and "kdo/nivž". Routing, sibling lists and labels all compare these.
	 */
	function key(hash: string) {
		return decode(split(canonical(hash)).path);
	}

	/** A static view's route as key() gives it: its data-view is a route, never followed by local state, so a ? in it is its own. */
	const viewKey = (view: HTMLElement) => key((view.dataset.view ?? "").replace(/\?/g, "%3F"));

	/** The view a canonical hash claims by its route: `name/param` wins over `name`; param is decoded. */
	function claim(hash: string): Route {
		const { path } = split(hash);
		const [name = "", ...rest] = path.split("/");
		const wanted = key(path);
		const view =
			(rest.length ? views.find((v) => viewKey(v) === wanted) : undefined) ??
			views.find((v) => v.dataset.view === name);
		return view ? { name, view, param: decode(rest.join("/")), hash: path } : OVERVIEW;
	}

	/** Whether two routes show one view for one route, whatever local state follows it and however it is escaped. */
	const sameRoute = (a: Route, b: Route) => a.view === b.view && key(a.hash) === key(b.hash);

	/** The element a hash names by id, if any. */
	const targetOf = (hash: string) => (hash ? document.getElementById(decode(hash)) : null);

	/** The element a hash names, or whose state it holds (#plan?view=table is #plan's). */
	const holderOf = (hash: string) => targetOf(hash) ?? targetOf(split(hash).path);

	const CHAPTERS = "[data-overview] > [data-chapter-route]";

	/** Shared controls use #chapter?local; plain anchors and chapter-local links keep their original hashes. */
	function overviewLocal(hash: string) {
		const { path, local } = split(hash);
		if (!local || targetOf(hash)) {
			return hash;
		}
		const chapter = [...document.querySelectorAll<HTMLElement>(CHAPTERS)].some(
			(section) => decode(section.dataset.chapterRoute ?? "") === decode(path),
		);
		return chapter ? local : hash;
	}

	function overviewHash(el: Element, text: string) {
		const own = el.closest<HTMLElement>(CHAPTERS)?.dataset.chapterRoute;
		if (own) {
			return text || own;
		}
		const active = document.querySelector<HTMLElement>(`${CHAPTERS}:not([data-chapter-away])`)
			?.dataset.chapterRoute;
		return active ? (text ? `${active}?${text}` : active) : text;
	}

	/**
	 * The route for the current hash: the view it claims; else, for a plain #anchor, on Back, Forward and reload the route this
	 * history entry showed when the reader left it (the navigation keeps it in the entry's Navigation API state), and on a link
	 * just followed the open view when the anchor's element is in it, else the static view it is in; else the overview. The open
	 * view is handed back as `shown` itself, so show() knows it is already drawn: also when only the local state after the route
	 * changed.
	 */
	function route(): Route {
		const hash = canonical(location.hash.slice(1));
		const claimed = claim(hash);
		if (claimed.view) {
			return sameRoute(claimed, shown) ? shown : claimed;
		}
		// The saved route first: every param of a view may draw the same anchor, so the open view is no evidence on Back.
		if (nav.revisited()) {
			const saved = claim(nav.savedHash() ?? "");
			return sameRoute(saved, shown) ? shown : saved;
		}
		const target = holderOf(hash);
		return shown.view?.contains(target) ? shown : viewHolding(target);
	}

	/** A static view's route as a link writes it. */
	const viewHash = (view: HTMLElement) =>
		canonical((view.dataset.view ?? "").replace(/\?/g, "%3F"));

	/** The static view `target` is in. A view filled for its param holds the record drawn last, which an anchor does not name. */
	function viewHolding(target: Element | null): Route {
		const view = target?.closest<HTMLElement>("[data-view]");
		const at = view && !view.hasAttribute("data-fill") ? claim(viewHash(view)) : OVERVIEW;
		return handlers[at.name] ? OVERVIEW : at;
	}

	/**
	 * The element a plain #anchor names, when it is in the part of the page `at` shows: its view, or outside every view. None for
	 * a hash that is the route itself, though a view's section may carry it as its id.
	 */
	function shownTarget(at: Route) {
		const hash = canonical(location.hash.slice(1));
		const target = hash === at.hash ? null : targetOf(hash);
		const inView = target?.closest("[data-view]");
		return target && (at.view ? at.view.contains(target) : !inView) ? target : null;
	}

	/** The element in the part `at` shows whose state the hash holds (a Records block's), which scrolls to itself when in sight. */
	function stateHolder(at: Route) {
		const hash = canonical(location.hash.slice(1));
		const local = at.view && claim(hash).view ? split(hash).local : overviewLocal(hash);
		const holder = local.includes("?") ? holderOf(local) : null;
		return holder && inPart(at, holder) ? holder : null;
	}

	/**
	 * Runs the view's handler, then the navigation, which reads the labels and folds the handler drew. A handler registered late
	 * redraws the current view through here too, without a route change's scroll to the top and focus. `again`: the view is already
	 * drawn for this hash (an anchor inside it was followed), so the handler does not run and the reader's folds and inputs stay.
	 */
	function draw(at: Route, again = false) {
		if (at.view && !again) {
			handlers[at.name]?.(at.view, at.param);
		}
		shown = at;
		nav.show(at.view ?? null, at.hash);
		refreshFolds();
	}

	/** Shows the view for the hash, or the overview, and the element a plain #anchor names. Handlers run once routing started. */
	function show() {
		// Read before draw() saves this entry's trail, which makes every entry revisited.
		const revisited = nav.revisited();
		const at = route();
		const { view } = at;
		// route() hands back `shown` itself for an anchor inside the open view; the overview is a shared constant, so it needs a view.
		const again = started && at === shown && Boolean(view);
		const wasInView = root.classList.contains("in-view");
		const from = shown;
		const link = followed;
		const returning = nav.returnsHome(followed) && places.has(OVERVIEW.hash);
		if (started) {
			keepPlace(at);
		}
		followed = null;
		leaving = null;
		for (const v of views) {
			v.classList.toggle("active", v === view);
		}
		root.classList.toggle("in-view", Boolean(view));
		if (!started) {
			return;
		}
		draw(at, again);
		land(at, { wasInView, again, revisited: revisited || returning, link });
		moveAfter(from, at, link?.getAttribute("rel"));
	}

	/** Keeps where the reader was in the history entry they leave, and in its route when they leave that for `at`. */
	function keepPlace(at: Route) {
		const place = leaving?.place ?? placeIn(shown, location.hash);
		if (leaving?.entry) {
			places.set(leaving.entry, place);
		}
		if (at !== shown) {
			places.set(shown.hash, place);
		}
	}

	/** How deep a route is: 0 for the overview, else its crumbs (the trail the navigation just drew). */
	const depth = (at: Route) => (at.view ? at.view.querySelectorAll(".crumbs > li").length || 1 : 0);

	/** Eases in a route the reader changed to, after the first; the direction from history, else depth, else the link's rel. */
	function moveAfter(from: Route, at: Route, rel: string | null | undefined) {
		// Under reduced motion the theme draws it still, so no mark or timer (check, which emulates it, waits on timers).
		if (at !== from && drawnOnce && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
			const back =
				traversedBack ?? (depth(at) === depth(from) ? rel === "prev" : depth(at) < depth(from));
			moveView(back ? "back" : "in");
		}
		traversedBack = null;
		drawnOnce = true;
	}

	/**
	 * Marks a route change the reader made for the theme to ease the new part in (data-view-motion on the root): "in" going
	 * deeper or on, "back" going up, to the previous view or back through history. The first draw and an anchor stay still.
	 */
	function moveView(how: string) {
		clearTimeout(motionTimer);
		root.removeAttribute("data-view-motion");
		void root.offsetWidth;
		root.setAttribute("data-view-motion", how);
		motionTimer = window.setTimeout(() => root.removeAttribute("data-view-motion"), 300);
	}

	/** Whether an element is in the part of the page `at` shows: its view, or outside every view on the overview. */
	const inPart = (at: Route, el: Element) =>
		at.view ? at.view.contains(el) : !el.closest("[data-view]");

	/**
	 * Where the reader is in the route being left: the link they just followed to the new hash, else the element focused, when it
	 * is in that route's part of the page.
	 */
	function placeIn(at: Route, hash: string): Place {
		const link = followed?.getAttribute("href");
		const to = link !== undefined && link !== null && key(link.slice(1)) === key(hash.slice(1));
		const from = to ? followed : document.activeElement;
		// The reader bar stays in place while the page scrolls, so it says nothing of where the reader was.
		const own =
			from instanceof HTMLElement &&
			from !== document.body &&
			!from.closest(".reader-bar") &&
			inPart(at, from)
				? from
				: null;
		return { y: scrollY, from: own, top: own?.getBoundingClientRect().top ?? 0 };
	}

	/**
	 * Returns to a place: the element left from back at its height in the window and focused (it moved if the page above it
	 * changed), else the scroll left at; the top when the route was never left.
	 */
	function restore(place: Place | undefined) {
		const from = place?.from;
		const box =
			from?.isConnected && from.getClientRects().length ? from.getBoundingClientRect() : null;
		scrollTo(0, box && place ? scrollY + box.top - place.top : (place?.y ?? 0));
		if (box) {
			from?.focus({ preventScroll: true });
		}
	}

	/**
	 * Opens what hides the place the hash asks for in the part `at` shows, and gives the element to bring into sight, if any: an
	 * anchor's; a block's whose state the hash holds only when a fold had to open for it, since in sight it scrolls to itself.
	 */
	function arrive(at: Route, revisited: boolean) {
		const target = shownTarget(at);
		const holder = target ?? stateHolder(at);
		const opened = holder ? reveal(holder) : false;
		if (target) {
			return at.view || !revisited ? target : null;
		}
		return opened && !revisited ? holder : null;
	}

	/**
	 * Scrolls for a route just drawn. The folds around the element a plain #anchor names open. It is scrolled to in a view, and on
	 * the overview when a link was just followed to it (`link`, which takes the focus along); else the overview returns to where
	 * the reader left it, focus on the link they left from, as does a view on Back and Forward; a view opened by a link starts at
	 * its top, its heading focused.
	 */
	function land(
		at: Route,
		{
			wasInView,
			again,
			revisited,
			link,
		}: { wasInView: boolean; again: boolean; revisited: boolean; link: Element | null },
	) {
		const target = arrive(at, revisited);
		if (target) {
			(link ? goTo : bring)(target);
		} else if (at.view && !again) {
			openView(at.view, revisited ? placeOf(at) : undefined);
		} else if (!at.view && wasInView) {
			restore(placeOf(at));
		}
	}

	/** The place to return to in a route: the history entry's own, else, for a Back link's, which is new, the last in the route. */
	const placeOf = (at: Route) => places.get(entryKey()) ?? places.get(at.hash);

	/** A view just opened: back at the place the reader left it on Back and Forward, else at its top, its heading focused. */
	function openView(view: HTMLElement, place: Place | undefined) {
		if (place) {
			restore(place);
			return;
		}
		scrollTo(0, 0);
		const heading = view.querySelector("h1, h2");
		if (heading) {
			focusOn(heading);
		}
	}

	/** The shown route an element's local state follows: `shown` when the element is in its view, OVERVIEW outside every view. */
	function routeOf(el: Element) {
		const view = el.closest("[data-view]");
		if (view) {
			return view === shown.view ? shown : null;
		}
		return shown.view ? null : OVERVIEW;
	}

	/**
	 * The hash an element of the overview is found by: its id, else its section's, else (there is none, or a view has that name)
	 * its chapter's route; "" for one outside them all.
	 */
	function anchorOf(el: Element) {
		const id = (el.id || el.closest("section[id]")?.id || "").replace(/[%?#]/g, encodeURIComponent);
		const free = claim(canonical(id)).view ? "" : id;
		return free || el.closest<HTMLElement>(CHAPTERS)?.dataset.chapterRoute || "";
	}

	/**
	 * The hash that shows `el`: its static view's route, or its anchor on the overview. The hash stays, with the state it holds,
	 * when `el` is in the open view or in the block that state is of; and where `el` has no anchor, since an empty hash puts
	 * every block back as it opened. From a view, what no chapter holds (a text before the first, or above the
	 * tabs) shows with the hash the overview was left with, as its Back link's.
	 */
	function hashFor(el: Element) {
		const here = canonical(location.hash.slice(1));
		const view = el.closest<HTMLElement>("[data-view]");
		if (view) {
			return view === shown.view ? here : viewHash(view);
		}
		const id = anchorOf(el);
		if (shown.view) {
			return id || nav.overview() || overviewHash(el, "");
		}
		const block = stateHolder(shown);
		return block && (!id || block.contains(el)) ? here : id || overviewHash(el, "") || here;
	}

	/**
	 * Makes the route of `hash` a new history entry and draws it. Written rather than followed, so the page never shows the
	 * hash's own place first; Back still has an entry to return to.
	 */
	function push(hash: string) {
		const oldURL = location.href;
		// The whole address, since a page shown in a srcdoc frame reads a relative one against its parent's.
		const page = oldURL.split("#", 1)[0];
		history.pushState(null, "", hash ? `${page}#${hash}` : page);
		if (location.href === oldURL) {
			show();
		} else {
			dispatchEvent(new HashChangeEvent("hashchange", { oldURL, newURL: location.href }));
		}
	}

	window.Views = {
		names() {
			const titles = nav.titles();
			return (hash) => {
				const route = key(hash);
				const [name = "", ...param] = route.split("/");
				return [...(titles.get(route) ?? []), param.join("/") || name];
			};
		},
		go(to) {
			if (to instanceof Element && !to.isConnected) {
				return;
			}
			const hash = canonical(typeof to === "string" ? to : hashFor(to));
			// The view already open keeps the state its hash holds, and starts at its top again.
			const open = typeof to === "string" && sameRoute(claim(hash), shown) ? shown.view : undefined;
			push(open ? canonical(location.hash.slice(1)) : hash);
			if (open) {
				openView(open, undefined);
			}
		},
		show: goTo,
		record(el) {
			const at = routeOf(el);
			return at?.view?.hasAttribute("data-fill") ? at.param : null;
		},
		local(el) {
			const hash = canonical(location.hash.slice(1));
			const view = el.closest("[data-view]");
			if (!view) {
				return root.classList.contains("in-view") ? null : overviewLocal(hash);
			}
			// Read from the hash and the view shown, not from `shown`: a component may read before routing starts.
			if (!view.classList.contains("active")) {
				return null;
			}
			return claim(hash).view === view ? split(hash).local : hash;
		},
		setLocal(el, text) {
			const at = started ? routeOf(el) : null;
			if (at) {
				nav.replace(at.view ? `${at.hash}${text ? `?${text}` : ""}` : overviewHash(el, text));
			}
		},
		on(name, fn) {
			handlers[name] = fn;
			if (!started) {
				return;
			}
			const at = route();
			if (at.view && at.name === name) {
				draw(at);
				// The #anchor the reader is at may be in what the handler just drew (a reload, before this handler existed).
				const target = shownTarget(at) ?? stateHolder(at);
				if (target) {
					bring(target);
				}
			}
		},
	};
	root.classList.add("js-views");
	if ("navigation" in window) {
		navigation.addEventListener("navigate", (e) => {
			leaving = started
				? { place: placeIn(shown, new URL(e.destination.url).hash), entry: entryKey() }
				: null;
			traversedBack =
				e.navigationType === "traverse"
					? e.destination.index < (navigation.currentEntry?.index ?? 0)
					: null;
		});
	}
	addEventListener("hashchange", show);
	// The link followed is the place the route it leaves returns to. A link to the current hash fires no hashchange, so the folds
	// its element is in (closed again since) open here; the browser then scrolls to it as it does for any link to the current hash,
	// but knows no element for a block's state.
	document.addEventListener("click", (e) => {
		const link = e.target instanceof Element ? e.target.closest("a[href^='#']") : null;
		followed = link;
		const hash = canonical((link?.getAttribute("href") ?? "").slice(1));
		if (!link || hash !== canonical(location.hash.slice(1))) {
			return;
		}
		const target = shownTarget(shown) ?? stateHolder(shown);
		if (target) {
			goTo(target);
		}
	});
	show(); // layout only: the right view is visible before the first paint
	const start = () => {
		started = true;
		show();
	};
	if (document.readyState === "loading") {
		addEventListener("DOMContentLoaded", start);
	} else {
		start();
	}
})();
