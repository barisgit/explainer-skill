import { afterAll, expect, test } from "bun:test";
import {
	act,
	inPage,
	load,
	packAndCheck,
	packAndRun,
	packedMdx,
	packHtml,
	SETTLED,
	scratch,
	until,
} from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const PAGE = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="kit:theme.css"></head><body><main><h1>Views</h1>
<div data-overview>overview</div>
<section class="view" data-view="v"><h2>View</h2></section></main>
<script src="kit:views.js"></script>
<script>
let param;
Views.on("v", (_, p) => { param = p; });
document.addEventListener("DOMContentLoaded", () => { location.hash = "#v/100%"; });
// Added after the router's own listener, so the view is shown when it runs.
var contract = new Promise((shown) => addEventListener("hashchange", shown, { once: true })).then(() =>
	param === "100%" && document.documentElement.classList.contains("in-view") ? [] : ["a hash with a malformed escape still opens its view, with the param as written"]);
</script></body></html>`;

test("a hash with a malformed percent escape does not break the router", async () => {
	expect(await packAndRun(dir, "views", PAGE)).toEqual([]);
}, 30_000);

const ANCHOR_PAGE = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="kit:theme.css"></head><body><main>
<div data-overview><h1>Views</h1><div style="block-size: 3000px"></div><section id="far"><h2>Far</h2></section><div style="block-size: 3000px"></div></div>
<section class="view" data-view="v"><h2>View</h2><a id="to-far" href="#far">Far section</a></section></main>
<script src="kit:views.js"></script>
<script>
// The overview is hidden when the hash changes, so the browser cannot scroll to #far then; Chrome keeps the fragment scroll pending
// until the section has a box. The router restores the overview's old position on the same change and must not undo that.
${SETTLED}
const navigated = (go) => new Promise((shown) => { addEventListener("hashchange", shown, { once: true }); go(); });
const frame = () => new Promise(requestAnimationFrame);
var contract = settled.then(async () => {
	await navigated(() => { location.hash = "#v/a"; });
	await navigated(() => document.getElementById("to-far").click());
	// The pending fragment scroll runs with the layout that gives the section its box.
	await frame();
	await frame();
	const far = document.getElementById("far").getBoundingClientRect().top;
	if (document.documentElement.classList.contains("in-view") || Math.abs(far) > 2) return ["a link from a view to a section's #id lands on that section (top " + far + ")"];
	// Back on the overview entry at #far returns to where the reader left it, not to #far.
	scrollTo(0, scrollY + 500);
	const left = scrollY;
	await navigated(() => { location.hash = "#v/b"; });
	await navigated(() => history.back());
	await frame();
	return Math.abs(scrollY - left) > 2 ? ["Back to the overview at an #id returns to where the reader left it (" + scrollY + ", left at " + left + ")"] : [];
});
</script></body></html>`;

test("a link from a view to an overview section's #id scrolls to that section", async () => {
	expect(await packAndRun(dir, "anchor", ANCHOR_PAGE)).toEqual([]);
}, 30_000);

