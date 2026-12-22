import { afterAll, expect, test } from "bun:test";
import {
	DESKTOP,
	inPage,
	kitScriptsIn,
	packAndCheck,
	packAndRun,
	packedMdx,
	packMdx,
	pageAssertion,
	pageContract,
	runPacked,
	SETTLED,
	scratch,
	until,
} from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const HEAD = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="kit:theme.css"></head><body>`;

/** People link to their own items in their own order; the overview links people with a generic "Open" and every item by name. */
const NESTED = (
	script: string,
) => `${HEAD}<main class="page"><div data-overview><h1>Nested views</h1>
<section><h2>People</h2><p><a href="#p/a">Open</a> <a href="#p/b">Open</a></p></section>
<section><h2>Items</h2><p><a href="#i/1">One</a> <a href="#i/2">Two</a> <a href="#i/3">Three</a> <a href="#i/4">Four</a></p></section>
</div>
<section class="view" data-view="p"><div class="view-head"><a class="back" href="#">Home</a><h1></h1></div><p class="mine"></p></section>
<section class="view" data-view="i"><div class="view-head"><a class="back" href="#">Home</a><h1></h1></div></section></main>
<script src="kit:views.js"></script>
<script>
Views.on("p", (el, p) => {
	el.querySelector("h1").textContent = "Person " + p.toUpperCase();
	el.querySelector(".mine").innerHTML = p === "a" ? '<a href="#i/4">Four</a> <a href="#i/2">Two</a>' : "";
});
Views.on("i", (el, p) => { el.querySelector("h1").textContent = "Item " + p; });
// The navigation type, not a load count: check opens the page fresh at each width, and the reload contracts run at both.
const reloaded = () => performance.getEntriesByType("navigation")[0]?.type === "reload";
const texts = (selector) => [...document.querySelectorAll(selector)].map((el) => el.textContent).join("|");
const view = () => document.querySelector(".view.active");
const sibs = (rel) => view().querySelector(".sibs [rel=" + rel + "]")?.getAttribute("href") ?? "none";
const count = () => view().querySelector(".sibs .count")?.textContent;
const sub = (n) => texts(".toc #toc-list > li:nth-child(" + n + ") ol a");
${script}
</script></body></html>`;

const contract = (name: string, body: string) => pageAssertion("nav contract", name, body);

test("the trail and previous/next follow the view the reader came from, and survive a reload", async () => {
	const script = `
