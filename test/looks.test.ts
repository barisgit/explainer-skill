import { afterAll, describe, expect, test } from "bun:test";
import { copyFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { lookFile, lookNames } from "../packages/core/src/looks.ts";
import { CORE_DIR, inPage, packedMdx, packMdx, scratch, type Viewport, WIDTHS } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const BASE = join(CORE_DIR, "kit/parts/theme/01-base.css");
const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** The top-level rules of a stylesheet without nesting: each one's prelude and its declarations. */
function rules(css: string): { prelude: string; body: string }[] {
	return [...withoutComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
		prelude: (m[1] ?? "").trim(),
		body: m[2] ?? "",
	}));
}

/** The light and dark hex values a stylesheet's :root gives `token` as light-dark(#light, #dark). */
function pair(css: string, token: string): [string, string] | undefined {
	const m = new RegExp(`${token}:\\s*light-dark\\((#[0-9a-f]+),\\s*(#[0-9a-f]+)\\)`, "i").exec(css);
	return m?.[1] && m[2] ? [m[1], m[2]] : undefined;
}

const channels = (hex: string) => {
	const h = hex.slice(1);
	const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
	return [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16) / 255);
};
const luminance = (hex: string) =>
	channels(hex)
		.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
		.reduce((sum, c, i) => sum + c * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);
const ratio = (a: string, b: string) => {
	const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
	return ((x ?? 0) + 0.05) / ((y ?? 0) + 0.05);
};

/** Each pair of colours below the contrast it needs, in a look's tokens (the kit's own where the look keeps them). */
function shortfalls(css: string): string[] {
	const base = readFileSync(BASE, "utf8");
	const value = (token: string) => pair(css, token) ?? pair(base, token);
	const needs: [string, string, number][] = [];
	for (const surface of ["--bg", "--surface", "--sunken", "--raised"]) {
		for (const text of ["--ink", "--muted", "--accent", "--info", "--ok", "--warn", "--bad"]) {
			needs.push([text, surface, 4.5]);
		}
		needs.push(["--rule-strong", surface, 3]);
	}
	needs.push(["--accent-ink", "--accent", 4.5]);
	return needs.flatMap(([fg, bg, need]) =>
		[0, 1].flatMap((scheme) => {
			const [f, b] = [value(fg)?.[scheme], value(bg)?.[scheme]];
			if (!f || !b) {
				return [`${fg} or ${bg} is not light-dark(#hex, #hex)`];
			}
			const r = ratio(f, b);
			return r < need
				? [`${fg} on ${bg} ${scheme ? "dark" : "light"}: ${r.toFixed(2)}:1, needs ${need}`]
				: [];
		}),
	);
}

