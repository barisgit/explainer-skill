import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { act, inPage, kitScriptsIn, load, packedMdx, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);
const PAGE = `# Reading

A <span data-ref="sample">sample</span> passage.
`;
const ASK = `<label>Decision <input id="choice" data-reply="Decision" type="text" /></label>`;
const OFF = "---\nreply: false\n---\n";

test("annotation inclusion: offline by default, opt-out leaves only requested reply machinery", async () => {
	const plain = await packedMdx(dir, "plain", PAGE);
	expect(kitScriptsIn(plain)).toEqual(expect.arrayContaining(["keep", "reply"]));
	const html = readFileSync(plain, "utf8");
	expect(html).toContain('<meta name="explainer-reply-to" content="">');
	expect(html).not.toContain('<main class="page" data-asks-reply');
	const asks = await packedMdx(dir, "asks", `---\nreply: true\n---\n${PAGE}`);
	expect(readFileSync(asks, "utf8")).toContain('<main class="page" data-asks-reply');
	expect(kitScriptsIn(await packedMdx(dir, "off", OFF + PAGE))).not.toContain("reply");
	const answers = await packedMdx(dir, "answers", OFF + PAGE + ASK);
	expect(kitScriptsIn(answers)).toEqual(expect.arrayContaining(["keep", "reply"]));
	expect(readFileSync(answers, "utf8")).toContain('<main class="page" data-no-notes');
	const endpoint = await packedMdx(
		dir,
		"endpoint",
		`---\nreply: false\nreplyTo: https://example.com/replies\n---\n${PAGE}`,
	);
	expect(readFileSync(endpoint, "utf8")).toContain(
		'<meta name="explainer-reply-to" content="https://example.com/replies">',
	);
});

const NOTES = `document.querySelector(".reader-bar > .reader-notes")`;
const HINT = `document.querySelector(".reader-bar > .reader-notes + .reader-hint")`;
const BAR = `document.querySelector(".reply-bar").checkVisibility()`;
const ADD = `document.querySelector('[data-ref="sample"]').click(); document.querySelector('.reply-hint').click();
		const area = document.querySelector('.reply-note-pop textarea'); area.value = 'Check this'; area.dispatchEvent(new Event('input',{bubbles:true}));
		document.querySelector('.reply-note-pop .primary').click()`;
const TYPE = `const field = document.getElementById("choice"); field.value = "Approved"; field.dispatchEvent(new Event("input", {bubbles:true}));`;

test("Notes starts with a dismissible localized hint, then opens the saved note offline", async () => {
	const output = await packedMdx(
		dir,
		"toolbar",
		`---\nlabels:\n  notes: Annotations\n  notesHint: Select text here.\n---\n${PAGE}`,
	);
	await inPage(output, async (cdp) => {
		expect(
			await cdp.evaluate(
				`[${NOTES}.textContent, ${HINT}.hidden, ${HINT}.nextElementSibling.matches('.scheme-control'), ${BAR}]`,
			),
		).toEqual(["Annotations", true, true, false]);
		const open = `${NOTES}.click();`;
		expect(await act(cdp, open, `[${HINT}.checkVisibility(), ${HINT}.textContent]`)).toEqual([
			true,
			"Select text here.",
		]);
		expect(
			await act(
				cdp,
				`document.dispatchEvent(new KeyboardEvent("keydown", {key:"Escape"}))`,
				`${HINT}.hidden`,
			),
		).toBe(true);
		expect(await act(cdp, `${open} document.querySelector("h1").click()`, `${HINT}.hidden`)).toBe(
			true,
		);

		expect(await act(cdp, ADD, `[${NOTES}.textContent, ${BAR}]`)).toEqual([
			"Annotations (1)",
			true,
		]);
		await load(cdp);
		expect(
			await act(
				cdp,
				open,
				`[${NOTES}.textContent, document.querySelector('.reply-dialog').open, document.querySelector('.reply-md').textContent.includes('Check this'), Boolean(document.querySelector('.reply-send'))]`,
			),
		).toEqual(["Annotations (1)", true, true, false]);
	});
}, 30_000);

test("Notes counts annotations, not answers; opting out at the same URL hides saved notes without losing answers", async () => {
	const output = await packedMdx(dir, "privacy", PAGE + ASK);
	await inPage(output, async (cdp) => {
		expect(
			await act(
				cdp,
				TYPE,
				`[${NOTES}.textContent, document.querySelector('.reply-bar .primary').textContent]`,
			),
		).toEqual(["Notes", "Reply (1)"]);
		expect(await act(cdp, ADD, `${NOTES}.textContent`)).toBe("Notes (1)");
		await packedMdx(dir, "privacy", OFF + PAGE + ASK);
		await load(cdp);
		expect(
			await act(
				cdp,
				`document.querySelector('[data-ref="sample"]').click();document.querySelector('.reply-bar .primary').click()`,
				`[${NOTES}, document.querySelector('.reply-hint'),document.querySelector('.is-annotatable'),document.querySelector('.reply-note'),document.querySelector('#choice').value,document.querySelector('.reply-bar .btn:not(.primary)').textContent,ReplyNotes.markdown().includes('Check this'),JSON.parse(ReplyNotes.body()).reply.notes]`,
			),
		).toEqual([null, null, null, null, "Approved", "Clear answers", false, []]);
		await packedMdx(dir, "privacy", PAGE + ASK);
		await load(cdp);
		expect(await cdp.evaluate(`${NOTES}.textContent`)).toBe("Notes (1)");
	});
}, 30_000);