${contract("a page with views inside views has a rail of its sections", `location.hash || (document.documentElement.classList.contains("has-toc") && texts("#toc-list > li > a") === "Home|People|Items")`)}
${contract("after a reload the trail names each step, a generic link text giving way to the view's heading", `!reloaded() || texts(".view.active .crumbs li") === "Home|Person A|Four"`)}
${contract("the view's own .back link stays, as the first crumb", `!location.hash || (view().querySelectorAll(".back").length === 1 && view().querySelector(".crumbs li:first-child > .back"))`)}
${contract("after a reload previous/next walks the items of the person it was opened from", `!reloaded() || (sibs("prev") === "none" && sibs("next") === "#i/2" && count() === "1 / 2")`)}
${contract("after a reload the rail lists the trail's siblings and marks the open view", `!reloaded() || (sub(2) === "Person A|b" && sub(3) === "Four|Two" && document.querySelector('.toc [aria-current="page"]')?.textContent === "Four")`)}`;
	await packAndCheck(dir, "trail", NESTED(script), "nav contract", [
		"--view",
		"none",
		"--do",
		"click:a[href='#p/a']",
		"--do",
		"click:a[href='#i/4']",
		"--do",
		"reload",
	]);
}, 60_000);

test("a view opened fresh walks every view of its kind in page order", async () => {
	const script = contract(
		"a fresh item has the overview as its only parent and all four items as siblings",
		`location.hash !== "#i/4" || (texts(".view.active .crumbs li") === "Home|Four" && sibs("prev") === "#i/3" && sibs("next") === "none" && count() === "4 / 4")`,
	);
	await packAndCheck(dir, "fresh", NESTED(script), "nav contract", ["--view", "i/4"]);
}, 60_000);

/** Hashes written raw, with non-ASCII letters and spaces, which location.hash reports percent-encoded. Nivž links two items. */
const RAW_HASHES = `${HEAD}<main class="page"><div data-overview><h1>Names</h1>
<section><h2>People</h2><a href="#person/Nivž">Nivž</a> <a href="#person/Ana Marija">Ana Marija</a></section>
<section><h2>Items</h2><a href="#item/my item">My item</a> <a href="#item/Čaj">Čaj</a> <a href="#item/third one">Third</a></section></div>
<section class="view" data-view="person"><div class="view-head"><a class="back" href="#">Home</a><h1></h1></div><p class="mine"></p></section>
<section class="view" data-view="item"><div class="view-head"><a class="back" href="#">Home</a><h1></h1></div></section></main>
<script src="kit:views.js"></script>
<script>
Views.on("person", (el, p) => {
	el.querySelector("h1").textContent = p;
	el.querySelector(".mine").innerHTML = p === "Nivž" ? '<a href="#item/Čaj">Čaj</a> <a href="#item/my item">My item</a>' : "";
});
Views.on("item", (el, p) => { el.querySelector("h1").textContent = p; });
const texts = (selector) => [...document.querySelectorAll(selector)].map((el) => el.textContent).join("|");
const sibs = (rel) => decodeURIComponent(document.querySelector(".view.active .sibs [rel=" + rel + "]")?.getAttribute("href") ?? "none");
const count = () => document.querySelector(".view.active .sibs .count")?.textContent;
const railCurrent = () => document.querySelector('.toc [aria-current="page"]')?.textContent;
const at = () => decodeURIComponent(location.hash);
const journey = () => texts(".view.active .crumbs li") === "Home|Nivž|My item" && count() === "2 / 2" && sibs("prev") === "#item/Čaj" && sibs("next") === "none" && railCurrent() === "My item";
const reloaded = () => performance.getEntriesByType("navigation")[0]?.type === "reload";
// Load-time contracts: a load on a hash that is not a reload is a view check opened fresh.
const fresh = () => !reloaded() && location.hash !== "";
${contract("a person opened fresh by a raw Unicode hash walks every person", `!fresh() || at() !== "#person/Nivž" || (texts(".view.active .crumbs li") === "Home|Nivž" && count() === "1 / 2" && sibs("next") === "#person/Ana Marija" && railCurrent() === "Nivž")`)}
${contract("an item opened fresh by a hash with a space walks every item", `!fresh() || at() !== "#item/my item" || (texts(".view.active .crumbs li") === "Home|My item" && count() === "1 / 3" && sibs("next") === "#item/Čaj" && railCurrent() === "My item")`)}
${contract("after a reload the item opened from Nivž walks Nivž's items", "!reloaded() || journey()")}
addEventListener("hashchange", () => setTimeout(() => {
	if (at() === "#item/my item" && !journey()) throw new Error("nav contract: the item opened from Nivž walks Nivž's items");
}, 100));
</script></body></html>`;

test("hashes with Unicode letters and spaces keep previous/next and the rail, fresh, through a person and after a reload", async () => {
	await packAndCheck(dir, "raw", RAW_HASHES, "nav contract", [
		"--view",
		"person/Nivž",
		"--view",
		"item/my item",
		"--do",
		"click:a[href='#person/Nivž']",
		"--do",
		"click:.view.active a[href='#item/my item']",
		"--do",
		"reload",
	]);
}, 60_000);

/** Every link text is generic, so labels come from headings; the item handler is registered after startup and draws two folds. */
const LATE = `${HEAD}<main class="page"><div data-overview><h1>Late</h1>
<section><h2>People</h2><a href="#p/a">Open</a> <a href="#p/b">Open</a></section>
<section><h2>Items</h2><a href="#i/1">Open</a> <a href="#i/2">Open</a> <a href="#i/3">Open</a></section></div>
<section class="view" data-view="p"><div class="view-head"><a class="back" href="#">Home</a><h1></h1></div><p class="mine"></p></section>
<section class="view" data-view="i"><div class="view-head"><a class="back" href="#">Home</a><h1></h1></div><div class="folds"></div></section></main>
<script src="kit:views.js"></script>
<script>
Views.on("p", (el, p) => {
	el.querySelector("h1").textContent = "Person " + p.toUpperCase();
	el.querySelector(".mine").innerHTML = p === "a" ? '<a href="#i/3">Open</a> <a href="#i/1">Open</a>' : "";
});
addEventListener("DOMContentLoaded", () => setTimeout(() => Views.on("i", (el, p) => {
	el.querySelector("h1").textContent = "Item " + p;
	el.querySelector(".folds").innerHTML = "<details><summary>A</summary>a</details><details><summary>B</summary>b</details>";
}), 50));
const texts = (selector) => [...document.querySelectorAll(selector)].map((el) => el.textContent).join("|");
const expandAll = () => document.querySelector(".view.active > .fold-all")?.textContent === "Expand all";
const reloaded = () => performance.getEntriesByType("navigation")[0]?.type === "reload";
${contract("a view whose handler registers late is named by the heading it draws and gets Expand all", `reloaded() || location.hash !== "#i/3" || (texts(".view.active .crumbs li") === "Home|Item 3" && expandAll())`)}
${contract("after a reload with a late handler the item keeps the person's items and gets Expand all", `!reloaded() || (texts(".view.active .crumbs li") === "Home|Person A|Item 3" && document.querySelector(".view.active .sibs .count")?.textContent === "1 / 2" && expandAll())`)}
</script></body></html>`;

test("a handler registered after startup gets the navigation and Expand all, without losing the trail", async () => {
	await packAndCheck(dir, "late", LATE, "nav contract", [
		"--view",
		"i/3",
		"--do",
		"click:a[href='#p/a']",
		"--do",
		"click:.view.active a[href='#i/3']",
		"--do",
		"reload",
	]);
}, 60_000);

/** A page that writes its own history.state on every entry it shows, before the kit's navigation runs for that entry. */
const OWN_STATE = (value: string) => `${HEAD}<main class="page"><div data-overview><h1>State</h1>
<section><h2>Views</h2><a href="#v/a">A</a> <a href="#v/b">B</a></section></div>
<section class="view" data-view="v"><a class="back" href="#">Home</a><h1>V</h1><a id="next" href="#v/b">B</a></section></main>
<script src="kit:views.js"></script>
<script>
const value = ${value};
const write = () => { if (history.state === null) history.replaceState(value, ""); };
write();
Views.on("v", write);
const kept = () => typeof history.state === typeof value && Array.isArray(history.state) === Array.isArray(value) && JSON.stringify(history.state) === JSON.stringify(value);
const expectKept = (when) => setTimeout(() => {
	if (!kept()) throw new Error("nav contract: the page's own state survives " + when + ", read back as " + JSON.stringify(history.state));
}, 300);
expectKept(performance.getEntriesByType("navigation")[0]?.type === "reload" ? "a reload" : "startup");
addEventListener("hashchange", () => expectKept("navigation"));
</script></body></html>`;

for (const [kind, value] of [
	["a number", "7"],
	["a string", '"page-token"'],
	["an array", '["a", 2]'],
	["an object", '{ "filter": "coal" }'],
] as const) {
	test(`a page's own history.state, ${kind}, reads back as written through startup, navigation and reload`, async () => {
		await packAndCheck(dir, `state-${kind.split(" ")[1]}`, OWN_STATE(value), "nav contract", [
			"--view",
			"none",
			"--do",
			"click:a[href='#v/a']",
			"--do",
			"click:#next",
			"--do",
			"reload",
		]);
	}, 30_000);
}