describe("looks", () => {
	test("the kit has the looks the docs name", () => {
		expect(lookNames()).toEqual(["blueprint", "book", "instrument", "quiet"]);
	});

	test("a look of tokens alone (blueprint, book, quiet) sets only :root custom properties and @font-face rules", () => {
		for (const name of ["blueprint", "book", "quiet"]) {
			const found = rules(readFileSync(lookFile(name), "utf8")).flatMap(({ prelude, body }) => {
				if (prelude === "@font-face") {
					return [];
				}
				if (prelude !== ":root") {
					return [`${name}: ${prelude}`];
				}
				const stray = body
					.split(";")
					.map((d) => d.trim())
					.filter((d) => d && !d.startsWith("--"));
				return stray.map((d) => `${name}: ${d}`);
			});
			expect(found).toEqual([]);
		}
	});

	test("neutral paper and teal by default, warm paper and orange only by request", () => {
		const base = readFileSync(BASE, "utf8");
		expect(pair(base, "--bg")).toEqual(["#fff", "#000"]);
		expect(pair(base, "--accent")).toEqual(["#00796d", "#2dd4bf"]);
		const quiet = readFileSync(lookFile("quiet"), "utf8");
		expect(pair(quiet, "--bg")).toEqual(["#f7f4ee", "#0b0a09"]);
		expect(pair(quiet, "--accent")).toEqual(["#b93a05", "#ff8a3d"]);
	});

	test("text, role and accent colours read on every tone, in the kit's look and every other, light and dark", () => {
		expect(shortfalls("")).toEqual([]);
		for (const name of lookNames()) {
			expect([name, shortfalls(readFileSync(lookFile(name), "utf8"))]).toEqual([name, []]);
		}
	});

	test("pack takes a known look and fails an unknown one with the list", async () => {
		const { result } = await packMdx(dir, "look-neon", "---\nlook: neon\n---\n\n# T\n");
		expect([result.code, result.stderr.trim()]).toEqual([
			1,
			expect.stringContaining(
				"look-neon.mdx frontmatter: look takes blueprint, book, instrument, quiet (kit looks) or a stylesheet beside the page (look: ./look.css); leave it out for the kit's own look",
			),
		]);
	}, 30_000);

	test("a missing look file fails naming it", async () => {
		const { result } = await packMdx(dir, "look-missing", "---\nlook: ./nowhere.css\n---\n\n# T\n");
		expect([result.code, result.stderr]).toEqual([
			1,
			expect.stringContaining("look ./nowhere.css: no such file beside the page"),
		]);
	}, 30_000);

	test("a figure instrument restyles stays drawn at pack time, and a look beside a page whose path holds & packs", async () => {
		const body = `import { Plot, Slider } from "kit";\n\n# T\n\n<figure class="fig">\n<Plot label="Load" option={{ series: [{ name: "Load", type: "line", data: [[0, 1], [1, 2]] }] }} />\n<div class="controls"><Slider id="s" label="Load" min={0} max={2} step={1} value={1} text="1" /></div>\n</figure>\n`;
		const drawn = (file: string) =>
			(readFileSync(file, "utf8").match(/class="chart-drawn"/g) ?? []).length;
		const plain = await packedMdx(dir, "drawn-plain", body);
		const instrument = await packedMdx(
			dir,
			"drawn-instrument",
			`---\nlook: instrument\n---\n\n${body}`,
		);
		expect(drawn(plain)).toBeGreaterThan(0);
		expect(drawn(instrument)).toBe(drawn(plain));
		await packedMdx(dir, "a & b/page", "---\nlook: ./look.css\n---\n\n# T\n", {
			"a & b/look.css": ":root {\n\t--accent: light-dark(#0b6e4f, #6fd6a8);\n}\n",
		});
	}, 30_000);
});

