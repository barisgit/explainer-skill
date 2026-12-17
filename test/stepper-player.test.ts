import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { act, inPage, packedMdx, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

/** Three parts, each first shown on its own step. */
const PARTS = `<p data-step="1">x</p><p data-step="2">y</p><p data-step="3">z</p>`;
const LIST = `<ol data-captions=""><li>one</li><li>two</li><li>three</li></ol>`;

/**
 * Each case twice: a Stepper (whose player is kit Transport, rendered hidden for steps.js to adopt) and the same stepper written
 * as attributes (whose player steps.js builds).
 */
const CASES = {
	plain: [
		`<Stepper id="plain" captions={["one", "two", "three"]}>${PARTS}</Stepper>`,
		`<figure class="fig" id="plain-attrs" data-stepper="">${PARTS}${LIST}</figure>`,
	],
	timed: [
		`<Stepper id="timed" start={1} play scrubber captions={["one", "two", "three"]}>${PARTS}</Stepper>`,
		`<figure class="fig" id="timed-attrs" data-stepper="" data-start="1" data-controls="play scrubber">${PARTS}${LIST}</figure>`,
	],
	first: [
		`<Stepper id="first" captionsFirst captions={["one", "two", "three"]}>${PARTS}</Stepper>`,
		`<figure class="fig" id="first-attrs" data-stepper="">${LIST}${PARTS}</figure>`,
	],
	parts: [
		`<Stepper id="parts" captionsFirst>${PARTS}</Stepper>`,
		`<figure class="fig" id="parts-attrs" data-stepper="">${PARTS}</figure>`,
	],
} satisfies Record<string, [stepper: string, attributes: string]>;

/** A client component whose captions come and go under captionsFirst, so the player moves between its places. */
const TOGGLE = `"use client";
import { useState } from "preact/hooks";
import { Stepper } from "kit";

export function Toggle() {
	const [shown, setShown] = useState(false);
	return (
		<div>
			<button type="button" id="toggle" onClick={() => setShown((s) => !s)}>Captions</button>
			<Stepper id="moving" captionsFirst {...(shown && { captions: ["one", "two", "three"] })}>${PARTS}</Stepper>
		</div>
	);
}
`;

/**
 * Page expression: a stepper's player as data (tag, attributes sorted by name, text or children) with what it sits between, so
 * attribute order, which carries no meaning, is the only thing left out.
 */
const PLAYER_OF = `((id) => {
	const shape = (el) => ({ tag: el.localName, attrs: [...el.attributes].map((a) => a.name + "=" + a.value).sort(), ...(el.children.length ? { children: [...el.children].map(shape) } : { text: el.textContent }) });
	const players = document.getElementById(id).querySelectorAll(":scope > .player");
	const player = players[0];
	return player && { count: players.length, player: shape(player), before: player.previousElementSibling?.localName ?? null, after: player.nextElementSibling?.localName ?? null, visible: player.checkVisibility() };
})`;

/** Every case's player as the Stepper renders it and as steps.js builds it, on opening and after Next. */
const PAIRS = `Object.fromEntries(${JSON.stringify(Object.keys(CASES))}.map((name) => [name, [${PLAYER_OF}(name), ${PLAYER_OF}(name + "-attrs")]]))`;

test("navigation and playback stay quiet, with a visible choice, track and confirmation", async () => {
	const output = await packedMdx(
		dir,
		"quiet",
		`import { Stepper, Transport, Question } from "kit";

# Actions

${CASES.plain[0]}

${CASES.timed[1]}

<Transport reset={{}} />
<div class="seg"><label><input type="radio" name="view" defaultChecked /><span>Table</span></label></div>
<Question name="sum" legend="Total?" answer={3} />
`,
	);
	await inPage(output, async (cdp) => {
		const seen = await cdp.evaluate(`(() => {
			const find = s => document.querySelector(s);
			const clear = s => getComputedStyle(find(s)).backgroundColor === "rgba(0, 0, 0, 0)";
			const icon = (s, side = "::before") => getComputedStyle(find(s), side).maskImage !== "none";
			const left = s => find("#plain " + s).getBoundingClientRect().left;
			const play = "#timed-attrs [data-play]";
			find(play).click();
			return {
				quiet: ['#plain [data-go="-1"]', '#plain [data-go="1"]', play, '[data-reset]', '.seg'].every(clear),
				arrows: icon('[data-go="-1"]') && icon('[data-go="1"]', '::after'),
				between: left('[data-go="-1"]') < left("output") && left("output") < left('[data-go="1"]'),
				play: icon(play) && find(play).title === "Pause",
				reset: icon("[data-reset]") && find("[data-reset]").title === "Reset",
				visible: ['.seg input:checked + span', '#timed-attrs input[type=range]', '.numeric-entry button'].every(s => !clear(s)),
			};
		})()`);
		expect(seen).toEqual({
			quiet: true,
			arrows: true,
			between: true,
			play: true,
			reset: true,
			visible: true,
		});
	});
}, 30_000);

test("a Stepper's prerendered player, once steps.js adopts it, is the player steps.js builds for an attribute stepper", async () => {
	const output = await packedMdx(
		dir,
		"players",
		`import { Stepper } from "kit";\nimport { Toggle } from "./toggle.tsx";\n\n# Players\n\n${Object.values(
			CASES,
		)
			.flat()
			.join("\n\n")}\n\n<Toggle />\n`,
		{ "toggle.tsx": TOGGLE },
	);
	// Without scripts the player is there, hidden, so the picture is the whole one as before.
	const html = readFileSync(output, "utf8");
	expect(html.match(/<div class="player" role="group" hidden>/g)?.length).toBe(
		Object.keys(CASES).length + 1,
	);

	const next = `for (const button of document.querySelectorAll('.player [data-go="1"]')) button.click()`;
	const moving = `[${PLAYER_OF}("moving"), document.querySelector("#moving .player output").textContent]`;
	const seen = await inPage(output, async (cdp) => {
		const opened = await act<Record<string, unknown[]>>(cdp, "", PAIRS);
		const stepped = await act<Record<string, unknown[]>>(cdp, next, PAIRS);
		const toggled = await act<[{ count: number; after: string }, string]>(
			cdp,
			`document.getElementById("toggle").click()`,
			moving,
		);
		const nextAfterToggle = await act<[unknown, string]>(
			cdp,
			`document.querySelector('#moving [data-go="-1"]').click()`,
			moving,
		);
		return { opened, stepped, toggled, nextAfterToggle };
	});
	for (const states of [seen.opened, seen.stepped]) {
		for (const [name, [stepper, attributes]] of Object.entries(states)) {
			expect({ name, player: stepper }).toEqual({ name, player: attributes });
			expect({ name, visible: (stepper as { visible: boolean }).visible }).toEqual({
				name,
				visible: true,
			});
		}
	}
	// The player Preact moved before the captions is still the one steps.js wires: one player, and Back steps it.
	expect(seen.toggled[0]).toMatchObject({ count: 1, after: "ol", visible: true });
	expect(seen.toggled[1]).toBe("3 / 3");
	expect(seen.nextAfterToggle[1]).toBe("2 / 3");
}, 30_000);

test("a stepper's own div.player missing a control is left alone, and steps.js wires a player of its own", async () => {
	const output = await packedMdx(
		dir,
		"partial",
		`# Partial\n\n<figure class="fig" id="partial" data-stepper=""><div class="player"><button type="button" data-go="1">On</button></div>${PARTS}${LIST}</figure>\n`,
	);
	const seen = await inPage(output, (cdp) =>
		act<[number, string]>(
			cdp,
			`document.querySelector('#partial .player:not(:first-child) [data-go="-1"]').click()`,
			`[document.querySelectorAll("#partial > .player").length, document.querySelector("#partial .player:not(:first-child) output").textContent]`,
		),
	);
	expect(seen).toEqual([2, "2 / 3"]);
}, 30_000);