test("a section id the rail adds is unique among the page's ids and view names", async () => {
	// Neither heading gives a usable slug ("→" has none, "b" is a view name), and section-1 and section-2 are taken.
	const page = `${HEAD}<main class="page"><div data-overview><h1>Ids</h1><p id="section-1">taken</p>
<section><h2>→</h2><a href="#a/1">A</a></section><section><h2>b</h2><a href="#b/1">B</a></section></div>
<section class="view" data-view="a"><h1>A</h1></section><section class="view" data-view="b"><h1>B</h1></section>
<section class="view" data-view="section-2"><h1>S</h1></section></main>
<script src="kit:views.js"></script>
<script>
const names = [...document.querySelectorAll("[data-view]")].map((v) => v.dataset.view);
const unique = (s) => s.id && !names.includes(s.id) && document.querySelectorAll("#" + CSS.escape(s.id)).length === 1;
${pageContract({ "every overview section has an id of its own": `[...document.querySelectorAll("[data-overview] > section")].every(unique)` })}
</script></body></html>`;
	expect(await packAndRun(dir, "ids", page)).toEqual([]);
}, 30_000);

test("a page with one kind of view has no rail", async () => {
	const page = `${HEAD}<main class="page"><div data-overview><h1>One view</h1><section><h2>Fixes</h2><a href="#f/a">A</a> <a href="#f/b">B</a></section></div>
<section class="view" data-view="f"><a class="back" href="#">All fixes</a><h1>Fix</h1></section></main>
<script src="kit:views.js"></script>
<script>${pageContract({ "no rail and no rail-side width": `!document.querySelector(".toc") && !document.documentElement.classList.contains("has-toc")` })}</script></body></html>`;
	expect(await packAndRun(dir, "single", page)).toEqual([]);
}, 30_000);

/** 1024 leaves the page box no margin beside the rail, 1440 under 5rem, 1600 a little more, 1920 room for 88rem; then a phone. */
const RAIL_WIDTHS = [1024, 1440, 1600, 1920, 390].map((width) => ({
	width,
	height: 900,
	mobile: width < 600,
}));