describe("pages with a look", () => {
	test("a secondary button's edge is 3:1 on the page and in a figure, in every look, light and dark; a quiet one has none", async () => {
		const body = `# T\n\n<button type="button" class="btn">Reset</button> <button type="button" class="btn quiet">Undo</button>\n\n<figure class="fig"><div class="controls"><button type="button" class="btn">Measure</button></div></figure>\n`;
		for (const look of ["", ...lookNames()]) {
			const head = look && `---\nlook: ${look}\n---\n\n`;
			const output = await packedMdx(dir, `edge-${look || "neutral"}`, `${head}${body}`);
			await inPage(output, async (cdp) => {
				for (const scheme of ["light", "dark"]) {
					await cdp.send("Emulation.setEmulatedMedia", {
						features: [{ name: "prefers-color-scheme", value: scheme }],
					});
					const { edges, quiet } = await cdp.evaluate<{
						edges: string[][];
						quiet: string;
					}>(`(() => {
						const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
						const hex = (over, under) => { for (const c of [under, over]) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); } return "#" + [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((c) => c.toString(16).padStart(2, "0")).join(""); };
						const ground = (el) => { const c = getComputedStyle(el).backgroundColor; return c === "rgba(0, 0, 0, 0)" && el.parentElement ? ground(el.parentElement) : c; };
						const edges = [...document.querySelectorAll("[data-overview] .btn:not(.quiet)")].map((el) => { const g = ground(el.parentElement); return [hex(getComputedStyle(el).borderTopColor, g), hex(g, g)]; });
						return { edges, quiet: getComputedStyle(document.querySelector(".btn.quiet")).borderTopColor };
					})()`);
					expect(edges).toHaveLength(2);
					const ratios = edges.map(([edge = "", on = ""]) => ratio(edge, on));
					expect(Math.min(...ratios), `${look || "neutral"} ${scheme}`).toBeGreaterThanOrEqual(3);
					expect(quiet).toBe("rgba(0, 0, 0, 0)");
				}
			});
		}
	}, 60_000);

	test("only a page with a look carries its faces; blueprint's capitals keep cased words, book's text is STIX, figures stay Geist", async () => {
		const body = `import { Plot } from "kit";\n\n# Storage pays 120 kWh a day\n\nText with a <b data-tone="info">tone</b>.\n\n<Plot label="Load" option={{ categories: ["A", "B"], series: [{ name: "Load", type: "bar", data: [1, 2] }] }} />\n\n## Peak at 5 MHz\n\n| A | B | C |\n|---|---|---|\n| 1 | 2 | 3 |\n`;
		const pages = {
			plain: await packedMdx(dir, "look-plain", body),
			blueprint: await packedMdx(dir, "look-blueprint", `---\nlook: blueprint\n---\n\n${body}`),
			book: await packedMdx(dir, "look-book", `---\nlook: book\n---\n\n${body}`),
		};
		const fonts = (file: string) =>
			(readFileSync(file, "utf8").match(/data:font\/woff2;base64/g) ?? []).length;
		// Geist and Geist Mono on every page; Barlow Condensed's two files, or STIX Two Text upright and italic, on top.
		expect([fonts(pages.plain), fonts(pages.blueprint), fonts(pages.book)]).toEqual([2, 4, 4]);
		const seen = (file: string) =>
			inPage(file, (cdp) =>
				cdp.evaluate<string[]>(
					`document.fonts.ready.then(() => {
						const face = (sel) => getComputedStyle(document.querySelector(sel)).fontFamily.split(",")[0].replaceAll('"', "");
						const tone = getComputedStyle(document.querySelector("[data-tone]")).color;
						const probe = document.createElement("i");
						probe.style.color = "var(--info)";
						document.body.append(probe);
						const info = getComputedStyle(probe).color;
						return [face("h1"), getComputedStyle(document.querySelector("h1")).textTransform, document.querySelector("h1 .cased")?.textContent ?? "-", face("main p"), face("td"), face(".plot, .chart") , String(tone === info)];
					})`,
					true,
				),
			);
		expect(await seen(pages.plain)).toEqual([
			"Geist",
			"none",
			"-",
			"Geist",
			"Geist",
			"Geist",
			"true",
		]);
		expect(await seen(pages.blueprint)).toEqual([
			"Barlow Condensed",
			"uppercase",
			"kWh",
			"Geist",
			"Geist",
			"Geist",
			"true",
		]);
		expect(await seen(pages.book)).toEqual([
			"STIX Two Text",
			"none",
			"-",
			"STIX Two Text",
			"Geist",
			"Geist",
			"true",
		]);
	}, 60_000);

	test("a page's own look: tokens the kit derives follow it, its font is embedded, its rules beat the kit's and lose to the page's", async () => {
		copyFileSync(join(CORE_DIR, "kit/fonts/stix-two-text-latin.woff2"), dir.path("face.woff2"));
		const look = `:root {\n\t--accent: light-dark(#0b6e4f, #6fd6a8);\n\t--font-display: "Face", serif;\n\t--display-case: uppercase;\n}\n@font-face {\n\tfont-family: "Face";\n\tsrc: url("./face.woff2") format("woff2");\n}\n.compare th {\n\tletter-spacing: 0.25em;\n\tcolor: rgb(1, 2, 3);\n}\n`;
		const body = `import "./own-look-page.css";\n\n# Storage in kWh\n\n| A | B | C |\n|---|---|---|\n| 1 | 2 | 3 |\n`;
		const file = await packedMdx(dir, "own-look", `---\nlook: ./own-look.css\n---\n\n${body}`, {
			"own-look.css": look,
			"own-look-page.css": "th {\n\tcolor: rgb(4, 5, 6);\n}\n",
		});
		const html = readFileSync(file, "utf8");
		expect([
			(html.match(/data:font\/woff2;base64/g) ?? []).length,
			html.includes("@layer look"),
		]).toEqual([3, true]);
		const seen = await inPage(file, (cdp) =>
			cdp.evaluate<string[]>(
				`document.fonts.ready.then(() => {
					const colour = (value) => {
						const probe = document.createElement("i");
						probe.style.color = value;
						document.body.append(probe);
						return getComputedStyle(probe).color;
					};
					const accent = "light-dark(#0b6e4f, #6fd6a8)";
					const th = getComputedStyle(document.querySelector(".compare th"));
					const h1 = getComputedStyle(document.querySelector("h1"));
					return [
						String(colour("var(--accent-soft)") === colour("color-mix(in oklab, " + accent + " 13%, var(--surface))")),
						String(colour("var(--accent)") === colour(accent)),
						h1.fontFamily.split(",")[0].replaceAll('"', ""),
						document.querySelector("h1 .cased")?.textContent ?? "-",
						th.letterSpacing,
						th.color,
					];
				})`,
				true,
			),
		);
		expect(seen).toEqual(["true", "true", "Face", "kWh", "3.25px", "rgb(4, 5, 6)"]);
	}, 60_000);
});