const MOTION_PAGE = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="kit:theme.css"></head><body><main>
<div data-overview><h1>Views</h1><p id="note">A note.</p><a id="open" href="#v/a">Open</a></div>
<section class="view" data-view="v"><h2>View</h2></section></main>
<script src="kit:views.js"></script>
<script>
${SETTLED}
const navigated = (go) => new Promise((shown) => { addEventListener("hashchange", shown, { once: true }); go(); });
// Read as the router's own hashchange listener left it, before its timer clears the mark.
const motion = () => document.documentElement.getAttribute("data-view-motion");
var contract = settled.then(async () => {
	const seen = [motion()];
	await navigated(() => { location.hash = "#note"; });
	seen.push(motion());
	await navigated(() => document.getElementById("open").click());
	seen.push(motion());
	await navigated(() => history.back());
	seen.push(motion());
	const want = [null, null, "in", "back"];
	return String(seen) === String(want) ? [] : ["the first draw and an anchor set no data-view-motion, a view opened sets in and Back sets back: " + JSON.stringify(seen)];
});
</script></body></html>`;

test("a route change the reader makes marks its direction for the theme, and the first draw and an anchor stay still", async () => {
	expect(await packAndRun(dir, "motion", MOTION_PAGE, { motion: true })).toEqual([]);
}, 30_000);

test("under reduced motion a route change sets no data-view-motion, so check waits on no timer", async () => {
	const still = MOTION_PAGE.replace('[null, null, "in", "back"]', "[null, null, null, null]");
	expect(await packAndRun(dir, "motion-still", still)).toEqual([]);
}, 30_000);

/** A view whose handler draws a link to a paragraph further down the same view, and an overview link back. */
const IN_VIEW_ANCHOR_PAGE = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="kit:theme.css"></head><body><main>
<div data-overview><h1>Views</h1><a href="#v/a">A</a> <a href="#v/b">B</a></div>
<section class="view" data-view="v"><a class="back" href="#">Home</a><h2>View</h2><div class="body"></div></section>
<section class="view" data-view="w" id="w"><a class="back" href="#">Home</a><h2>W</h2></section></main>
<script src="kit:views.js"></script>
<script>
let drawnFor = "";
Views.on("v", (el, p) => {
	drawnFor = p;
	el.querySelector(".body").innerHTML = '<a id="to-detail" href="#detail">Detail</a><div style="block-size: 3000px"></div><p id="detail">Detail of ' + p + '</p><div style="block-size: 3000px"></div>';
});
${SETTLED}
const navigated = (go) => new Promise((shown) => { addEventListener("hashchange", shown, { once: true }); go(); });
const frame = () => new Promise(requestAnimationFrame);
const inView = () => document.documentElement.classList.contains("in-view") && document.querySelector(".view.active")?.dataset.view === "v";
const atDetail = () => Math.abs(document.getElementById("detail")?.getBoundingClientRect().top ?? 1e9) <= 2;
var contract = settled.then(async () => {
	const failures = [];
	await navigated(() => { location.hash = "#v/a"; });
	await navigated(() => document.getElementById("to-detail").click());
	await frame();
	if (!(inView() && atDetail() && drawnFor === "a")) failures.push("a link to an #id inside the open view stays in that view, at the target (top " + document.getElementById("detail")?.getBoundingClientRect().top + ")");
	if (document.querySelector(".view.active .crumbs [aria-current]")?.textContent !== "A") failures.push("the view keeps its trail after an in-view anchor");
	await navigated(() => document.querySelector("[data-view=v] .back").click());
	await navigated(() => history.back());
	await frame();
	if (!(inView() && drawnFor === "a" && document.getElementById("detail"))) failures.push("Back to an in-view anchor shows its view again");
	// Another param draws the same #detail; Back to the entry left from A shows A's again.
	await navigated(() => { location.hash = "#v/b"; });
	await navigated(() => history.back());
	if (!(drawnFor === "a" && document.getElementById("detail").textContent === "Detail of a")) failures.push("Back to an anchor that every param draws shows the param it was followed in");
	if (history.state !== null) failures.push("history.state stays the page's");
	// A view hash that is also its section's id is a route, not an anchor: the view's heading takes focus.
	await navigated(() => { location.hash = "#w"; });
	if (document.activeElement?.textContent !== "W") failures.push("a static view whose id is its hash focuses its heading");
	return failures;
});
</script></body></html>`;

test("a link to an #id inside a view stays in that view, and Back returns to it", async () => {
	expect(await packAndRun(dir, "in-view-anchor", IN_VIEW_ANCHOR_PAGE)).toEqual([]);
}, 30_000);