for (const direction of ["ltr", "rtl"]) {
	test(`.wide beside the rail grows equally to both sides of the column, clear of the rail, with its Expand all (${direction})`, async () => {
		const page = `${HEAD.replace("<html>", `<html dir="${direction}">`)}<main class="page"><div data-overview><h1>Records</h1>
<section><h2>People</h2><p id="prose">${"Words in the reading column. ".repeat(20)}</p><a href="#p/a">A</a></section>
<section id="records"><h2>Items</h2><div class="wide" id="wide"><details><summary>A</summary><p>a</p></details><details><summary>B</summary><p>b</p></details></div><a href="#i/1">One</a>
<div class="beside"><div id="beside-text"><p>Text linked to the figure.</p></div><figure class="fig" id="beside-figure"><svg viewBox="0 0 360 200"></svg></figure></div></section></div>
<section class="view" data-view="p"><a class="back" href="#">Home</a><h1>Person</h1></section>
<section class="view" data-view="i"><a class="back" href="#">Home</a><h1>Item</h1></section></main>
<script src="kit:views.js"></script>
<script>
const rtl = document.dir === "rtl";
const box = (id) => document.getElementById(id).getBoundingClientRect();
const column = () => document.getElementById("records").getBoundingClientRect();
const rail = () => document.querySelector(".toc").getBoundingClientRect();
const railShown = () => (rtl ? rail().left > column().right : rail().right < column().left);
// How far .wide reaches past the column on its left and on its right, and its distance from the rail.
const growth = () => [column().left - box("wide").left, box("wide").right - column().right];
const railGap = () => Math.max(box("wide").left - rail().right, rail().left - box("wide").right);
const end = (el) => (rtl ? -el.getBoundingClientRect().left : el.getBoundingClientRect().right);
const start = (el) => (rtl ? -el.getBoundingClientRect().right : el.getBoundingClientRect().left);
const one = (id) => document.getElementById(id);
${pageContract({
	".beside's text starts with the column and its figure ends with .wide": `Math.abs(start(one("beside-text")) - start(one("records"))) < 1 && Math.abs(end(one("beside-figure")) - end(one("wide"))) < 1`,
	"the rail shows beside the column on a wide screen": `innerWidth < 1024 || railShown()`,
	".wide grows as far to one side of the column as to the other": `Math.abs(growth()[0] - growth()[1]) < 1`,
	"where the page box has 5rem of margin or more, .wide grows into it": `innerWidth < 1600 || growth()[0] > 79`,
	"with less room it keeps the column's edges": `innerWidth >= 1600 || Math.abs(growth()[0]) < 1`,
	"with room on both sides, .wide is 88rem": `innerWidth < 1900 || Math.abs(box("wide").width - 88 * 16) < 1`,
	"short of that, .wide stops at the rail's 2.5rem gap and never comes closer": `innerWidth < 1024 || (railGap() > 39 && (innerWidth !== 1600 || railGap() < 41))`,
	".wide stays inside the window's 2rem gutter": `innerWidth < 1024 || (box("wide").left >= 31 && box("wide").right <= innerWidth - 31)`,
	"on a phone, .wide is the column": `innerWidth >= 1024 || Math.abs(growth()[0]) + Math.abs(growth()[1]) < 1`,
	"Expand all over .wide ends with it": `Math.abs(end(document.querySelector(".fold-all")) - end(document.getElementById("wide"))) < 1`,
	"prose keeps its column": `box("prose").left >= column().left - 1 && box("prose").right <= column().right + 1`,
	"nothing scrolls sideways": `document.documentElement.scrollWidth <= document.documentElement.clientWidth`,
})}</script></body></html>`;
		expect(await packAndRun(dir, `wide-${direction}`, page, { widths: RAIL_WIDTHS })).toEqual([]);
	}, 30_000);
}

/** A page of one full-width block (width: "full"), with views for a rail or without. */
const fullPage = (views: boolean) => `${HEAD}<main class="page"><div data-overview><h1>Records</h1>
<section><h2>People</h2><p id="prose">${"Words in the reading column. ".repeat(20)}</p>${views ? '<a href="#p/a">A</a>' : ""}</section>
<section id="records"><h2>Items</h2><div class="wide" data-width="full" id="wide"><details><summary>A</summary><p>a</p></details><details><summary>B</summary><p>b</p></details></div>${views ? '<a href="#i/1">One</a>' : ""}</section></div>
${views ? '<section class="view" data-view="p"><a class="back" href="#">Home</a><h1>Person</h1></section><section class="view" data-view="i"><a class="back" href="#">Home</a><h1>Item</h1></section>' : ""}</main>
<script src="kit:views.js"></script>
<script>
const box = (id) => document.getElementById(id).getBoundingClientRect();
const column = () => document.getElementById("records").getBoundingClientRect();
const rail = () => document.querySelector(".toc")?.getBoundingClientRect();
const growth = () => [column().left - box("wide").left, box("wide").right - column().right];
${pageContract({
	"a full block ends at the window's 2rem gutter on both sides, or the rail's gap on the left": `innerWidth < 1100 || (Math.abs(box("wide").right - (innerWidth - 32)) < 1 && (!rail() || Math.abs(box("wide").left - rail().right - 40) < 1) && (rail() || Math.abs(box("wide").left - 32) < 1))`,
	"it grows as far to one side of the column as to the other": `!rail() || Math.abs(growth()[0] - growth()[1]) < 1`,
	"on a phone it is the column": `innerWidth >= 600 || Math.abs(growth()[0]) + Math.abs(growth()[1]) < 1`,
	"prose keeps its column": `box("prose").left >= column().left - 1 && box("prose").right <= column().right + 1`,
	"nothing scrolls sideways": `document.documentElement.scrollWidth <= document.documentElement.clientWidth`,
})}</script></body></html>`;

for (const views of [true, false]) {
	test(`width "full" reaches the window's gutters ${views ? "beside the rail, centred on the column" : "without a rail"}`, async () => {
		expect(
			await packAndRun(dir, `full-${views}`, fullPage(views), { widths: RAIL_WIDTHS }),
		).toEqual([]);
	}, 30_000);
}

