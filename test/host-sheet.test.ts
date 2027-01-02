import { afterAll, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { inPage, packedMdx, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

/** What T3 Code puts first in a page's head: names the kit uses too, its own root font size, and the scheme it shows. */
const host = (scheme: string) =>
	`<style>:root{color-scheme:${scheme};--muted:#111111;--accent:#346bf1;--info:#3b82f6;--ring:#346bf1;--radius:0.625rem;--font-mono:Courier}</style><style>html{padding:8px;background:red;font-size:14px;line-height:1.5}body{margin:0}code,pre{font-family:var(--font-mono)}:where(:focus-visible){outline:2px solid var(--ring)}</style>`;

const READ = `(() => {
	const of = (el, ...names) => names.map((name) => getComputedStyle(el).getPropertyValue(name));
	const probe = document.createElement("i");
	document.body.append(probe);
	const colours = ["--bg", "--ink", "--muted", "--accent", "--accent-soft", "--info", "--rule-strong"].map((name) => {
		probe.style.color = "var(" + name + ")";
		return name + " " + getComputedStyle(probe).color;
	});
	probe.remove();
	const button = document.createElement("button");
	document.querySelector("main").append(button);
	button.focus({ focusVisible: true });
	const outline = getComputedStyle(button).outline;
	button.remove();
	return [
		...colours,
		outline,
		...of(document.documentElement, "--radius", "--ring", "font-size", "padding-top", "background-color"),
		...of(document.querySelector("code"), "font-family"),
	];
})()`;

for (const look of ["", "instrument", "book", "./own.css"]) {
	test(`a host's stylesheet leaves the page its own tokens and takes only the scheme (${look || "no look"})`, async () => {
		const name = `host-${look.replace(/\W/g, "") || "plain"}`;
		const file = await packedMdx(
			dir,
			name,
			`${look ? `---\nlook: ${look}\n---\n\n` : ""}# Pump\n\nRun \`start\`.\n`,
			{
				"own.css":
					":root{--accent:light-dark(#0b6e4f,#6fd6a8)} @media (width > 1px) { :root { --muted: light-dark(#444, #bbb) } p { margin: 0 } }",
			},
		);
		const html = readFileSync(file, "utf8");
		const pages = (["light", "dark"] as const).map((scheme) => {
			const alone = dir.path(`${name}-${scheme}.html`);
			writeFileSync(alone, html.replace("<html ", `<html data-scheme="${scheme}" `));
			const hosted = dir.path(`${name}-${scheme}-hosted.html`);
			writeFileSync(hosted, html.replace("<head>", `<head>${host(scheme)}`));
			return { alone, hosted };
		});
		for (const { alone, hosted } of pages) {
			const own = await inPage(alone, (cdp) => cdp.evaluate<string[]>(READ));
			expect(await inPage(hosted, (cdp) => cdp.evaluate<string[]>(READ))).toEqual(own);
		}
		// The reader's own choice beats the host's.
		const chosen = await inPage(pages[1]?.hosted ?? "", (cdp) =>
			cdp.evaluate(
				`(document.documentElement.dataset.scheme = "light", getComputedStyle(document.documentElement).colorScheme)`,
			),
		);
		expect(chosen).toBe("light");
	}, 30_000);
}

/** What a page's look and its own CSS may say of the root, and the accent, root size and padding each must leave. */
const CASCADE: [string, { look?: string; css?: string }, string[]][] = [
	["a look's selector list", { look: ":root, :host { --accent: #c00 }" }, ["#c00", "16px"]],
	["a look's own layer", { look: "@layer t { :root { --accent: #c00 } }" }, ["#c00", "16px"]],
	["a look's html", { look: "html { --accent: #c00; font-size: 20px }" }, ["#c00", "20px"]],
	["a look left open", { look: ":root { --accent: #c00" }, ["#c00", "16px"]],
	[
		"a page's layer",
		{ css: "@layer p { html { font-size: 20px } :root { --accent: #c00 } }" },
		["#c00", "20px"],
	],
	[
		"a page over its look",
		{ look: ':root:not([data-scheme="dark"]) { --accent: #222 }', css: ":root { --accent: #c00 }" },
		["#c00", "16px"],
	],
	["a page's html size", { css: "html { font-size: 20px }" }, ["#00796d", "20px"]],
];

for (const [name, { look, css }, expected] of CASCADE) {
	test(`the host's sheet changes no cascade of the page's own: ${name}`, async () => {
		const file = await packedMdx(
			dir,
			name.replace(/\W+/g, "-"),
			`${look ? "---\nlook: ./own.css\n---\n\n" : ""}${css ? 'import "./page.css";\n\n' : ""}# Pump\n\nRun.\n`,
			{ ...(look ? { "own.css": look } : {}), ...(css ? { "page.css": css } : {}) },
		);
		const hosted = dir.path(`${name.replace(/\W+/g, "-")}-hosted.html`);
		writeFileSync(hosted, readFileSync(file, "utf8").replace("<head>", `<head>${host("light")}`));
		const read = `(() => { const s = getComputedStyle(document.documentElement); return [s.getPropertyValue("--accent"), s.fontSize]; })()`;
		for (const page of [file, hosted]) {
			const [accent, size] = await inPage(page, (cdp) => cdp.evaluate<string[]>(read));
			expect([accent?.replace(/light-dark\((#\w+),.*/, "$1"), size]).toEqual(expected);
		}
	}, 30_000);
}