test("instrument's corner marks stay in a screen's margin, and scrollytelling's text has no plate behind it", async () => {
	const steps = (first: string, last: string) =>
		`<Stepper label="Steps" captions={["One.", "Two."]} refs={["${first}", "${last}"]}>\n\n\`\`\`mermaid\nflowchart TB\n\t${first}[Start] --> ${last}[End]\n\`\`\`\n\n</Stepper>`;
	const body = `import { Plot, Slider, Stepper } from "kit";\nimport { Fall } from "./look-parts-fall.tsx";\n\n# T\n\n<figure class="fig">\n<Plot label="Load" option={{ legend: true, series: [{ name: "Load", type: "line", data: [[0, 1], [1, 2]] }] }} />\n<div class="controls"><Slider id="s" label="Load" min={0} max={2} step={1} value={1} text="1" /></div>\n</figure>\n\n<Fall />\n\n${steps("a", "b")}\n\n<div class="scrolly">\n\n${steps("c", "d")}\n\n</div>\n`;
	const file = await packedMdx(dir, "look-parts", `---\nlook: instrument\n---\n\n${body}`, {
		"look-parts-fall.tsx": `"use client";\nimport { Sim } from "kit";\nexport const Fall = () => <Sim label="Fall" params={[{ id: "g", label: "g", range: [1, 10, 1], value: 9 }]} draw={({ dot }) => dot(10, 10)} />;\n`,
	});
	const seen = (viewport: Viewport) =>
		inPage(
			file,
			(cdp) =>
				cdp.evaluate<{ screens: string[]; plates: string[] }>(`(() => {
					const marks = (el) => getComputedStyle(el).backgroundImage !== "none";
					const reach = 20; // px the marks reach in from the corners
					const screens = [...document.querySelectorAll(".fig > :is(.chart, .plot, [data-stage], .mermaid)")].map((el) => {
						const kept = parseFloat(getComputedStyle(el).paddingTop) >= reach;
						return el.className.split(" ")[0] + (marks(el) ? (kept ? ": marks in the margin" : ": marks over the drawing") : ": no marks");
					});
					const plates = [...document.querySelectorAll("[data-stepper]")].map((el) => getComputedStyle(el).backgroundColor === "rgba(0, 0, 0, 0)" ? "none" : "plate");
					return { screens, plates };
				})()`),
			viewport,
		);
	const screens = [
		"chart: no marks",
		"stage: no marks",
		"mermaid: marks in the margin",
		"mermaid: marks in the margin",
	];
	const [desktop, phone] = await Promise.all(WIDTHS.map(seen));
	expect(desktop).toEqual({ screens, plates: ["plate", "none"] });
	expect(phone).toEqual({ screens, plates: ["plate", "plate"] });
}, 60_000);