test("a section with two folds gets Expand all, which follows the folds the reader toggles", async () => {
	const page = `${HEAD}<main class="page"><div data-overview><h1>Folds</h1>
<section id="two"><h2>Two</h2><div><details><summary>A</summary><p>a</p></details><details><summary>B</summary><p>b</p></details></div></section>
<section id="one"><h2>One</h2><details><summary>C</summary><p>c</p></details></section></div></main>
<script src="kit:views.js"></script>
<script>
const button = () => document.querySelector("#two > .fold-all");
const folds = () => [...document.querySelectorAll("#two details")];
${contract("one button before the block holding the first fold, none for a single fold", `button()?.nextElementSibling === folds()[0].parentElement && button().textContent === "Expand all" && !document.querySelector("#one .fold-all")`)}
const queue = [
	["Expand all opens every fold of its section", () => folds().every((d) => d.open) && button().textContent === "Collapse all" && button().getAttribute("aria-expanded") === "true"],
	["closing one fold by hand turns it back into Expand all", () => !folds()[0].open && button().textContent === "Expand all"],
];
document.addEventListener("click", () => {
	const [name, ok] = queue.shift() ?? [];
	setTimeout(() => { if (ok && !ok()) throw new Error("nav contract: " + name); }, 100);
});
</script></body></html>`;
	await packAndCheck(dir, "folds", page, "nav contract", [
		"--view",
		"none",
		"--do",
		"click:#two > .fold-all",
		"--do",
		"click:#two summary",
	]);
}, 30_000);

test("data-nav names a section in the rail; rail entries and crumbs wrap; crumbs and previous/next keep the link texts", async () => {
	const long =
		"The second option costs less in the first year but more by the third, once the licence renews at the list price and the support contract that came free with the first year starts to be billed";
	const page = `${HEAD}<main class="page"><div data-overview><h1>Rail</h1>
<section data-nav="Price"><h2 data-nav="Ignored">${long}</h2><a href="#i/1">One</a> <a href="#i/2">Two, a view whose link text is long enough to need a second line</a></section>
<section><h2>${long}</h2><a href="#p/a">Ana</a></section>
<section class="band"><h2 data-nav="Timeline">The work finishes in June</h2><p>Schedule</p></section></div>
<section class="view" data-view="i"><a class="back" href="#">Home</a><h1>Item</h1></section>
<section class="view" data-view="p"><a class="back" href="#">Home</a><h1>Person</h1></section></main>
<script src="kit:views.js"></script>
<script>
const texts = (selector) => [...document.querySelectorAll(selector)].map((el) => el.textContent).join("|");
const whole = (el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
const lines = (el) => {
	const style = getComputedStyle(el);
	return Math.round((el.clientHeight - parseFloat(style.paddingBlockStart) - parseFloat(style.paddingBlockEnd)) / parseFloat(style.lineHeight));
};
const shown = (go) => new Promise((done) => { addEventListener("hashchange", () => requestAnimationFrame(done), { once: true }); go(); });
${SETTLED}
var contract = settled.then(async () => {
	const failures = [];
	const expect = (ok, name) => { if (!ok) failures.push(name); };
	expect(texts("#toc-list > li > a") === "Home|Price|${long}|Timeline", "the rail uses section data-nav, then heading data-nav, then heading text");
	// The phone's Contents disclosure opens; on a wide screen the rail is already shown.
	document.querySelector(".toc-toggle").click();
	expect(lines(document.querySelectorAll("#toc-list > li > a")[2]) > 2, "a long heading wraps in the rail instead of being cut to two lines");
	expect([...document.querySelectorAll("#toc-list a")].every((a) => a.checkVisibility() && whole(a)), "the phone disclosure lists the same entries, uncut");
	await shown(() => { location.hash = "#i/2"; });
	expect(texts(".view.active .crumbs li") === "Home|Two, a view whose link text is long enough to need a second line" && document.querySelector(".view.active .sibs [rel=prev]")?.textContent === "One", "crumbs and previous/next keep the link texts");
	expect([...document.querySelectorAll(".view.active .trail :is(a, span)")].every(whole), "crumbs and previous/next wrap instead of being cut");
	return failures;
});
</script></body></html>`;
	expect(await packAndRun(dir, "data-nav", page)).toEqual([]);
}, 30_000);

test("aria-label names multi-cell links before tree cells or generic-text fallback", async () => {
	const page = `${HEAD}<main class="page"><div data-overview><h1>Labels</h1>
<section><h2>Items</h2>
<a href="#i/1" aria-label="Open"><span>One</span><span>1,234.50</span></a>
<div class="tree"><a href="#i/2" aria-label="Open"><span>Two</span><span>70 h</span></a>
<a href="#i/3"><span>Three</span><span>24 h</span></a></div></section></div>
<section class="view" data-view="i"><a class="back" href="#">Home</a><h1>Item heading</h1></section></main>
<script src="kit:views.js"></script><script>
${pageContract({
	"explicit labels override row text and remain names even when shared": `document.querySelector(".view.active .crumbs li:last-child")?.textContent === "Open" && document.querySelector(".view.active .sibs [rel=prev]")?.textContent === "Open"`,
	"an unlabelled tree link still uses only its first cell": `document.querySelector(".view.active .sibs [rel=next]")?.textContent === "Three"`,
})}
</script></body></html>`;
	expect(await packAndRun(dir, "link-labels", page, { steps: ["click:a[href='#i/2']"] })).toEqual(
		[],
	);
}, 30_000);