/** The anchor sits in a closed fold that a handler registered after startup draws, so a reload finds the view before the anchor. */
const LATE_ANCHOR_PAGE = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="kit:theme.css"></head><body><main>
<div data-overview><h1>Views</h1><a href="#v/a">A</a></div>
<section class="view" data-view="v"><a class="back" href="#">Home</a><h2>View</h2><div class="body"></div></section></main>
<script src="kit:views.js"></script>
<script>
addEventListener("DOMContentLoaded", () => setTimeout(() => {
	Views.on("v", (el, p) => {
		el.querySelector(".body").innerHTML = '<a id="to-detail" href="#detail">Detail</a><div style="block-size: 3000px"></div><details><summary>More</summary><p id="detail">Detail of ' + p + '</p></details><div style="block-size: 3000px"></div>';
	});
	const detail = document.getElementById("detail");
	if (location.hash === "#detail" && !(detail?.closest("details").open && Math.abs(detail.getBoundingClientRect().top) <= 2)) {
		throw new Error("views contract: a reload onto an in-view anchor that a late handler draws opens its fold and scrolls to it");
	}
}, 50));
</script></body></html>`;

test("a reload onto an in-view anchor drawn by a late handler lands on it", async () => {
	await packAndCheck(dir, "late-anchor", LATE_ANCHOR_PAGE, "views contract", [
		"--do",
		"click:a[href='#v/a']",
		"--do",
		"click:#to-detail",
		"--do",
		"reload",
	]);
}, 60_000);

/** Static views whose param has a non-ASCII letter or a space, which location.hash reports percent-encoded. */
const STATIC_RAW_PAGE = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="kit:theme.css"></head><body><main>
<div data-overview><h1>Kdo</h1><a href="#kdo/nivž">Nivž</a> <a href="#kdo/ana marija">Ana Marija</a></div>
<section class="view" data-view="kdo/nivž"><a class="back" href="#">Vsi</a><h2>Nivž</h2><a href="#kdo/ana marija">Ana Marija</a></section>
<section class="view" data-view="kdo/ana marija"><a class="back" href="#">Vsi</a><h2>Ana Marija</h2></section></main>
<script src="kit:views.js"></script>
<script>
const shown = () => {
	const want = decodeURIComponent(location.hash.slice(1));
	return !want || document.querySelector(".view.active")?.dataset.view === want;
};
const expectShown = (how) => setTimeout(() => {
	if (!shown()) throw new Error("views contract: a static view with a raw param opens " + how + ": " + location.hash);
}, 100);
expectShown("by deep link");
addEventListener("hashchange", () => expectShown("by link"));
</script></body></html>`;

test("a static view whose param has a non-ASCII letter or a space opens by link and by deep link", async () => {
	await packAndCheck(dir, "static-raw", STATIC_RAW_PAGE, "views contract", [
		"--view",
		"kdo/nivž",
		"--view",
		"kdo/ana marija",
		"--do",
		"click:a[href='#kdo/nivž']",
		"--do",
		"click:.view.active a[href='#kdo/ana marija']",
	]);
}, 30_000);

/** Page expression: the open view's param heading, the hash, its crumbs and its previous, position and next. */
const SHOWN = `(() => {
	const view = document.querySelector(".view.active");
	const sibs = view?.querySelector(".sibs");
	return {
		h1: view?.querySelector("h1")?.textContent ?? null,
		hash: location.hash,
		crumbs: [...(view?.querySelectorAll(".crumbs li") ?? [])].map((li) => li.textContent).join(" / "),
		prev: sibs?.querySelector("[rel=prev]")?.getAttribute("href") ?? null,
		count: sibs?.querySelector(".count")?.textContent ?? null,
		next: sibs?.querySelector("[rel=next]")?.getAttribute("href") ?? null,
	};
})()`;

/** Static views linked with local state after their route, the form a Records block inside a view writes. */
const LOCAL_STATE_PAGE = `import { View } from "kit";

# Units

Three units.

## Units

- [Alpha](#v/a?panel?x=1)
- [Beta](#v/b?panel?x=2)
- [Gamma](#v/c)

{["a", "b", "c"].map((p) => <View name="v" param={p} back="Units"><h1>{p.toUpperCase()}</h1><p>Unit {p}.</p></View>)}
`;

