/* views nav: the trail, previous/next and contents rail of kit:views.js, not referenced from pages: pack joins it in front of
   views.js, which calls it once (with its kitText(key) for overview, contents and breadcrumb) and then show(view, hash) after
   every route change, once the view's handler has drawn it; revisited() and savedHash() tell it which view a history entry
   was left from, and replace(hash) rewrites the entry's hash without losing its trail.
   All of it is derived from markup the page already has:
     siblings  every #name/param the page links to (and static data-view="name/x" views), in document order. A link's text names
               its view (an aria-label takes precedence, else a .tree row link's first cell, without its numbers); inferred text that is empty or names two different views
               ("Open", "→") is passed over for the view's heading, else its param.
     trail     the views the reader came through, one step per view name: opening a view whose name is in the trail replaces
               that step (next person, next item). Each step keeps its label and the sibling list it walks: the rows a records
               block shows, in its order, when the reader opened it from one; else the links of the view it was opened from,
               when that view links to it (an item opened from a person walks that person's items); else every sibling. Steps live in the history entry (its Navigation API state; history.state stays the page's), so Back,
               Forward and reload keep them; a link opened fresh starts a new trail.
     .trail    in a view, breadcrumbs that start with its own .back link (whose text names the overview, and which keeps any
               listener or selector the page gave it), with previous and next on the right.
     .toc      with navigation: sidebar, or by default with at least two View names, a contents
               rail: the overview, its sections by their data-nav or else their h2 (ids added when missing), each section's own
               h3s indented under it as its topics, and under the section that first links to a view name, each trail step's
               siblings (only the step itself past 12). The current section and topic follow scrolling, and the rail scrolls to
               keep them in sight; 07-nav.css places the rail. */