/** A long page with no views: five sections of several screens each, the first `named` of them with a data-nav label. */
const LONG = (named: number, end = "", front = "") => `${front}# A long page

The lede.

${["Cause", "Fix", "Cost", "Risks", "Plan"]
	.map(
		(
			name,
			i,
		) => `${i < named ? `<h2 data-nav="${name}">` : "## "}The ${name.toLowerCase()}, as its answer${i < named ? "</h2>" : ""}

${"Words in the reading column. ".repeat(150)}
`,
	)
	.join("\n")}
${end}`;

test("a long page without views gets the contents rail when its frontmatter asks, the current section following the scroll", async () => {
	const contract = `const texts = (selector) => [...document.querySelectorAll(selector)].map((el) => el.textContent).join("|");
const current = () => document.querySelector('.toc [aria-current="location"]')?.textContent;
const frames = () => new Promise(requestAnimationFrame).then(() => new Promise((done) => setTimeout(done, 50))).then(() => new Promise(requestAnimationFrame));
${SETTLED}
var contract = settled.then(async () => {
	const failures = [];
	const expect = (ok, name) => ok || failures.push(name);
	expect(document.documentElement.classList.contains("has-toc"), "the page takes its rail-side width");
	expect(texts("#toc-list > li > a") === "Overview|Cause|Fix|Cost|Risks|The plan, as its answer", "the rail: " + texts("#toc-list > li > a"));
	const sections = document.querySelectorAll("[data-overview] > section");
	for (const [i, name] of [[2, "Cost"], [3, "Risks"]]) {
		sections[i].scrollIntoView();
		await frames();
		expect(current() === name, "scrolled to " + name + ", it is current: " + current());
	}
	scrollTo(0, 0);
	await frames();
	return failures;
});`;
	const output = await packedMdx(
		dir,
		"long",
		LONG(4, '<script src="contract.js"></script>', "---\ncontents: true\n---\n\n"),
		{ "contract.js": contract },
	);
	expect(kitScriptsIn(output)).toContain("views");
	expect(await runPacked(output)).toEqual([]);
}, 30_000);

/** A page of two chapters (##), each with three topics (###), and a closing section with none; every block a screen or more. */
const CHAPTERS = (front: string, end = "") => `${front}# A course

The lede.

${["One", "Two"]
	.map(
		(chapter) => `## Chapter ${chapter.toLowerCase()}

${"Words. ".repeat(200)}

${["a", "b", "c"]
	.map(
		(t, i) =>
			`${i === 1 ? `<h3 data-nav="${chapter} ${t}">The long ${chapter} ${t} heading</h3>` : `### ${chapter} ${t}`}\n\n${"Words. ".repeat(250)}\n`,
	)
	.join("\n")}`,
	)
	.join("\n")}

## Formula sheet

${"Words. ".repeat(250)}

${end}`;

test("a chapter's ### topics are indented under it in the rail, and the current topic and its chapter follow the scroll, the rail keeping them in sight", async () => {
	const contract = `const texts = (selector) => [...document.querySelectorAll(selector)].map((el) => el.textContent).join("|");
const current = () => document.querySelector('.toc [aria-current="location"]')?.textContent;
const holding = () => texts(".toc .holds-current");
const frames = () => new Promise(requestAnimationFrame).then(() => new Promise((done) => setTimeout(done, 50))).then(() => new Promise(requestAnimationFrame));
${SETTLED}
var contract = settled.then(async () => {
	const failures = [];
	const expect = (ok, name) => ok || failures.push(name);
	expect(texts("#toc-list > li > a") === "Overview|Chapter one|Chapter two|Formula sheet", "groups: " + texts("#toc-list > li > a"));
	expect(texts("#toc-list > li:nth-child(3) > ol.topics a") === "Two a|Two b|Two c", "topics: " + texts("#toc-list > li:nth-child(3) > ol.topics a"));
	const topic = document.querySelectorAll("[data-overview] h3")[1];
	expect(topic.id && document.querySelector('.toc a[href="#' + topic.id + '"]'), "a topic gets an id its entry links to");
	const nav = document.querySelector(".toc");
	const inSight = (a) => { const r = a.getBoundingClientRect(), n = nav.getBoundingClientRect(); return r.top >= n.top && r.bottom <= n.bottom; };
	const at = (el) => { scrollTo(0, scrollY + el.getBoundingClientRect().top - 10); return frames(); };
	const sections = document.querySelectorAll("[data-overview] > section");
	await at(sections[1]);
	expect(current() === "Chapter two" && holding() === "", "at a chapter's start it is current: " + current() + " / " + holding());
	await at(sections[1].querySelectorAll("h3")[1]);
	expect(current() === "Two b" && holding() === "Chapter two", "at a topic, it is current and its chapter holds it: " + current() + " / " + holding());
	expect(document.querySelectorAll('.toc [aria-current="location"]').length === 1, "one current location");
	if (nav.scrollHeight > nav.clientHeight) {
		expect(inSight(document.querySelector('.toc [aria-current="location"]')), "the rail scrolled the current topic into sight");
	}
	await at(sections[2]);
	expect(current() === "Formula sheet" && holding() === "", "a section without topics: " + current() + " / " + holding());
	scrollTo(0, 0);
	await frames();
	return failures;
});`;
	const output = await packedMdx(
		dir,
		"chapters",
		CHAPTERS("---\ncontents: true\n---\n\n", '<script src="contract.js"></script>'),
		{ "contract.js": contract },
	);
	expect(await runPacked(output, { widths: [DESKTOP, { ...DESKTOP, height: 260 }] })).toEqual([]);
}, 30_000);

