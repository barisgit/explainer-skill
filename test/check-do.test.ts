import { afterAll, expect, test } from "bun:test";
import { packAndRun, pageContract, runCli, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

/** A form whose fields log every input and change event as "<id> <type> <value>" in `heard`, the way a page reacting to them would. */
const FORM = (checks: Record<string, string>) => `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1"></head><body><h1>Form</h1>
<input id="q" value="old"><input id="note" name="note"><textarea id="t">draft</textarea>
<input id="n" type="number" value="12"><input id="a[1]"><input data-label="a]=b">
<input id="off" value="off" disabled><input id="ro" value="ro" readonly><input id="gone" value="gone" style="display:none">
<input id="r" type="range" min="0" max="10" value="2">
<select id="s"><option value="a">A</option><option value="b">B</option><option value="c">C</option></select>
<script>
var heard = [];
for (const el of document.querySelectorAll("input, select, textarea")) {
	for (const type of ["input", "change"]) el.addEventListener(type, () => heard.push(el.id + " " + type + " " + el.value));
}
const of = (id) => heard.filter((h) => h.startsWith(id + " "));
${pageContract(checks)}
</script></body></html>`;

test("check --do type: types over a field key by key, then leaves it, so input listeners see each key and change fires", async () => {
	const page = FORM({
		"the typed text replaces the old value": 'document.getElementById("q").value === "heat pump"',
		"an input event per key, the last with the whole text":
			'of("q").filter((h) => h.includes(" input ")).length === 9 && of("q").includes("q input heat pump")',
		"change fires once, after the text is in":
			'of("q").filter((h) => h.includes(" change ")).length === 1 && of("q").at(-1) === "q change heat pump"',
		"a number field takes typed digits and a decimal point":
			'document.getElementById("n").value === "3.5"',
		"a quoted ]= inside an attribute value stays in the selector":
			'document.querySelector("[data-label]").value === "new"',
		"escaped brackets stay in the selector": 'document.getElementById("a[1]").value === "x=y"',
		"a selector with = in it and a text with = in it split at the first = outside brackets":
			'document.getElementById("note").value === "a=b"',
		"type: with no text clears a textarea": 'document.getElementById("t").value === ""',
	});

	const failures = await packAndRun(dir, "type", page, {
		steps: [
			"type:#q=heat pump",
			"type:input[name=note]=a=b",
			"type:#t=",
			"type:#n=3.5",
			'type:input[data-label="a]=b"]=new',
			"type:#a\\[1\\]=x=y",
		],
	});

	expect(failures).toEqual([]);
}, 60_000);

test("check --do type: types a multi-line text into a textarea, a newline as Enter", async () => {
	const page = FORM({
		"the textarea holds both lines": 'document.getElementById("t").value === "line one\\nline two"',
		"an input event per character, newline included, and one change":
			'of("t").filter((h) => h.includes(" input ")).length === 17 && of("t").filter((h) => h.includes(" change ")).length === 1',
	});

	expect(
		await packAndRun(dir, "multiline", page, { steps: ["type:#t=line one\nline two"] }),
	).toEqual([]);
}, 60_000);

test("check --do type: on a disabled, read-only or unfocusable field is a problem, and the focused field gets no keys", async () => {
	const page = FORM({
		"the field focused before keeps its text and heard nothing":
			'document.getElementById("q").value === "old" && of("q").length === 0',
	});

	const failures = await packAndRun(dir, "type-blocked", page, {
		steps: ["focus:#q", "type:#off=x", "type:#ro=x", "type:#gone=x"],
	});

	expect(failures).toEqual(
		[1440, 390].flatMap((width) => [
			`${width}: type:#off=x: input#off is disabled, so a reader cannot type in it`,
			`${width}: type:#ro=x: input#ro is read-only, so a reader cannot type in it`,
			`${width}: type:#gone=x: input#gone did not take focus (hidden, inert or behind a modal dialog), so nothing was typed`,
		]),
	);
}, 60_000);

test("check --do: a control its fieldset disables refuses click:, set: and type:, and so does a click on a disabled control's label", async () => {
	const page = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><h1>Locked</h1>
<fieldset disabled><button type="button" id="go">Go <b id="go-text">now</b></button><input id="size" type="number" value="1"><a id="more" href="#here">More</a></fieldset>
<label id="wide">Wide <input id="wide-on" type="checkbox" disabled></label><p id="here">Here</p>
<script>${pageContract({ "the link in the fieldset still works": 'location.hash === "#here"' })}</script></body></html>`;

	const failures = await packAndRun(dir, "locked", page, {
		steps: ["click:#go-text", "click:#wide", "set:#size=2", "type:#size=2", "click:#more"],
	});

	expect(failures).toEqual(
		[1440, 390].flatMap((width) => [
			`${width}: click:#go-text: button#go is disabled, so a reader cannot click it`,
			`${width}: click:#wide: input#wide-on is disabled, so a reader cannot click it`,
			`${width}: set:#size=2: input#size is disabled, so a reader cannot set it`,
			`${width}: type:#size=2: input#size is disabled, so a reader cannot type in it`,
		]),
	);
}, 60_000);

