import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { inPage, packAndRun, packHtml, SETTLED, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

/** The prose term and diagram most tests use: the cache node is linked, the api node and the edge are not. */
const DIAGRAM = `<p id="prose">The <span id="term" data-ref="cache">cache</span> answers most reads.</p>
<pre class="mermaid">flowchart LR
  api --> cache</pre>`;

/**
 * A page of `body` with the kit `scripts`; its own `script` runs once the page has settled, with helpers to hover, click and read
 * what is lit, and every ref event recorded in `events`. reply brings keep in front of it, as pack writes them: reply.js reads
 * keep.js's `Keep`.
 */
const PAGE = (
	script: string,
	body = DIAGRAM,
	scripts = ["link"],
) => `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="kit:theme.css"></head><body><main>
${body}</main>
${scripts
	.flatMap((name) => (name === "reply" ? ["keep", name] : [name]))
	.map((name) => `<script src="kit:${name}.js"></script>`)
	.join("\n")}
<script>
${SETTLED}
const $ = (selector) => document.querySelector(selector);
const node = (ref) => $('svg [data-ref="' + ref + '"]');
const hover = (el) => el.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
const lit = () => [...document.querySelectorAll(".is-lit")].map((el) => el.id || el.dataset.ref).join();
const dimmed = () => $("svg").classList.contains("has-lit");
const inert = (el) => el.tabIndex < 0 && getComputedStyle(el).cursor !== "pointer";
const events = [];
document.addEventListener("ref", (e) => events.push(e.detail.refs.join()));
var contract = settled.then(async () => {
	const failures = [];
	const expect = (ok, name) => { if (!ok) failures.push(name); };
${script}
	return failures;
});
</script></body></html>`;

test("only a ref with a partner outside its own diagram lights, dims or takes focus", async () => {
	const script = `
	hover(node("api"));
	expect(lit() === "" && !dimmed(), "hovering a node nothing else shares lights and dims nothing");
	hover(node("L_api_cache_0"));
	expect(lit() === "" && !dimmed(), "an edge's parts in one diagram do not link each other");
	click(node("api"));
	expect(lit() === "", "a click on an unlinked node pins nothing");
	expect(inert(node("api")), "an unlinked node is neither focusable nor shows a pointer");
	expect(events.every((refs) => refs === ""), "no ref event names an unlinked ref");
	const box = () => JSON.stringify($("#term").getBoundingClientRect());
	const unlitBox = box();
	hover($("#term"));
	expect(lit() === "term,cache" && dimmed() && getComputedStyle(node("api")).opacity === "0.75", "the prose term lights its node and fades the rest a little");
	expect(getComputedStyle(node("cache")).color === getComputedStyle($("main")).color, "the lit node's text keeps its ink");
	expect(events.at(-1) === "cache", "the ref event names the linked ref");
	hover(node("cache"));
	expect(lit() === "term,cache" && dimmed() && getComputedStyle(node("api")).opacity === "0.75", "the linked node lights its term and fades the rest as the term does");
	const term = getComputedStyle($("#term"));
	for (const scheme of ["light", "dark"]) {
		document.documentElement.dataset.scheme = scheme;
		const stroke = getComputedStyle($('svg [data-ref="cache"] rect')).stroke;
		expect(term.boxShadow.startsWith(stroke) && term.textDecorationColor === stroke && term.textDecorationStyle === "solid", "the term's ring and solid underline match its node's accent outline in " + scheme);
	}
	expect(box() === unlitBox, "highlighting does not move or resize the term");
	expect($("#term").tabIndex === 0 && getComputedStyle($("#term")).cursor === "pointer", "a linked term is focusable and shows a pointer");
	hover($("main"));
	expect(lit() === "" && !dimmed() && term.boxShadow === "none" && term.textDecorationStyle === "dotted", "leaving the parts clears the highlight and restores the quiet link cue");`;
	expect(await packAndRun(dir, "partners", PAGE(script))).toEqual([]);
}, 30_000);

test("lighting a wrapped inline code term does not move its text", async () => {
	const body = `${DIAGRAM}
<p style="max-inline-size: 9rem">Run <code id="wrapped" data-ref="cache">git diff --stat main</code> to see the changes.</p>`;
	const script = `
	const range = document.createRange();
	range.selectNodeContents($("#wrapped"));
	const boxes = () => [...range.getClientRects()];
	const before = boxes();
	expect(before.length > 1, "the inline code wraps before hover");
	hover(node("cache"));
	expect($("#wrapped").classList.contains("is-lit"), "the diagram lights the inline code");
	expect(JSON.stringify(boxes()) === JSON.stringify(before), "the wrapped code's text stays in place while lit");`;
	expect(await packAndRun(dir, "wrapped-code", PAGE(script, body))).toEqual([]);
}, 30_000);

test("a partner a page script writes after load links its ref, and removing it unlinks the ref", async () => {
	const script = `
	$("#prose").insertAdjacentHTML("beforeend", ' Every read passes the <span id="late" data-ref="api">api</span>, <span id="lone" data-ref="db">not the db</span>.');
	await Promise.resolve();
	hover($("#lone"));
	expect(lit() === "" && inert($("#lone")) && getComputedStyle($("#lone")).textDecorationLine === "none", "a written term nothing shares stays plain text");
	hover(node("api"));
	expect(lit() === "late,api" && dimmed(), "the written term links the node it shares a ref with");
	expect($("#late").tabIndex === 0, "the written term is focusable");
	hover($("main"));
	$("#late").remove();
	await Promise.resolve();
	hover(node("api"));
	expect(lit() === "" && !dimmed(), "with its partner gone the node lights nothing");`;
	expect(await packAndRun(dir, "late", PAGE(script))).toEqual([]);
}, 30_000);

test("an unlinked part inside a linked one does not activate it", async () => {
	const body = `<p>The <span data-ref="cache">cache</span>.</p>
<svg viewBox="0 0 100 20"><g id="g" data-ref="cache"><rect id="box" width="40" height="20"/><text id="child" data-ref="lone" x="50" y="15">lone</text></g></svg>`;
	const script = `
	hover($("#child"));
	expect(lit() === "", "hovering an unlinked child lights nothing");
	click($("#child"));
	hover($("main"));
	expect(lit() === "", "clicking an unlinked child pins nothing");
	hover($("#box"));
	expect(lit() === "cache,g", "a child with no ref of its own still activates its linked part");`;
	expect(await packAndRun(dir, "child", PAGE(script, body))).toEqual([]);
}, 30_000);

test("HTML in one SVG is one place, and a nested SVG dims as part of the outermost", async () => {
	const body = `<p>The <span data-ref="nest">nested part</span>.</p>
<svg id="outer" viewBox="0 0 200 40"><foreignObject width="100" height="40"><span id="fa" data-ref="fo">a</span> <span id="fb" data-ref="fo">b</span></foreignObject>
<svg id="inner" x="120" width="40" height="40"><rect data-ref="nest" width="40" height="40"/></svg></svg>`;
	const script = `
	hover($("#fa"));
	expect(lit() === "" && !$("#fa").classList.contains("is-linked"), "two labels in one SVG's foreignObject do not link");
	hover($("main span"));
	expect($("#outer").classList.contains("has-lit") && !$("#inner").classList.contains("has-lit"), "the outermost SVG holds the dimming");
	expect(getComputedStyle($("#fa")).opacity === "0.75", "the rest of the outermost SVG dims");`;
	expect(await packAndRun(dir, "foreign", PAGE(script, body))).toEqual([]);
}, 30_000);

test("a pin ends when its ref stops linking and does not come back with the partner", async () => {
	const body = `<p><span id="p1" data-ref="pair">one</span> and <span id="p2" data-ref="pair">two</span>.</p>`;
	const script = `
	click($("#p1"));
	hover($("main"));
	expect(lit() === "p1,p2", "a click pins the pair");
	const partner = $("#p2");
	partner.remove();
	await Promise.resolve();
	expect(lit() === "", "with the partner gone nothing is lit");
	$("p").append(partner);
	await Promise.resolve();
	expect(lit() === "", "the partner's return does not bring back the pin");
	click($("#p1"));
	expect(lit() === "p1,p2", "a new click pins again");`;
	expect(await packAndRun(dir, "pin", PAGE(script, body))).toEqual([]);
}, 30_000);

test("the light and dark copies of an SVG file are one place", async () => {
	dir.write(
		"twin.svg",
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
	);
	const body = `<img src="twin.svg" alt="alone" data-ref="alone" width="40"> <img src="twin.svg" alt="named" data-ref="named" width="40">
<p>The <span id="name" data-ref="named">named drawing</span>.</p>`;
	const script = `
	const copies = (ref) => [...document.querySelectorAll('img[data-ref="' + ref + '"]')];
	expect(copies("alone").length === 2 && copies("alone").every((img) => !img.classList.contains("is-linked")), "an image's two copies do not link each other");
	hover($("#name"));
	expect(copies("named").every((img) => img.classList.contains("is-lit")), "a term lights both copies of its image");`;
	expect(await packAndRun(dir, "twin", PAGE(script, body))).toEqual([]);
}, 30_000);

/**
 * Focuses `el` and presses Enter on it, as a keyboard reader asks for a note; true when the note editor opened and Cancel gave
 * focus back to `el`, which then lets it go so the next check starts from no focus.
 */
const NOTE_BY_KEY = `const noteByKey = (el) => {
		el.focus();
		const focused = document.activeElement === el;
		el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
		const opened = $(".reply-pop") !== null;
		$(".reply-pop .btn:not(.primary)")?.click();
		const back = document.activeElement === el;
		el.blur();
		return focused && opened && back;
	};
	const underlined = (el) => getComputedStyle(el).textDecorationLine === "underline";`;

test("with kit:reply.js an unlinked ref stays a note target without becoming a link", async () => {
	const body = `${DIAGRAM}<p>Only the <span id="lone" data-ref="lone">lone part</span> takes a note.</p>`;
	const script = `${NOTE_BY_KEY}
	expect(noteByKey($("#lone")), "Enter on the focused unlinked ref opens its note");
	expect(noteByKey($("#term")), "Enter on a linked term opens its note too");
	hover($("#lone"));
	click($("#lone"));
	hover($("main"));
	expect(lit() === "", "the unlinked ref lights and pins nothing");
	expect(underlined($("#lone")) && getComputedStyle($("#lone")).cursor !== "pointer" && !$("#lone").classList.contains("is-linked"), "the unlinked ref shows it takes notes, not the link cue");
	expect(getComputedStyle($("#lone")).textDecorationColor !== getComputedStyle($("#term")).textDecorationColor, "a note target looks unlike a link");`;
	expect(await packAndRun(dir, "reply-link", PAGE(script, body, ["link", "reply"]))).toEqual([]);
}, 30_000);

test("on a page with kit:reply.js alone its note targets are reachable and marked", async () => {
	const body = `<p>The <span id="a" data-ref="pair">first</span> and <span id="b" data-ref="pair">second</span> part.</p>`;
	const script = `${NOTE_BY_KEY}
	expect(noteByKey($("#a")), "Enter on a focused ref opens its note");
	expect(underlined($("#a")), "the ref shows it takes notes");
	$("p").insertAdjacentHTML("beforeend", ' <span id="late" data-ref="late">late</span>');
	await Promise.resolve();
	expect(noteByKey($("#late")), "a ref written after load takes notes by keyboard too");
	hover($("#a"));
	expect(lit() === "", "without kit:link.js nothing lights");`;
	expect(await packAndRun(dir, "reply-only", PAGE(script, body, ["reply"]))).toEqual([]);
}, 30_000);

test.each([
	["link", "linked part stops linking"],
	["reply", "note target stops taking notes"],
])(
	"with kit:%s.js the kit removes only the tabindex it set when a %s",
	async (kit) => {
		const body = `<p><span id="a" data-ref="pair">one</span> and <span id="b" data-ref="pair">two</span>.</p>`;
		const script = `
	const tab = (id) => $("#" + id).getAttribute("tabindex");
	expect(tab("a") === "0" && tab("b") === "0", "the kit makes the parts focusable");
	$("#a").tabIndex = -1;
	for (const id of ["a", "b"]) $("#" + id).removeAttribute("data-ref");
	await Promise.resolve();
	expect(tab("a") === "-1", "a tabindex the page wrote over the kit's stays");
	expect(tab("b") === null, "the tabindex the kit set goes");`;
		expect(await packAndRun(dir, `tabindex-${kit}`, PAGE(script, body, [kit]))).toEqual([]);
	},
	30_000,
);

test("a note target moved out of the text loses its mark, and one moved within keeps it", async () => {
	const body = `<p id="from"><span id="out" data-ref="out">leaves</span> <span id="stay" data-ref="stay">moves</span></p><p id="to"></p>`;
	const script = `
	const footer = document.body.appendChild(document.createElement("footer"));
	footer.append($("#out"));
	$("#to").append($("#stay"));
	await Promise.resolve();
	expect(!$("#out").classList.contains("is-annotatable") && !$("#out").hasAttribute("tabindex"), "a target moved outside main is plain text again");
	expect($("#stay").classList.contains("is-annotatable") && $("#stay").tabIndex === 0, "a target moved within main stays one");`;
	expect(await packAndRun(dir, "moved", PAGE(script, body, ["reply"]))).toEqual([]);
}, 30_000);

test("the states controls declare by ref become each part's data-state, in the file and as they change; a part none names keeps its own", async () => {
	// What a Stepper or an Explore declares: a map of ref to state, "" for a ref named with none.
	const body = `<figure id="one" data-ref-states='{"pkg":"imports","other":""}'></figure>
<figure id="two" data-ref-states='{"pkg":"gpu"}'></figure>
<p><span id="pkg" data-ref="pkg">pkg</span> <span id="other" data-ref="other">other</span> <span id="own" data-ref="own" data-state="fit">own</span></p>`;
	const script = `
	const state = () => ["pkg", "other", "own"].map((id) => $("#" + id).getAttribute("data-state")).join();
	expect(state() === "imports gpu,,fit", "two controls' states join on one part, and a part no control names keeps its data-state");
	$("#two").dataset.refStates = "{}";
	await Promise.resolve();
	expect(state() === "imports,,fit", "a state a control drops leaves its part");
	$("#one").remove();
	await Promise.resolve();
	expect(state() === ",,fit", "a control removed from the page takes its states with it");`;
	expect(await packAndRun(dir, "states", PAGE(script, body))).toEqual([]);
	expect(readFileSync(dir.path("states.out.html"), "utf8")).toContain(
		'<span id="pkg" data-ref="pkg" data-state="imports gpu" data-kit-state="">',
	);
}, 30_000);

test("the file's starting states are what kit:link.js writes: a named ref with no state loses the data-state written on it", async () => {
	const input = dir.write(
		"cleared.html",
		PAGE(
			"",
			`<figure data-ref-states='{"pkg":""}'></figure>
<p><span id="pkg" data-ref="pkg" data-state="old">pkg</span> <span id="own" data-ref="own" data-state="fit">own</span></p>`,
		),
	);

	const packed = await packHtml(input, dir.path("cleared.out.html"));

	expect(packed.error).toBe("");
	const html = readFileSync(dir.path("cleared.out.html"), "utf8");
	expect(html).toContain('<span id="pkg" data-ref="pkg">');
	expect(html).toContain('<span id="own" data-ref="own" data-state="fit">');
});

test("focus lights a term only while the reader is on the keyboard, so a click that unpins or an Escape leaves nothing lit", async () => {
	const output = dir.path("mouse-focus.out.html");
	const page = PAGE("", `${DIAGRAM}<p id="away">Elsewhere.</p>`);
	expect((await packHtml(dir.write("mouse-focus.html", page), output)).error).toBe("");
	const states = await inPage(output, async (cdp) => {
		const centre = (id: string) =>
			cdp.evaluate<{ x: number; y: number }>(
				`(() => { const r = document.getElementById("${id}").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
			);
		const press = async (at: { x: number; y: number }) => {
			for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
				await cdp.send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
			}
		};
		const key = async (name: string, code: number) => {
			for (const type of ["keyDown", "keyUp"]) {
				await cdp.send("Input.dispatchKeyEvent", {
					type,
					key: name,
					code: name,
					windowsVirtualKeyCode: code,
				});
			}
		};
		const lit = () =>
			cdp.evaluate<string>(
				`[...document.querySelectorAll(".is-lit")].map((el) => el.id || el.dataset.ref).join()`,
			);
		const away = await centre("away");
		const term = await centre("term");
		await key("Tab", 9);
		const keyboard = {
			focused: await cdp.evaluate<string>("document.activeElement.id"),
			lit: await lit(),
		};
		// Pin and unpin the term that already has keyboard focus, then leave it: focus stays, the light goes.
		await press(term);
		await press(term);
		await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...away });
		const afterMouse = {
			focused: await cdp.evaluate<string>("document.activeElement.id"),
			lit: await lit(),
		};
		// A key pressed on the mouse-focused term shows its focus again, and lights it.
		await key("ArrowRight", 39);
		const afterKey = await lit();
		// Escape drops a pin made with the mouse, and the mouse-focused term does not light again.
		await press(term);
		await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...away });
		const pinned = await lit();
		await key("Escape", 27);
		return { keyboard, afterMouse, afterKey, pinned, afterEscape: await lit() };
	});
	expect(states).toEqual({
		keyboard: { focused: "term", lit: "term,cache" },
		afterMouse: { focused: "term", lit: "" },
		afterKey: "term,cache",
		pinned: "term,cache",
		afterEscape: "",
	});
}, 30_000);

test("hovering another ref leaves a stepper's not-yet parts faded as the stepper set them", async () => {
	const body = `${DIAGRAM}<div data-ref-states='{"api":"not-yet","current":"now"}'></div>
<p><span id="current" data-ref="current">Current step</span></p>`;
	const script = `
	await Promise.resolve();
	const before = getComputedStyle(node("api")).opacity;
	const current = getComputedStyle($("#current"));
	expect(current.boxShadow !== "none" && current.textDecorationStyle === "solid", "the current step's term uses the linked term treatment even without a partner");
	hover($("#term"));
	expect(dimmed() && before === "0.15" && getComputedStyle(node("api")).opacity === "0.15", "a not-yet part keeps its stepper opacity while another part is lit");`;
	expect(await packAndRun(dir, "not-yet", PAGE(script, body))).toEqual([]);
}, 30_000);

test("a part beside a lit one inside the same part fades once", async () => {
	const body = `<p>The <span data-ref="one">first</span>.</p>
<svg width="200" height="40"><g data-ref="both"><rect data-ref="one" width="30" height="30"/><rect data-ref="two" x="40" width="30" height="30"/></g>
<g data-ref="far"><rect data-ref="key" x="80" width="30" height="30"/></g></svg>`;
	const script = `
	hover($("main span"));
	const strength = (ref) => { let o = 1; for (let el = node(ref); el; el = el.parentElement) o *= Number(getComputedStyle(el).opacity); return o; };
	expect(dimmed() && strength("one") === 1, "the lit part keeps its full strength");
	expect(strength("two") === 0.75, "its neighbour in the same part fades once");
	expect(strength("far") === 0.75 && strength("key") === 0.75, "a part elsewhere fades once, with what it holds");`;
	expect(await packAndRun(dir, "nested-fade", PAGE(script, body))).toEqual([]);
}, 30_000);