test("the rail marks the place a reader went to, keeps section ids for sections, and lists topics beside a figure", async () => {
	const words = (n: number) => "Words. ".repeat(n);
	const page = `---\ncontents: true\n---\n\n# A course\n\nThe lede.\n\n## Chapter\n\n${words(200)}\n\n### Examples\n\nShort.\n\n### Close one\n\nOne line.\n\n### Close two\n\n${words(300)}\n\n<div class="beside">\n\n### Beside topic\n\n${words(300)}\n\n</div>\n\n## Examples\n\n${words(300)}\n\n## End\n\n${words(300)}\n\n### Last\n\nOne line.\n\n<script src="contract.js"></script>\n`;
	const contract = `const texts = (selector) => [...document.querySelectorAll(selector)].map((el) => el.textContent).join("|");
const current = () => document.querySelector('.toc [aria-current="location"]')?.textContent;
const frames = () => new Promise(requestAnimationFrame).then(() => new Promise((done) => setTimeout(done, 50))).then(() => new Promise(requestAnimationFrame));
${SETTLED}
var contract = settled.then(async () => {
	const failures = [];
	const expect = (ok, name) => ok || failures.push(name);
	expect(document.querySelector('#toc-list > li > a[href="#examples"]')?.textContent === "Examples", "the section keeps its id: " + texts("#toc-list > li > a"));
	expect(texts("#toc-list > li:nth-child(2) > ol.topics a") === "Examples|Close one|Close two|Beside topic", "topics: " + texts("#toc-list > li:nth-child(2) > ol.topics a"));
	const go = (text) => { [...document.querySelectorAll(".toc a")].find((a) => a.textContent === text).click(); return frames(); };
	await go("Close one");
	expect(current() === "Close one", "a topic followed with the next one close below: " + current());
	await go("Last");
	expect(current() === "Last", "a topic at the page's end: " + current());
	scrollTo(0, 0);
	await frames();
	return failures;
});`;
	const output = await packedMdx(dir, "landing", page, { "contract.js": contract });
	expect(await runPacked(output)).toEqual([]);
}, 30_000);

test("on a page that fits the window, a followed topic is current; hidden and view-route headings are no topics; a literal % is no error", async () => {
	const page = `---\ncontents: true\n---\n\nimport { View } from "kit";\n\n# A course\n\nThe lede.\n\n## Chapter\n\nText.\n\n### First topic\n\nText.\n\n### Second topic\n\nText.\n\n<h3 hidden>Hidden topic</h3>\n\n<h3 id="v/item">Route topic</h3>\n\n[Open](#v)\n\n## Other\n\nText.\n\n<View name="v">\n\n## V\n\nText.\n\n</View>\n\n<script src="contract.js"></script>\n`;
	const contract = `const texts = (selector) => [...document.querySelectorAll(selector)].map((el) => el.textContent).join("|");
const current = () => document.querySelector('.toc [aria-current="location"]')?.textContent;
const frames = () => new Promise(requestAnimationFrame).then(() => new Promise((done) => setTimeout(done, 50))).then(() => new Promise(requestAnimationFrame));
${SETTLED}
var contract = settled.then(async () => {
	const failures = [];
	const expect = (ok, name) => ok || failures.push(name);
	const errors = [];
	addEventListener("error", (e) => errors.push(e.message));
	expect(texts(".toc ol.topics a") === "First topic|Second topic", "topics: " + texts(".toc ol.topics a"));
	[...document.querySelectorAll(".toc a")].find((a) => a.textContent === "Second topic").click();
	await frames();
	expect(current() === "Second topic", "a followed topic on a page that fits: " + current());
	location.hash = "100%";
	await frames();
	expect(errors.length === 0, "a literal %: " + errors.join("; "));
	history.replaceState(null, "", location.pathname);
	return failures;
});`;
	const output = await packedMdx(dir, "fits", page, { "contract.js": contract });
	expect(await runPacked(output)).toEqual([]);
}, 30_000);