/**
 * A text field controlled the way React and Preact control one: an own `value` property records what the page last wrote, an input
 * event counts only when the field holds something else, and every render writes the state back.
 */
const CONTROLLED = `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1"></head><body><h1>Controlled</h1>
<input id="c" value="old">
<script>
const c = document.getElementById("c");
const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
let tracked = "old";
let state = "old";
Object.defineProperty(c, "value", {
	get() { return native.get.call(this); },
	set(v) { tracked = String(v); native.set.call(this, v); },
});
const render = () => { c.value = state; };
c.addEventListener("input", () => { if (c.value !== tracked) state = c.value; render(); });
${pageContract({ "the page's state took the value and the render kept it": 'state === "new" && c.value === "new"' })}
</script></body></html>`;

test("check --do set: reaches a controlled field's state, so a render does not put the old value back", async () => {
	expect(await packAndRun(dir, "controlled", CONTROLLED, { steps: ["set:#c=new"] })).toEqual([]);
}, 60_000);

test("check --do set: moves a range and chooses a select option, firing input then change", async () => {
	const page = FORM({
		"the range holds the value and its listeners heard it":
			'document.getElementById("r").value === "7" && of("r").join() === "r input 7,r change 7"',
		"the select holds the option and its listeners heard it":
			'document.getElementById("s").value === "c" && of("s").join() === "s input c,s change c"',
	});

	expect(await packAndRun(dir, "set", page, { steps: ["set:#r=7", "set:#s=c"] })).toEqual([]);
}, 60_000);

test("check --do set: to a value the field cannot hold is a problem naming what it holds", async () => {
	const failures = await packAndRun(dir, "set-bad", FORM({}), { steps: ["set:#s=z", "set:#r=99"] });

	expect(failures).toEqual([
		'1440: set:#s=z: no option has the value "z" (a, b, c)',
		'1440: set:#r=99: the field holds "10", not "99"',
		'390: set:#s=z: no option has the value "z" (a, b, c)',
		'390: set:#r=99: the field holds "10", not "99"',
	]);
}, 60_000);

test("check --do key: types a punctuation character, which shares its code point with another key's code (. is Delete)", async () => {
	const page = FORM({
		"3.5% typed one key at a time": 'document.getElementById("q").value === "old3.5%"',
	});
	const keys = ["3", ".", "5", "%"].map((key) => `key:${key}`);

	const failures = await packAndRun(dir, "key-chars", page, {
		steps: ["focus:#q", "key:End", ...keys],
	});

	expect(failures).toEqual([]);
}, 60_000);

test("check with several steps after one --do is a usage error, not a run of the first alone", async () => {
	const file = dir.write("steps-usage.html", "<!doctype html><title>Steps</title><h1>Steps</h1>");
	for (const args of [
		[file, "--do", "click:#a", "click:#b", "reply"],
		["--do", "click:#a", "click:#b", file],
	]) {
		const result = await runCli(["check", ...args]);
		expect(result.code).toBe(2);
		expect(result.stderr).toContain("Each step needs its own --do: --do click:#a --do click:#b");
	}
});

test("check --do type: or set: without =<value> is a usage error that shows the form", async () => {
	const file = dir.write("no-value.html", FORM({}));

	const result = await runCli(["check", file, "--quick", "--do", "set:#r"]);

	expect(result.code).toBe(2);
	expect(result.stderr).toContain("set:<css>=<value>");
}, 30_000);

test("check --do wait: lets that much time pass before the next step", async () => {
	const page = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>
<h1>Wait</h1><button id="mark" type="button">Mark</button>
<script>
var t0 = 0;
var t1 = 0;
addEventListener("load", () => { t0 = performance.now(); });
document.getElementById("mark").addEventListener("click", () => { t1 = performance.now(); });
${pageContract({ "the click came at least 1500 ms after the load": "t1 - t0 >= 1500" })}
</script></body></html>`;

	const failures = await packAndRun(dir, "wait", page, { steps: ["wait:1500", "click:#mark"] });

	expect(failures).toEqual([]);
}, 60_000);

test("check --do wait: takes whole milliseconds up to its limit", async () => {
	const file = dir.write("wait-usage.html", "<!doctype html><title>Wait</title><h1>Wait</h1>");

	for (const step of ["wait:soon", "wait:20000"]) {
		const result = await runCli(["check", file, "--quick", "--do", step]);
		expect(result.code).toBe(2);
		expect(result.stderr).toContain("wait:<ms>");
	}
}, 30_000);