describe("a look's prose", () => {
	test("a look's prose face and scale reach running text alone: figures, captions, tables, controls, keys, cards and outlines stay in the kit's face at their size", async () => {
		const body = `import { Plot, Question, Records, Stepper } from "kit";

# Queue at noon

<p id="text">Orders wait <button type="button" class="btn">Serve</button> <span data-ref="till">2</span></p>

- An item

  | A | B | C |
  |---|---|---|
  | 1 | 2 | <ul><li>cell</li></ul> |

\`\`\`mermaid tag:till=2
flowchart LR
	line["Line"] --> till["Till"]
\`\`\`

<Question name="why" legend="Why?">Orders arrive faster than one barista serves them.</Question>

<Question name="unit" legend="Energy?" options={["kW", "kWh"]} answer="kWh">A bare explanation.</Question>

<Stepper captions={["One", <p>Two</p>]}><p>Stage</p></Stepper>

<figure class="fig"><h3>Load</h3><Plot legend label="Load" option={{ legend: true, series: [{ name: "in", type: "line", data: [[0, 1], [1, 2]] }, { name: "out", type: "line", data: [[0, 2], [1, 1]] }] }} /><div class="fig-side"><p>Side</p></div><figcaption><p>Caption</p></figcaption></figure>

<Records id="board" data={[{ id: "a", title: "Menu", status: "todo" }]} idField="id" fields={{ id: { label: "Id", kind: "text" }, title: { label: "Task", kind: "text" }, status: { label: "Status", kind: "category", values: [{ value: "todo", label: "To do" }] } }} columns={["title"]} groupBy={["status"]} views={["board"]} />

<Records id="outline" data={[{ id: "a", title: "Menu", status: "todo", more: "Print it." }]} idField="id" detail="more" fields={{ id: { label: "Id", kind: "text" }, title: { label: "Task", kind: "text" }, more: { label: "More", kind: "text" }, status: { label: "Status", kind: "category", values: [{ value: "todo", label: "To do" }] } }} columns={["title"]} groupBy={["status"]} views={["tree"]} open={true} />

<div class="tree" id="fold"><details open><summary><span>Open</span></summary><div><p>At six.</p></div></details></div>
`;
		const file = await packedMdx(dir, "look-faces", `---\nlook: book\n---\n\n${body}`);
		const seen = await inPage(file, (cdp) =>
			cdp.evaluate<Record<string, string>>(`(() => Object.fromEntries(${JSON.stringify([
				"#text",
				"main ul > li",
				"details.answer > .explain",
				".self-check > .explain",
				"[data-captions] > li",
				"[data-captions] p",
				"#text .btn",
				"#text [data-tag]",
				"li table td",
				"td li",
				"[data-stepper] > p",
				".self-check > p",
				".fig > h3",
				".plot-legend li",
				".fig-side p",
				"figcaption p",
				".lane li",
				".lane-head p",
				"#outline details p",
				"#fold p",
			])}.map((selector) => {
				const el = document.querySelector(selector);
				if (!el) return [selector, "not on the page"];
				const s = getComputedStyle(el);
				return [selector, s.fontFamily.split(",")[0].replaceAll('"', "") + " " + Math.round(parseFloat(s.fontSize) * 100) / 100];
			})))()`),
		);
		expect(seen).toEqual({
			"#text": "STIX Two Text 18.56",
			"main ul > li": "STIX Two Text 18.56",
			"details.answer > .explain": "STIX Two Text 18.56",
			".self-check > .explain": "STIX Two Text 18.56",
			"[data-captions] > li": "STIX Two Text 18.56",
			"[data-captions] p": "STIX Two Text 18.56",
			"#text .btn": "Geist 13",
			"#text [data-tag]": "Geist 13",
			"li table td": "Geist 16",
			"td li": "Geist 16",
			"[data-stepper] > p": "Geist 16",
			".self-check > p": "Geist 16",
			".fig > h3": "Geist 16",
			".plot-legend li": "Geist 13",
			".fig-side p": "Geist 13",
			"figcaption p": "Geist 13",
			".lane li": "Geist 13",
			".lane-head p": "Geist 16",
			"#outline details p": "Geist 16",
			"#fold p": "Geist 16",
		});
	}, 60_000);
});

test("instrument rings and lights a knob in its handle's tone, and leaves one without a tone in the look's own", async () => {
	const file = await packedMdx(
		dir,
		"look-knobs",
		`---
look: instrument
---
import { Sim } from "kit";
import { draw, knobs } from "./knobs.ts";

# Knobs

<Sim id="k" label="Two knobs" params={[{ id: "a", label: "A", range: [0, 1, 0.1] }, { id: "b", label: "B", range: [0, 1, 0.1] }]} draw={draw} handles={knobs} />
`,
		{
			"knobs.ts": `"use client";
export const draw = () => {};
export const knobs = () => [
	{ param: "a", rail: [40, 40, 200, 40], tone: "info" },
	{ param: "b", rail: [40, 90, 200, 90] },
];
`,
		},
	);
	await inPage(file, async (cdp) => {
		const [toned, plain, info] = await cdp.evaluate<[string, string, string]>(
			`(() => { const lit = (k) => getComputedStyle(k, "::after").backgroundColor + getComputedStyle(k, "::before").boxShadow; const p = document.createElement("i"); p.style.color = "var(--info)"; document.body.append(p); return [...[...document.querySelectorAll("#k .knob")].map(lit), getComputedStyle(p).color]; })()`,
		);
		expect(toned.split(info).length).toBe(3);
		expect(plain).not.toContain(info);
	});
});