test("links with local state after the route walk their views by the route, and previous and next keep each link's state", async () => {
	const output = await packedMdx(dir, "local-state", LOCAL_STATE_PAGE);
	const seen = await inPage(output, async (cdp) => {
		const first = await act(
			cdp,
			`document.querySelector("a[href='#v/a?panel?x=1']").click()`,
			SHOWN,
		);
		const next = await act(cdp, `document.querySelector(".view.active [rel=next]").click()`, SHOWN);
		await load(cdp);
		const reloaded = await cdp.evaluate(SHOWN);
		return { first, next, reloaded };
	});
	const beta = {
		h1: "B",
		hash: "#v/b?panel?x=2",
		crumbs: "Units / Beta",
		prev: "#v/a?panel?x=1",
		count: "2 / 3",
		next: "#v/c",
	};
	expect(seen).toEqual({
		first: {
			h1: "A",
			hash: "#v/a?panel?x=1",
			crumbs: "Units / Alpha",
			prev: null,
			count: "1 / 3",
			next: "#v/b?panel?x=2",
		},
		next: beta,
		reloaded: beta,
	});
}, 30_000);

/** Static views whose record ids hold characters a route cannot carry as they are, linked as encodeURIComponent writes them. */
const ESCAPED_PAGE = `import { View } from "kit";

# Odd ids

Two records.

## Records

- [Why?](#s/a%3Fb)
- [Most](#s/100%25)

{["a?b", "100%"].map((id) => <View name="s" param={id} back="Records"><h1>{id}</h1><p>Record {id}.</p></View>)}
`;

test("a static view whose record id holds ? or % opens at its escaped link, by click, deep link and previous/next", async () => {
	const output = await packedMdx(dir, "escaped", ESCAPED_PAGE);
	const seen = await inPage(`${output}#s/a%3Fb`, async (cdp) => {
		const deep = await cdp.evaluate(SHOWN);
		const next = await act(cdp, `document.querySelector(".view.active [rel=next]").click()`, SHOWN);
		await act(cdp, `location.hash = ""`, SHOWN);
		const clicked = await act(cdp, `document.querySelector("a[href='#s/a%3Fb']").click()`, SHOWN);
		return { deep, next, clicked };
	});
	const why = {
		h1: "a?b",
		hash: "#s/a%3Fb",
		crumbs: "Records / Why?",
		prev: null,
		count: "1 / 2",
		next: "#s/100%25",
	};
	expect(seen).toEqual({
		deep: why,
		next: {
			h1: "100%",
			hash: "#s/100%25",
			crumbs: "Records / Most",
			prev: "#s/a%3Fb",
			count: "2 / 2",
			next: null,
		},
		clicked: why,
	});
}, 30_000);

const RETURN_PAGE = `<!doctype html><html><head><link rel="stylesheet" href="kit:theme.css"></head><body><main class="page"><div data-overview><h1>Plan</h1><div style="block-size: 1500px"></div><p>Read <a id="to-a" href="#a">A</a> now.</p><div style="block-size: 3000px"></div></div>
<section class="view" data-view="a"><a class="back" href="#">Plan</a><h1>A</h1><div style="block-size: 1500px"></div><p><a id="to-b" href="#b">B</a></p><div style="block-size: 3000px"></div></section>
<section class="view" data-view="b"><a class="back" href="#">Plan</a><h1>B</h1></section></main><script src="kit:views.js"></script></body></html>`;