const ANONYMOUS = `\n<label>Draft <input name="draft" /></label>\n`;

test("only default annotations without an existing Keep reason get notes-only storage", async () => {
	const cases = [
		["implicit", PAGE + ANONYMOUS, true],
		["control", `${PAGE}${ANONYMOUS}<input id="scale" />`, false],
		["answer", `${PAGE}${ANONYMOUS}<input data-reply="Plan" />`, false],
		["explicit", `---\nreply: true\n---\n${PAGE}${ANONYMOUS}`, false],
		["address", `---\nreplyTo: https://example.com/replies\n---\n${PAGE}${ANONYMOUS}`, false],
	] as const;
	for (const [name, source, only] of cases) {
		const html = readFileSync(await packedMdx(dir, name, source), "utf8");
		expect(/<main [^>]*data-notes-only/.test(html)).toBe(only);
	}
});

test("notes alone survive reload without saving or restoring an anonymous draft; existing Keep still works", async () => {
	const source = PAGE + ANONYMOUS;
	const output = await packedMdx(dir, "draft", source);
	const draft = `document.querySelector('[name=draft]')`;
	const type = `${draft}.value = 'Unrelated'; ${draft}.dispatchEvent(new Event('input',{bubbles:true}));`;
	await inPage(output, async (cdp) => {
		expect(
			await act(
				cdp,
				type + ADD,
				`JSON.parse(localStorage.getItem('explainer:' + location.href)).controls`,
			),
		).toEqual({});
		await load(cdp);
		expect(await cdp.evaluate(`[${draft}.value, ${NOTES}.textContent]`)).toEqual(["", "Notes (1)"]);
		await packedMdx(dir, "draft", `${source}\n<input id="scale" />`);
		await load(cdp);
		await act(cdp, type, "0");
		await load(cdp);
		expect(await cdp.evaluate(`${draft}.value`)).toBe("Unrelated");
		await packedMdx(dir, "draft", source);
		await load(cdp);
		expect(await cdp.evaluate(`${draft}.value`)).toBe("");
	});
}, 30_000);

// A sentinel from the child follows Copy's synchronous handoff on the same message queue.
// Neither the clipboard nor a real host receives the fixture's reply.
const COPY = `<script>
addEventListener('load', () => {
	let local = false;
	document.addEventListener('reply', e => { local = e.detail.markdown.includes('Approved'); });
	Object.defineProperty(navigator, 'clipboard', {value: {writeText: async () => {}}});
	${TYPE}
	document.querySelector('.reply-bar .primary').click();
	document.querySelector('.reply-copy').click();
	parent.postMessage({type:'finished', local}, '*');
});
</script>`;
const host = (src: string) => `<!doctype html><script>
window.results = new Promise(resolve => {
	const received = [];
	addEventListener('message', ({data}) => {
		if (data.type === 'explainer:reply') received.push(data.markdown.includes('Approved'));
		if (data.type === 'finished') resolve([data.local, ...received]);
	});
});
</script><iframe src="${src}"></iframe>`;

test("Copy fires locally; only reply: true hands off to a same-origin HTTP parent, never a file or another origin", async () => {
	const child = async (name: string, front: string) =>
		readFileSync(await packedMdx(dir, name, front + PAGE + ASK), "utf8") + COPY;
	const implicit = await child("implicit-frame", "");
	const explicit = await child("explicit-frame", "---\nreply: true\n---\n");
	dir.write("explicit-child.html", explicit);
	const file = dir.write("frame.html", host("explicit-child.html"));
	const html = (text: string) => new Response(text, { headers: { "Content-Type": "text/html" } });
	const other = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => html(explicit) });
	try {
		const server = Bun.serve({
			hostname: "127.0.0.1",
			port: 0,
			fetch(request) {
				const path = new URL(request.url).pathname;
				if (path === "/explicit" || path === "/implicit") {
					return html(path === "/explicit" ? explicit : implicit);
				}
				return html(host(path === "/cross" ? other.url.href : path.replace("-host", "")));
			},
		});
		try {
			await inPage(file, async (cdp) => {
				const results = () => cdp.evaluate("window.results", true);
				expect(await results()).toEqual([true]);
				for (const path of ["/implicit-host", "/explicit-host", "/cross"]) {
					await load(cdp, new URL(path, server.url).href);
					expect(await results()).toEqual(path === "/explicit-host" ? [true, true] : [true]);
				}
			});
		} finally {
			server.stop(true);
		}
	} finally {
		other.stop(true);
	}
}, 30_000);