test.each([
	{ target: "a link", short: false },
	{ target: "the empty space below the links", short: false },
	{ target: "a link", short: true },
])(
	"wheel over $target in the contents rail (short window: $short)",
	async ({ target, short }) => {
		const output = await packedMdx(
			dir,
			"wheel",
			LONG(4, "", "---\ncontents: true\nscheme: dark\n---\n\n"),
		);
		await inPage(
			output,
			async (cdp) => {
				const onLink = target === "a link";
				const point = await cdp.evaluate<{
					x: number;
					y: number;
					linkHit: boolean;
					overflows: boolean;
				}>(`(() => {
			const rail = document.querySelector('.toc');
			const link = rail.querySelector('a');
			const bounds = link.getBoundingClientRect();
			const x = Math.round(bounds.left + bounds.width / 2);
			const y = Math.round(${onLink} ? bounds.top + bounds.height / 2 : innerHeight - 40);
			return { x, y, linkHit: document.elementFromPoint(x, y) === link, overflows: rail.scrollHeight > rail.clientHeight };
		})()`);
				expect(point.linkHit).toBe(onLink);
				expect(point.overflows).toBe(short);
				const railScroll = "document.querySelector('.toc').scrollTop";
				expect(await cdp.evaluate(`[scrollY, ${railScroll}]`)).toEqual([0, 0]);
				await cdp.send("Input.dispatchMouseEvent", {
					type: "mouseWheel",
					x: point.x,
					y: point.y,
					deltaX: 0,
					deltaY: 32,
				});
				await until(cdp, `${short ? railScroll : "scrollY"} > 0`);
				const [pageY, railY] = await cdp.evaluate<[number, number]>(`[scrollY, ${railScroll}]`);
				expect(short ? railY : pageY).toBeGreaterThan(0);
				expect(short ? pageY : railY).toBe(0);
			},
			{ ...DESKTOP, height: short ? 180 : DESKTOP.height },
		);
	},
	30_000,
);

test("data-nav sections alone give no rail: pack brings no views.js for them, and views.js a fold brings draws none", async () => {
	expect(kitScriptsIn(await packedMdx(dir, "five", LONG(5)))).not.toContain("views");
	const output = await packedMdx(
		dir,
		"five-folds",
		LONG(
			5,
			'<details><summary>More</summary>More words.</details>\n\n<script src="contract.js"></script>',
		),
		{
			"contract.js": pageContract({
				"no rail and no rail-side width": `!document.querySelector(".toc") && !document.documentElement.classList.contains("has-toc")`,
			}),
		},
	);
	expect(kitScriptsIn(output)).toContain("views");
	expect(await runPacked(output)).toEqual([]);
}, 30_000);

test("contents takes true or false", async () => {
	const { result } = await packMdx(dir, "contents-bad", LONG(0, "", "---\ncontents: yes\n---\n\n"));
	expect(result.code).not.toBe(0);
	expect(result.stderr).toContain("contents must be true or false");
}, 30_000);

test("the contents rail reaches the window's top on a page with a Reply bar, which sits in the page's flow (#187)", async () => {
	const sections = ["Cause", "Fix", "Cost", "Risks", "Plan"]
		.map(
			(name) =>
				`<section><h2>${name}</h2><p>${"Words in the reading column. ".repeat(60)}</p></section>`,
		)
		.join("");
	const page = `${HEAD}<main class="page" data-asks-reply><div data-overview><h1>Rail and Reply</h1>${sections}
<p><a href="#p/a">A</a> <a href="#i/1">One</a></p>
<fieldset data-reply><legend>Which?</legend><div class="seg"><label><input type="radio" name="q" value="a" id="q-a"><span>A</span></label></div></fieldset></div>
<section class="view" data-view="p"><a class="back" href="#">Home</a><h1>Person</h1></section>
<section class="view" data-view="i"><a class="back" href="#">Home</a><h1>Item</h1></section></main>
<script src="kit:views.js"></script><script src="kit:keep.js"></script><script src="kit:reply.js"></script>
<script>
const rail = () => document.querySelector(".toc").getBoundingClientRect();
const links = () => [...document.querySelectorAll(".toc a")].filter((a) => a.checkVisibility());
const atTop = (el) => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.left + 4, r.top + 2)?.closest("a") === el; };
const inWindow = (r) => r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
${pageContract({
	"the Reply bar shows, in the page's flow": `document.querySelector(".reply-bar").checkVisibility() && getComputedStyle(document.querySelector(".reply-bar")).position === "static"`,
	"the rail starts at the window's top": `innerWidth < 1024 || rail().top === 0`,
	"on a phone the Contents disclosure is uncovered": `innerWidth >= 1024 || document.elementFromPoint(20, document.querySelector(".toc-toggle").getBoundingClientRect().top + 2)?.closest(".toc-toggle")`,
	"every rail entry is uncovered at its top edge": `innerWidth < 1024 || (links().length > 0 && links().every(atTop))`,
	"scrolled, the rail still starts at the window's top": `(scrollTo(0, 2000), innerWidth < 1024 || rail().top === 0)`,
	"scrolled, its shown entries stay uncovered": `innerWidth < 1024 || links().every(atTop)`,
})}</script></body></html>`;
	expect(await packAndRun(dir, "rail-reply", page, { widths: RAIL_WIDTHS })).toEqual([]);
}, 30_000);