test("Back returns to the link the reader left from, at its place in the window and focused: on the overview and in a view", async () => {
	const input = dir.write("return.html", RETURN_PAGE);
	const output = dir.path("return-out.html");
	await packHtml(input, output);
	interface Seen {
		hash: string;
		top: number;
		focused: string;
	}
	const state = (id: string) =>
		`({ hash: location.hash, top: Math.round(document.getElementById("${id}").getBoundingClientRect().top), focused: document.activeElement?.id ?? "" })`;
	const seen = await inPage(output, async (cdp) => {
		// click() focuses no link, as a pointer in Safari does not: the router keeps the link followed itself.
		await cdp.evaluate(`document.getElementById("to-a").scrollIntoView({ block: "center" })`);
		const overview = await act<Seen>(cdp, "", state("to-a"));
		await act(cdp, `document.getElementById("to-a").click()`, "0");
		await cdp.evaluate(`document.getElementById("to-b").scrollIntoView({ block: "center" })`);
		const inA = await act<Seen>(cdp, "", state("to-b"));
		await act(cdp, `document.getElementById("to-b").click()`, "0");
		const backToA = await act(cdp, "history.back()", state("to-b"));
		const backToOverview = await act(cdp, "history.back()", state("to-a"));
		// Forward opens A as the reader left it, its link to B focused; opened fresh from the overview, A starts at its top.
		const forward = await act(cdp, "history.forward()", state("to-b"));
		await act(cdp, "history.back()", "0");
		const fresh = await act(
			cdp,
			`document.getElementById("to-a").click()`,
			`({ y: scrollY, focused: document.activeElement?.textContent })`,
		);
		return { overview, inA, backToA, backToOverview, forward, fresh };
	});
	expect(seen.backToA).toEqual({ ...seen.inA, focused: "to-b" });
	expect(seen.backToOverview).toEqual({ ...seen.overview, focused: "to-a" });
	expect(seen.forward).toEqual({ ...seen.inA, focused: "to-b" });
	expect(seen.fresh).toEqual({ y: 0, focused: "A" });
}, 30_000);

const RECORDS = `export const plan = {
	data: [{ id: "A", task: "Survey", owner: "North" }, { id: "B", task: "Casting", owner: "South" }],
	idField: "id",
	fields: { id: { label: "Id", kind: "text" }, task: { label: "Task", kind: "text" }, owner: { label: "Owner", kind: "text" } },
	columns: ["id", "task", "owner"],
	facets: ["owner"],
};`;

/** Folds two deep in the overview, a second tab, a View and beside a Records block, each reached by a link in the first section. */
const FOLDED = (navigation: string) => `---
navigation: ${navigation}
---
import { Records, View } from "kit";

${RECORDS}

# Pump station

## Links

[One owner](#plan?f.owner=South), [the seal](#seal), [the note](#note), [the crew](#crew?f.owner=North)

${"Words in the reading column. ".repeat(250)}

## Work

${"Words in the reading column. ".repeat(250)}

<details>
<summary>The plan</summary>

<Records id="plan" {...plan} />

</details>

<details>
<summary>Parts</summary>
<details>
<summary>Seals</summary>
<p id="seal">The shaft seal.</p>
</details>
</details>

${"Words in the reading column. ".repeat(250)}

<View name="motor" back="Pump station">

# Motor

${"Words in the reading column. ".repeat(250)}

<details>
<summary>Notes</summary>
<p id="note">The winding note.</p>

<Records id="crew" {...plan} />

</details>

${"Words in the reading column. ".repeat(250)}

</View>
`;

test("Back before the page paints a Records link's filter leaves the list as the page opened it", async () => {
	const output = await packedMdx(dir, "records-back", FOLDED("plain"));
	await inPage(output, async (cdp) => {
		// The frame after the filter's render falls between Back's new address and its hashchange.
		await cdp.evaluate(
			`new Promise((done) => {
				const frames = [], later = setTimeout;
				window.requestAnimationFrame = (fn) => frames.push(fn);
				navigation.addEventListener("currententrychange", (event) => {
					if (event.navigationType !== "traverse") return;
					window.setTimeout = (fn) => fn();
					for (const fn of frames.splice(0)) fn(performance.now());
					window.setTimeout = later;
				});
				const pressed = () => document.querySelector("#plan .facets button[aria-pressed=true]");
				new MutationObserver((_, seen) => {
					if (!pressed()) return;
					seen.disconnect();
					addEventListener("hashchange", () => later(done, 100), { once: true });
					history.back();
				}).observe(document.getElementById("plan"), { attributes: true, childList: true, subtree: true });
				document.querySelector('a[href^="#plan?"]').click();
			})`,
			true,
		);
		expect(
			await cdp.evaluate(
				`[location.hash, document.querySelectorAll("#plan .facets button[aria-pressed=true]").length]`,
			),
		).toEqual(["", 0]);
	});
});