// biome-ignore lint/complexity/noExcessiveLinesPerFunction: the function only scopes the part's names away from the page; the code in it is split into small functions
window.ViewsNav = ({ views, canonical, key, decode, kitText }) => {
	/**
	 * One trail step: the view's route (views.js's key: decoded, without local state), its name as the reader saw it, the sibling
	 * routes it walks (absent: every sibling), and the hash the reader was at in it, local state included, for its crumb.
	 */
	interface Step {
		hash: string;
		label: string;
		list?: string[];
		at?: string;
	}
	/** Link texts by hash, first link first, for the hashes whose text names only them. */
	type Labels = Map<string, string[]>;

	const STATE_KEY = "viewTrail";
	/** The location hash the trail was saved for: a fragment navigation copies the state into its new entry, where it is not yet its own. */
	const AT_KEY = "viewTrailAt";
	const OVERVIEW_KEY = "viewTrailOverview";
	const RAIL_LIST_MAX = 12;
	/** The navigation this part builds: its links are never the page's own. */
	const KIT_NAV = ".trail, .toc";
	const overview = document.querySelector<HTMLElement>("[data-overview]");
	/** The overview as the page names it (its .back link), read when the navigation draws. */
	const overviewName = () =>
		clean(document.querySelector(".back")?.textContent) || kitText("overview");
	const nameOf = (hash: string) => hash.split("/")[0] ?? "";
	const names = new Set(views.map((v) => nameOf(v.dataset.view ?? "")));
	/** The hash each view element was last drawn for: its heading and links belong to that hash. */
	const drawn = new Map<HTMLElement, string>();
	let steps: Step[] = [];
	/** The overview URL left behind, carried with the trail through siblings, history and reload. */
	let overviewHash = "";
	const backHrefs = new WeakMap<Element, string>();

	function clean(text: string | null | undefined) {
		return (text ?? "").replace(/\s+/g, " ").trim();
	}

	/** An element with attributes and text, set as text and never parsed. */
	function make<K extends keyof HTMLElementTagNameMap>(
		tag: K,
		attrs: Record<string, string> = {},
		text = "",
	) {
		const el = document.createElement(tag);
		for (const [key, value] of Object.entries(attrs)) {
			el.setAttribute(key, value);
		}
		el.textContent = text;
		return el;
	}

	function item(child: Node) {
		const li = make("li");
		li.append(child);
		return li;
	}

	/* ---- Siblings and labels ---- */

	/** The page's own links whose hash starts with `start`, in document order, inside `scope`; linksTo: those to views of one name. */
	const links = (start: string, scope: ParentNode = document) =>
		[...scope.querySelectorAll<HTMLAnchorElement>(`a[href^="#${CSS.escape(start)}"]`)].filter(
			(a) => !a.closest(KIT_NAV),
		);
	const linksTo = (name: string, scope?: ParentNode) => links(`${name}/`, scope);

	// Links, static claims, saved lists and the current route are all compared by route (views.js's key), so a link's local state
	// (#v/a?panel?x=1) or its escapes (#s/100%25 for data-view="s/100%") do not make it another sibling.
	const hashOf = (a: HTMLAnchorElement) => key((a.getAttribute("href") ?? "").slice(1));

	/**
	 * The hash a navigation link to a route follows: the page's first link to it as written, so it keeps that link's local state;
	 * else the route with what a hash cannot carry as it is escaped.
	 */
	function hrefFor(route: string) {
		const link = linksTo(nameOf(route)).find((a) => hashOf(a) === route);
		return link
			? canonical((link.getAttribute("href") ?? "").slice(1))
			: route.replace(/[%?#]/g, encodeURIComponent);
	}
	const unique = (hashes: string[]) => [...new Set(hashes)];
	const viewDrawnFor = (hash: string) => [...drawn].find(([, h]) => h === hash)?.[0];

	/** Every sibling hash of one view name: the links, then static views nothing links to. */
	function allSiblings(name: string) {
		const statics = views
			.map((v) => v.dataset.view ?? "")
			.filter((claim) => claim.startsWith(`${name}/`))
			// A data-view is a route alone, so a ? in it is part of the param, as views.js's viewKey reads it.
			.map((claim) => key(claim.replace(/\?/g, "%3F")));
		return unique([...linksTo(name).map(hashOf), ...statics]);
	}

	const siblingsOf = (step: Step) => step.list ?? allSiblings(nameOf(step.hash));

	/** An explicit label names a link; otherwise a .tree row uses its first cell, without the numbers after it. */
	const linkText = (a: HTMLAnchorElement) => {
		const row = a.parentElement?.matches(".tree, .tree details");
		return (
			clean(a.getAttribute("aria-label")) || clean(((row && a.firstElementChild) || a).textContent)
		);
	};

	/** The labels of each route: explicit labels always name it; inferred text must name only one route. */
	function linkLabels(anchors: HTMLAnchorElement[]): Labels {
		const texts = new Map<string, Set<string>>();
		const labelled = anchors.map((a) => ({
			hash: hashOf(a),
			text: linkText(a),
			explicit: clean(a.getAttribute("aria-label")) !== "",
		}));
		for (const { hash, text } of labelled) {
			texts.set(text, (texts.get(text) ?? new Set()).add(hash));
		}
		const found: Labels = new Map();
		for (const { hash, text, explicit } of labelled) {
			if (text && (explicit || texts.get(text)?.size === 1)) {
				found.set(hash, unique([...(found.get(hash) ?? []), text]));
			}
		}
		return found;
	}

	/** The linked name, else the heading of the view drawn for the hash, else its param. */
	function label(hash: string, known: Labels = linkLabels(linksTo(nameOf(hash)))) {
		return (
			known.get(hash)?.[0] ||
			textOf(viewDrawnFor(hash)?.querySelector<HTMLElement>("h1, h2")) ||
			hash.split("/").slice(1).join("/")
		);
	}

	/* ---- Trail ---- */

	/**
	 * The trail saved with this history entry, in its Navigation API state, which is separate from history.state: the page's own
	 * state is never read or written. Without the API, in a frame that disables it, or after the page's own replaceState clears it,
	 * the entry has none and the trail in memory is extended instead.
	 */
	function savedTrail(): Step[] | null {
		const trail = entryState()[STATE_KEY];
		return Array.isArray(trail)
			? trail.filter((s): s is Step => typeof s?.hash === "string")
			: null;
	}

	/** This history entry's Navigation API state, {} when it has none. */
	function entryState(): Record<string, unknown> {
		const state: unknown = "navigation" in window ? navigation.currentEntry?.getState() : undefined;
		return state && typeof state === "object" ? (state as Record<string, unknown>) : {};
	}

	/** The location hash, canonical: the one the trail is saved for. */
	const locationHash = () => canonical(location.hash.slice(1));

	/** Prefer a literal anchor; otherwise split off local state before decoding the route. */
	function overviewAnchor() {
		const hash = locationHash();
		const anchor = decode(hash);
		return document.getElementById(anchor) ? anchor : key(hash);
	}

	/** The list a new step walks: the replaced step's while moving within it, else the parent view's links when they reach it. */
	function inheritedList(hash: string, parent: Step | undefined, replaced: Step | undefined) {
		if (replaced?.list?.includes(hash)) {
			return replaced.list;
		}
		const view = parent && viewDrawnFor(parent.hash);
		const list = view ? unique(linksTo(nameOf(hash), view).map(hashOf)) : [];
		return list.includes(hash) ? list : undefined;
	}

	/**
	 * The link the reader last clicked inside a records block, and the rows that block shows as it shows them (sorted, filtered),
	 * so the view it opens walks those rows. Taken by the next stamp, whatever hash it is for.
	 */
	let clicked: { hash: string; list: string[] } | null = null;
	document.addEventListener(
		"click",
		(e) => {
			const link = e.target instanceof Element ? e.target.closest("a[href^='#']") : null;
			const block = link?.closest(".records");
			const name = link instanceof HTMLAnchorElement ? nameOf(hashOf(link)) : "";
			if (link instanceof HTMLAnchorElement && block && names.has(name)) {
				const shown = linksTo(name, block).filter((a) => !a.classList.contains("miss"));
				clicked = { hash: hashOf(link), list: unique(shown.map(hashOf)) };
			}
		},
		{ capture: true },
	);

	/** The trail with `hash` put in: it replaces the step of the same view name and everything after it. */
	function extended(hash: string): Step[] {
		const cut = steps.findIndex((s) => nameOf(s.hash) === nameOf(hash));
		const before = cut < 0 ? steps : steps.slice(0, cut);
		const fromBlock = clicked?.hash === hash && clicked.list.includes(hash) ? clicked.list : null;
		const list = fromBlock ?? inheritedList(hash, before.at(-1), steps[cut]);
		return [...before, atHere({ hash, label: label(hash), ...(list ? { list } : {}) })];
	}

	/**
	 * The step with the location as its crumb's hash when the location is its route, local state and all; an #anchor inside the
	 * view leaves the step's hash as it was, so Back to the anchor's entry still finds the view.
	 */
	const atHere = (step: Step): Step =>
		key(locationHash()) === step.hash ? { ...step, at: locationHash() } : step;

	/**
	 * This history entry's trail: the saved one on Back, Forward and reload, else the previous one with this view put in.
	 * `redrawn`: the view was drawn again for the same hash, so its step keeps its sibling list and is named from what it shows now.
	 */
	function stamp(hash: string, redrawn: boolean) {
		const kept = savedTrail();
		const savedOverview = entryState()[OVERVIEW_KEY];
		if (!hash) {
			overviewHash = locationHash();
		} else if (typeof savedOverview === "string") {
			overviewHash = savedOverview;
		}
		const last = kept?.at(-1);
		if (kept && last?.hash === hash) {
			// The same view, perhaps with other local state after its route: its crumb returns to the state now shown.
			steps = [...kept.slice(0, -1), atHere(redrawn ? { ...last, label: label(hash) } : last)];
		} else {
			steps = hash ? extended(hash) : [];
		}
		clicked = null;
		try {
			navigation.updateCurrentEntry({
				state: { [STATE_KEY]: steps, [AT_KEY]: locationHash(), [OVERVIEW_KEY]: overviewHash },
			});
		} catch {
			// No Navigation API, or a document whose entries it disables (a sandboxed frame): the trail stays in memory.
		}
	}

	/** Default Back links return to the overview state; explicitly authored destinations keep their meaning. */
	function updateBackLinks(view: HTMLElement) {
		for (const link of view.querySelectorAll(".back")) {
			const href = link.getAttribute("href");
			if (href === "#" || href === backHrefs.get(link)) {
				const next = `#${overviewHash}`;
				link.setAttribute("href", next);
				backHrefs.set(link, next);
			}
		}
	}

	function crumbs(here: Step, back: Element | null) {
		const list = make("ol", { class: "crumbs" });
		const home = back ?? make("a", { href: `#${overviewHash}` }, overviewName());
		if (!back) {
			backHrefs.set(home, `#${overviewHash}`);
		}
		list.append(item(home));
		for (const step of steps.slice(0, -1)) {
			list.append(item(make("a", { href: `#${step.at ?? hrefFor(step.hash)}` }, step.label)));
		}
		list.append(item(make("span", { "aria-current": "page" }, here.label)));
		return list;
	}

	/** Previous, position and next within the step's list; nothing when it has no siblings. */
	function neighbours(here: Step) {
		const list = siblingsOf(here);
		const at = list.indexOf(here.hash);
		if (at < 0 || list.length < 2) {
			return [];
		}
		const known = linkLabels(linksTo(nameOf(here.hash)));
		const link = (hash: string | undefined, rel: string) =>
			hash ? make("a", { href: `#${hrefFor(hash)}`, rel }, label(hash, known)) : make("span");
		const box = make("div", { class: "sibs" });
		box.append(
			link(list[at - 1], "prev"),
			make("span", { class: "count" }, `${at + 1} / ${list.length}`),
			link(list[at + 1], "next"),
		);
		return [box];
	}

	/** The view's trail bar, made once where its .back link is (which the crumbs then take in), or first in its head. */
	function trailBar(view: HTMLElement) {
		let bar = view.querySelector<HTMLElement>(".trail");
		if (!bar) {
			bar = make("nav", { class: "trail", "aria-label": kitText("breadcrumb") });
			const back = view.querySelector(".back");
			if (back) {
				back.before(bar);
			} else {
				(view.querySelector(".view-head") ?? view).prepend(bar);
			}
		}
		return bar;
	}

	/* ---- Contents rail ---- */

	/** A heading the rail links to and marks while it is the last one scrolled past. */
	interface Target {
		heading: HTMLElement;
		link: HTMLAnchorElement;
	}
	/** One overview section in the rail, with its topics (its own h3s); `owns` lists the view names whose trail steps it shows. */
	interface Entry {
		section: HTMLElement;
		li: HTMLLIElement;
		link: HTMLAnchorElement;
		topics: Target[];
		owns: string[];
	}
	interface Rail {
		nav: HTMLElement;
		home: HTMLAnchorElement;
		entries: Entry[];
	}

	/** An id no element has and no view name takes, so the rail's #id link scrolls to its section rather than opening a view. */
	const freeId = (id: string) => id !== "" && !names.has(id) && !document.getElementById(id);

	/** The element's id, given one from its rail label when it has none, else <fallback>-n, <fallback>-n+1, ... until one is free. */
	function anchorId(el: HTMLElement, text: string, fallback: string, n: number) {
		if (!el.id) {
			let id = text
				.toLowerCase()
				.replace(/[^\p{L}\p{N}]+/gu, "-")
				.replace(/^-|-$/g, "")
				.slice(0, 48);
			for (let k = n; !freeId(id); k++) {
				id = `${fallback}-${k}`;
			}
			el.id = id;
		}
		return el.id;
	}

	/** A heading's text, as pack writes it in one line (data-plain) where it holds a formula, a line break or a footnote mark. */
	const textOf = (el?: HTMLElement | null) => clean(el?.dataset.plain ?? el?.textContent);

	/** A heading's rail label: its data-nav, else its text. */
	const navText = (heading: HTMLElement) => clean(heading.dataset.nav) || textOf(heading);

	/**
	 * The section's topics: the h3s it holds (what a ### writes there, beside a figure too), each with a link to it; not those
	 * of a section inside it, folded in a <details>, or whose id a view name takes, which a link would open instead.
	 */
	function topicsOf(section: HTMLElement, id: string) {
		const headings = [...section.querySelectorAll<HTMLElement>("h3")].filter((h) => {
			const hidden = h.closest("[hidden]");
			return (
				h.closest("section") === section &&
				!h.closest("details") &&
				!(hidden && section.contains(hidden)) &&
				!names.has(h.id.split(/[/?]/, 1)[0] ?? "")
			);
		});
		return headings.map((heading, i) => {
			const text = navText(heading);
			return { heading, link: make("a", { href: `#${anchorId(heading, text, id, i + 1)}` }, text) };
		});
	}

	/** Each View name belongs to the first rail entry linking to it. */
	function entry(chapter: ReturnType<typeof chapters>[number], claimed: Set<string>) {
		const { section, text, topics } = chapter;
		const link = make("a", { href: `#${section.id}` }, text);
		const owns = [...names].filter((name) => !claimed.has(name) && linksTo(name, section).length);
		for (const name of owns) {
			claimed.add(name);
		}
		const li = item(link);
		if (topics.length) {
			const list = make("ol", { class: "topics" });
			list.append(...topics.map((t) => item(t.link)));
			li.append(list);
		}
		return { section, li, link, topics, owns };
	}

	/** Only an unconfigured page infers its navigation from the number of views. */
	function wantsRail(page: HTMLElement) {
		return page.dataset.navigation
			? page.dataset.navigation === "sidebar"
			: names.size > 1 || page.hasAttribute("data-contents");
	}

	/** Allocate section ids before topic ids. A View can claim an authored id: use the tab’s own id then. */
	function chapters(overview: HTMLElement) {
		const sections = [...overview.querySelectorAll<HTMLElement>(":scope > section")];
		const found = sections.flatMap((section, i) => {
			const heading = section.querySelector<HTMLElement>(":scope > h2");
			if (!heading) {
				return [];
			}
			const text = clean(section.dataset.nav) || navText(heading);
			const id = anchorId(section, text, "section", i + 1);
			return [{ section, text, route: names.has(nameOf(id)) ? null : id }];
		});
		return found.map((c) => ({ ...c, topics: topicsOf(c.section, c.section.id) }));
	}

	/** The rail, first in `page`: the overview link, then one entry per overview section with an h2. */
	function buildRail(page: HTMLElement, overview: HTMLElement): Rail {
		const claimed = new Set<string>();
		const entries = chapters(overview).map((chapter) => entry(chapter, claimed));
		const home = make("a", { href: "#" }, overviewName());
		const list = make("ol", { id: "toc-list" });
		list.append(item(home), ...entries.map((e) => e.li));

		const nav = make("nav", { class: "toc", "aria-label": kitText("contents") });
		const toggle = make(
			"button",
			{ type: "button", class: "toc-toggle", "aria-expanded": "false", "aria-controls": list.id },
			kitText("contents"),
		);
		nav.append(list);
		page.prepend(nav);
		window.ViewsRail(nav, toggle);

		const rail = { nav, home, entries };
		addEventListener("scroll", () => spySoon(rail), { passive: true });
		return rail;
	}

	/** A trail step's siblings under its section: the open view is the current page, an earlier step is marked as passed. */
	function stepList(step: Step, hash: string) {
		const all = siblingsOf(step);
		const shown = all.length > RAIL_LIST_MAX ? [step.hash] : all;
		const known = linkLabels(linksTo(nameOf(step.hash)));
		const sub = make("ol");
		for (const h of shown) {
			const text = h === step.hash ? step.label : label(h, known);
			const a = make("a", { href: `#${h === step.hash && step.at ? step.at : hrefFor(h)}` }, text);
			a.classList.toggle("is-trail", h === step.hash && h !== hash);
			if (h === hash) {
				a.setAttribute("aria-current", "page");
			}
			sub.append(item(a));
		}
		return sub;
	}

	function updateRail(rail: Rail, hash: string) {
		rail.home.setAttribute("href", hash ? `#${overviewHash}` : "#");
		for (const { li, owns } of rail.entries) {
			for (const old of li.querySelectorAll(":scope > ol:not(.topics)")) {
				old.remove();
			}
			li.append(
				...steps.filter((s) => owns.includes(nameOf(s.hash))).map((s) => stepList(s, hash)),
			);
		}
		const current = rail.nav.querySelector<HTMLElement>('[aria-current="page"]');
		if (current && rail.nav.scrollHeight > rail.nav.clientHeight) {
			rail.nav.scrollTop = current.offsetTop - rail.nav.clientHeight / 3;
		}
		spy(rail);
	}

	let spyQueued = false;
	function spySoon(rail: Rail) {
		if (!spyQueued) {
			spyQueued = true;
			requestAnimationFrame(() => spy(rail));
		}
	}

	/** A place the rail links to: a section or one of its topics. */
	interface Place {
		element: HTMLElement;
		link: HTMLAnchorElement;
		entry: Entry;
	}

	const topOf = (place: Place) => place.element.getBoundingClientRect().top;

	/**
	 * Where the reader is: the place the address names while it is in sight near the top (a link just followed, which may leave
	 * the next topic in the top third too) or at the page's end, where it cannot scroll to the top; else, at the end, the last
	 * place in sight; else the last place whose top has passed the reading line: a third of the window down, and nearer its top
	 * while the page has scrolled less than that, so a first section in sight as the page opens is not reached yet.
	 */
	function placeHere(rail: Rail) {
		const places = rail.entries.flatMap((entry) => [
			{ element: entry.section, link: entry.link, entry },
			...entry.topics.map((t) => ({ element: t.heading, link: t.link, entry })),
		]);
		const shown = places.filter((p) => topOf(p) >= -1 && topOf(p) < innerHeight);
		const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
		const hash = decode(location.hash.slice(1));
		const asked = hash ? shown.find((p) => p.element.id === hash) : undefined;
		if (asked && (atEnd || (scrollY > 0 && topOf(asked) < innerHeight / 3))) {
			return asked;
		}
		return atEnd && scrollY > 0 && shown.length
			? shown.at(-1)
			: places.filter((p) => topOf(p) < Math.min(innerHeight / 3, scrollY)).at(-1);
	}

	/** The link marked current when the spy last ran, so the rail scrolls only when that changes, never against the reader. */
	let spied: HTMLAnchorElement | null = null;

	/**
	 * In the overview, marks where the reader is (placeHere), or the overview link above every section, as the current location;
	 * a topic's section is marked as holding it.
	 */
	function spy(rail: Rail) {
		spyQueued = false;
		const inView = document.documentElement.classList.contains("in-view");
		const place = inView ? undefined : placeHere(rail);
		const here = inView ? null : (place?.link ?? rail.home);
		for (const a of rail.nav.querySelectorAll(
			"#toc-list a[aria-current='location'], .holds-current",
		)) {
			a.removeAttribute("aria-current");
			a.classList.remove("holds-current");
		}
		here?.setAttribute("aria-current", "location");
		if (place && place.link !== place.entry.link) {
			place.entry.link.classList.add("holds-current");
		}
		if (here && here !== spied) {
			keepInSight(rail.nav, here);
		}
		spied = here;
	}

	/** Scrolls the rail, when it scrolls (the fixed rail beside the page), so that `link` is in it, a third of the way down. */
	function keepInSight(nav: HTMLElement, link: HTMLElement) {
		const top = link.offsetTop;
		if (nav.scrollHeight <= nav.clientHeight) {
			return;
		}
		if (top < nav.scrollTop || top + link.offsetHeight > nav.scrollTop + nav.clientHeight) {
			nav.scrollTop = top - nav.clientHeight / 3;
		}
	}

	const page = overview?.parentElement;
	const tabs =
		overview && page?.dataset.navigation === "tabs"
			? window.ViewsTabs(chapters(overview), kitText("contents"), anchorId)
			: null;
	const railHost = page && overview && wantsRail(page) ? { page, overview } : null;
	// Set now, before the first paint: the page takes its rail-side width at once.
	document.documentElement.classList.toggle("has-toc", Boolean(railHost));
	let toc: Rail | null = null;
	let shownHash: string | null = null;

	/** Builds the rail, if the page has one; without it the sections of a page with Views still get ids, where a search result goes. */
	function nameSections() {
		if (overview && names.size && !(tabs || railHost)) {
			chapters(overview);
		}
		return railHost && buildRail(railHost.page, railHost.overview);
	}

	/** Whether this history entry was shown before (Back, Forward, reload) rather than just made by following a link. */
	const revisited = () => entryState()[AT_KEY] === locationHash();

	return {
		revisited,
		titles: () => linkLabels(links("").filter((a) => names.has(nameOf(hashOf(a))))),
		returnsHome(link) {
			return Boolean(tabs && link && backHrefs.get(link) === link.getAttribute("href"));
		},
		/**
		 * Puts `hash` ("" for none) in place of this history entry's, keeping the trail saved with it, which history.replaceState
		 * alone clears; the last step's crumb follows the new hash. A trail copied from the entry before (not yet this entry's own)
		 * is left for show() to stamp.
		 */
		replace(hash: string) {
			const own = revisited();
			history.replaceState(
				history.state,
				"",
				hash ? `#${hash}` : location.pathname + location.search,
			);
			const last = steps.at(-1);
			if (last) {
				steps = [...steps.slice(0, -1), atHere(last)];
			} else {
				overviewHash = locationHash();
			}
			if (own) {
				try {
					navigation.updateCurrentEntry({
						state: { [STATE_KEY]: steps, [AT_KEY]: locationHash(), [OVERVIEW_KEY]: overviewHash },
					});
				} catch {
					// No Navigation API, or a document whose entries it disables: the trail stays in memory, as in stamp().
				}
			}
		},
		overview: () => overviewHash,
		/**
		 * The hash this history entry showed when it was left, local state included, from the trail saved with it; null for the
		 * overview or none.
		 */
		savedHash() {
			const last = revisited() ? savedTrail()?.at(-1) : undefined;
			return last ? (last.at ?? hrefFor(last.hash)) : null;
		},
		show(view: HTMLElement | null, routeHash: string) {
			if (!view) {
				tabs?.(overviewAnchor());
			}
			const hash = key(routeHash);
			// Shown again with no route change in between: a handler registered late has just drawn the view.
			const redrawn = hash === shownHash;
			// Built at the first route, which runs after the page's scripts, so the sections and links they write are listed.
			if (shownHash === null) {
				toc = nameSections();
			}
			shownHash = hash;
			// Recorded first: the new step's label may be the heading the handler just drew.
			if (view) {
				drawn.set(view, hash);
			}
			const current = view ? hash : "";
			stamp(current, redrawn);
			const here = steps.at(-1);
			if (view && here) {
				// Found before the bar is redrawn: the .back link sits beside the new bar, or in the crumbs it is about to replace.
				updateBackLinks(view);
				const back = view.querySelector(".back");
				trailBar(view).replaceChildren(crumbs(here, back), ...neighbours(here));
			}
			if (toc) {
				updateRail(toc, current);
			}
		},
	};
};