for (const navigation of ["plain", "tabs"]) {
	test(`a link into closed folds opens them and scrolls to it, in a Records state, another view and another tab (${navigation}, #243)`, async () => {
		const output = await packedMdx(dir, `folded-${navigation}`, FOLDED(navigation));
		const at = (id: string) =>
			`(() => { const el = document.getElementById("${id}"), top = el.getBoundingClientRect().top; return el.getClientRects().length > 0 && !el.closest("details:not([open])") && top >= -1 && top < innerHeight / 3; })()`;
		const follow = (href: string) => `document.querySelector('a[href="${href}"]').click()`;
		const owner = (id: string) =>
			`document.querySelector("#${id} .facets button[aria-pressed=true]")?.textContent.slice(0, 5)`;
		await inPage(output, async (cdp) => {
			for (const [href, id] of [
				["#plan?f.owner=South", "plan"],
				["#seal", "seal"],
				["#note", "note"],
				["#crew?f.owner=North", "crew"],
			] as const) {
				await cdp.evaluate(follow(href));
				expect([href, await until(cdp, at(id))]).toEqual([href, true]);
				expect(
					await cdp.evaluate(`document.querySelector(".view.active")?.dataset.view ?? ""`),
				).toBe(id === "note" || id === "crew" ? "motor" : "");
				await cdp.evaluate(
					`new Promise((done) => { addEventListener("hashchange", () => done(true), { once: true }); history.back(); })`,
					true,
				);
				await act(cdp, "", "0");
				expect(await until(cdp, `!document.querySelector(".view.active")`)).toBe(true);
			}
			expect(await cdp.evaluate(`[${owner("plan")}, ${owner("crew")}]`)).toEqual([null, "North"]);
			// Followed again with the fold closed since: the hash does not change, so no hashchange fires.
			await cdp.evaluate(follow("#plan?f.owner=South"));
			expect(await until(cdp, at("plan"))).toBe(true);
			await cdp.evaluate(
				`document.querySelector("#plan").closest("details").open = false; scrollTo(0, 0)`,
			);
			await act(cdp, follow("#plan?f.owner=South"), "0");
			expect(await cdp.evaluate(at("plan"))).toBe(true);
		});
		for (const [hash, id] of [
			["#plan?f.owner=South", "plan"],
			["#note", "note"],
		] as const) {
			await inPage(`${output}${hash}`, async (cdp) => {
				expect([hash, await until(cdp, at(id))]).toEqual([hash, true]);
			});
		}
	}, 30_000);
}

const STEPPED = `---
navigation: sidebar
---
import { Stepper } from "kit";

# Pump

## Bleeding

[the bleed](#bleed), [the valve](#valve), [the pump](#pump), [the drain](#drain)

${"Words in the reading column. ".repeat(250)}

<Stepper start={1} captions={["Start.", "Bleed.", "Close.", <span id="drain">Drain.</span>]} refs={["", "", "valve"]}>
<p id="pump" data-step="1 3">The pump.</p>
<p id="bleed" data-step="2">The bleed.</p>
<p id="valve" data-ref="valve">The valve.</p>
</Stepper>
`;

test("a link into a stepper goes to the step that shows its target, and stays on a step that has it", async () => {
	await inPage(await packedMdx(dir, "stepped", STEPPED), async (cdp) => {
		const at = `[document.querySelector("[data-stepper] output").textContent, document.activeElement.id]`;
		for (const [id, count] of [
			["bleed", "2 / 4"],
			["valve", "3 / 4"],
			["pump", "3 / 4"],
			["drain", "4 / 4"],
			["pump", "1 / 4"],
		] as const) {
			await act(cdp, `document.querySelector('a[href="#${id}"]').click()`, "0");
			expect(await cdp.evaluate(at)).toEqual([count, id]);
			expect(
				await cdp.evaluate(
					`document.getElementById("${id}").getBoundingClientRect().bottom <= innerHeight`,
				),
			).toBe(true);
		}
	});
}, 30_000);
