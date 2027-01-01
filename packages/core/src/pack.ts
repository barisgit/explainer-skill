import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { classCollisions } from "./collisions.ts";
import { dataUri } from "./data-uri.ts";
import { fixWindowHeights, type PackOptions } from "./embed-mode.ts";
import { safeScript, unescapeHtml } from "./escape.ts";
import { idProblems } from "./ids.ts";
import { type InlineBuild, inlineResult } from "./inline.ts";
import type { InlineResult } from "./inline-types.ts";
import { kitFiles, kitPath, pageFile, readKitText } from "./kit.ts";
import { literalLinkWarnings } from "./link-probes.ts";
import { findLoads, type Load } from "./loads.ts";
import { lookLayer } from "./looks.ts";
import { mdxPage } from "./mdx/page.ts";
import { renderMermaid } from "./mermaid.ts";
import { PackError } from "./pack-error.ts";
import { type FileRead, pathSpec } from "./page-files.ts";
import { placeRecalls } from "./recalls.ts";
import { type PlacedRecord, writeRefStates } from "./ref-states.ts";
import { renderSchematic } from "./schematic/index.ts";
import { themeSvgImages } from "./svg-theme.ts";
import { markTagMentions } from "./tags.ts";

const IMPORT_FIX = 'import that stylesheet from the page instead (import "./other.css")';

const isRemote = (ref: string) => /^(https?:)?\/\//i.test(ref);
const isInline = (ref: string) => /^(data:|#|about:|javascript:)/i.test(ref);

/** The path a local reference names: `kit:name` points into the CLI's kit/, anything else is relative to `baseDir`. */
const refPath = (ref: string, baseDir: string): string =>
	ref.startsWith("kit:") ? kitPath(ref.slice(4)) : resolve(baseDir, ref.split(/[?#]/)[0] ?? ref);

/** Resolves a local reference to an existing file, or throws a PackError naming it. */
function locate(ref: string, baseDir: string): string {
	const path = refPath(ref, baseDir);
	if (!existsSync(path)) {
		const hint = ref.startsWith("kit:") ? ` (kit has: ${kitFiles().join(", ")})` : "";
		throw new PackError(`missing file: ${ref}${hint}`);
	}
	return path;
}

/** A CSS url(): its value in double quotes, single quotes or bare. */
const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']+))\s*\)/gi;

/** Inlines `url(...)` assets, found by `file`, and rejects `@import` and remote URLs, so no stylesheet reaches the network. */
function inlineCss(css: string, file: (ref: string) => string, from: string): string {
	if (/@import/i.test(css)) {
		throw new PackError(`@import in ${from}: ${IMPORT_FIX}`);
	}
	// A quoted value is matched whole, so a url() inside it (an SVG data URI's url(%23marker)) stays part of its text.
	return css.replace(CSS_URL, (whole, double?: string, single?: string, bare?: string) => {
		const ref = (double ?? single ?? bare ?? "").trim();
		if (isInline(ref)) {
			return whole;
		}
		if (isRemote(ref)) {
			throw new PackError(`remote url(${ref}) in ${from}`);
		}
		return `url("${dataUri(file(ref))}")`;
	});
}

const DATA_REF = /\bdata-ref="([^"]*)"/g;
const refsIn = (markup: string) =>
	[...markup.matchAll(DATA_REF)].flatMap((m) => (m[1] ?? "").split(/\s+/).filter(Boolean));

const STEPPED = `a diagram steps through its parts' refs, not data-steps: drop the attribute, put the diagram in a Stepper and name the refs each step shows in its refs (kit Stepper)`;

/** Where a number tag was first given: the tag and its mermaid block. */
type TagSource = { tag: string; block: number };

/**
 * Adds block `n`'s number tags to `seen`, the page's so far; returns a problem for each node id an earlier block tags with
 * another number. The same number again is fine: one part may appear in several drawings.
 */
function collectTags(tags: Map<string, string>, n: number, seen: Map<string, TagSource>): string[] {
	const problems: string[] = [];
	for (const [id, tag] of tags) {
		const earlier = seen.get(id);
		if (earlier && earlier.tag !== tag) {
			problems.push(
				`mermaid block ${n}: tag:${id}=${tag}, but mermaid block ${earlier.block} tags ${id} ${earlier.tag}; give ${id} the same number in every drawing`,
			);
		}
		seen.set(id, earlier ?? { tag, block: n });
	}
	return problems;
}

/**
 * Replaces the source of every `pre.mermaid` (or `div.mermaid`) block with its rendered diagram in a `div`: an SVG whose
 * colours follow the page's tokens (theme.css maps them), so light and dark need no second copy, then the phone copy when
 * renderMermaid makes one. The source is the block's text, decoded, as Mermaid reads it in a browser: a ```mermaid fence
 * becomes such a block with its source escaped, so a `<br>` in a label breaks the line, and its meta as data-meta. Syntax errors, unsupported types and data-steps or data-step on a block (a diagram steps through refs)
 * are returned as problems, as is a node id an earlier block tags with another number. `diagramRefs` collects every part id,
 * `diagramTags` every number tag by node id with the block that gave it. Fixed node paint is a warning.
 */
function renderMermaidBlocks(
	html: string,
	problems: string[],
	warnings: string[],
	diagramRefs: Set<string>,
	diagramTags: Map<string, TagSource>,
): Promise<string> {
	let blocks = 0;
	let source: string[] = [];
	return new HTMLRewriter()
		.on("pre.mermaid, div.mermaid", {
			element(el) {
				const n = ++blocks;
				if (el.hasAttribute("data-steps") || el.hasAttribute("data-step")) {
					problems.push(`mermaid block ${n}: ${STEPPED}`);
				}
				const parts: string[] = [];
				source = parts;
				const meta = unescapeHtml(el.getAttribute("data-meta") ?? "");
				el.removeAttribute("data-meta");
				el.tagName = "div";
				el.onEndTag((end) => {
					const diagram = renderMermaid(unescapeHtml(parts.join("")), n - 1, meta);
					if (diagram instanceof Error) {
						return void problems.push(`mermaid block ${n}: ${diagram.message}`);
					}
					for (const id of diagram.refs) {
						diagramRefs.add(id);
					}
					problems.push(...collectTags(diagram.tags, n, diagramTags));
					warnings.push(...diagram.warnings.map((warning) => `mermaid block ${n}: ${warning}`));
					end.before(diagram.svg + (diagram.phone ?? ""), { html: true });
				});
			},
			text(chunk) {
				source.push(chunk.text);
				chunk.remove();
			},
		})
		.transform(new Response(html))
		.text();
}

/**
 * Replaces the source of every `pre.schematic` block with its drawing in a `div`: one SVG in `currentColor`, so the page's
 * tokens colour it. A block with any problem (a parse error, a wire through a part, a label far from its part) fails the pack
 * with the problems naming their netlist lines. `diagramRefs` collects every part and net name.
 */
function renderSchematicBlocks(
	html: string,
	problems: string[],
	diagramRefs: Set<string>,
): Promise<string> {
	let blocks = 0;
	let source: string[] = [];
	return new HTMLRewriter()
		.on("pre.schematic", {
			element(el) {
				const n = ++blocks;
				const parts: string[] = [];
				source = parts;
				el.tagName = "div";
				el.onEndTag((end) => {
					const drawing = renderSchematic(unescapeHtml(parts.join("")));
					problems.push(...drawing.problems.map((p) => `schematic block ${n}: ${p}`));
					for (const id of drawing.refs) {
						diagramRefs.add(id);
					}
					end.before(drawing.svg, { html: true });
				});
			},
			text(chunk) {
				source.push(chunk.text);
				chunk.remove();
			},
		})
		.transform(new Response(html))
		.text();
}

/**
 * data-ref values the author wrote that nothing else carries: a typo, or a link to nothing. Diagram parts count as partners, and
 * a ref a Stepper or Explore names (`stated`) is addressed by it.
 */
function loneRefs(source: string, diagramRefs: Set<string>, stated: Set<string>): string[] {
	const counts = new Map<string, number>();
	for (const ref of refsIn(source)) {
		counts.set(ref, (counts.get(ref) ?? 0) + 1);
	}
	return [...counts]
		.filter(([ref, count]) => count === 1 && !diagramRefs.has(ref) && !stated.has(ref))
		.map(([ref]) => ref);
}

/**
 * The rewriter that inlines local CSS, scripts, images and fonts; every remote or unreadable reference is added to `problems`
 * instead of throwing, so one run reports them all. Every reference it follows is added to `reads`, but for the stylesheets the
 * shell links, which the page names by its imports and look. Every stylesheet, `<style>` and style attribute goes through `restyle`.
 */
function inliningRewriter(
	baseDir: string,
	problems: string[],
	reads: FileRead[],
	restyle: (css: string) => string,
): HTMLRewriter {
	const read = (ref: string, to: string, from?: string): string => {
		if (!ref.startsWith("kit:")) {
			const spec = pathSpec(ref.split(/[?#]/)[0] ?? ref);
			reads.push({ ...(from ? { from } : {}), spec, to });
		}
		return to;
	};
	const locateRead = (ref: string) => read(ref, locate(ref, baseDir));
	const attempt = <T>(fn: () => T, fallback: T): T => {
		try {
			return fn();
		} catch (e) {
			if (!(e instanceof PackError)) {
				throw e;
			}
			problems.push(e.message);
			return fallback;
		}
	};
	return new HTMLRewriter()
		.on("link[rel~=stylesheet][href]", {
			element(el) {
				// The shell writes hrefs entity-escaped (a path may hold &).
				const href = unescapeHtml(el.getAttribute("href") ?? "");
				if (isRemote(href)) {
					return void problems.push(`remote stylesheet: ${href}`);
				}
				const path = attempt(() => locate(href, baseDir), "");
				if (path) {
					if (!el.hasAttribute("data-imported") && !el.hasAttribute("data-look")) {
						read(href, path);
					}
					// readKitText puts kit:theme.css's parts in front of it, all in @layer kit; a look goes in @layer look, after it; a
					// page's own stylesheet is read as it is.
					const css = el.hasAttribute("data-look")
						? lookLayer(readFileSync(path, "utf8"))
						: readKitText(path);
					const file = (ref: string) => read(ref, locate(ref, dirname(path)), path);
					el.replace(`<style>${inlineCss(restyle(css), file, href)}</style>`, { html: true });
				}
			},
		})
		.on("script[src]", {
			element(el) {
				const src = el.getAttribute("src") ?? "";
				if (isRemote(src)) {
					return void problems.push(`remote script: ${src}`);
				}
				const path = attempt(() => locateRead(src), "");
				if (!path) {
					return;
				}
				const type = el.getAttribute("type");
				const { text, deflate } = pageFile(path);
				el.replace(
					`<script${type ? ` type="${type}"` : ""}${deflate ? ` data-deflate="${deflate}"` : ""}>${safeScript(text)}</script>`,
					{ html: true },
				);
			},
		})
		.on("img[src], source[src], video[poster], image[href], link[rel~=icon][href]", {
			element(el) {
				for (const attr of ["src", "poster", "href"]) {
					const ref = el.getAttribute(attr);
					if (!ref || isInline(ref)) {
						continue;
					}
					if (isRemote(ref)) {
						problems.push(`remote ${el.tagName}: ${ref}`);
					} else {
						el.setAttribute(
							attr,
							attempt(() => dataUri(locateRead(ref)), ref),
						);
					}
				}
			},
		})
		.on("img[srcset], source[srcset]", {
			element: (el) =>
				void problems.push(
					`<${el.tagName} srcset> is not inlined: use src with one local image (srcset="${el.getAttribute("srcset")}")`,
				),
		})
		.on("[style]", {
			element(el) {
				const style = el.getAttribute("style") ?? "";
				const inlined = attempt(
					() => inlineCss(restyle(style), locateRead, "a style attribute"),
					style,
				);
				if (inlined !== style) {
					el.setAttribute("style", inlined);
				}
			},
		})
		.on("iframe[src], audio[src], video[src], track[src], embed[src], object[data]", {
			element: (el) =>
				void problems.push(`<${el.tagName}> loads a separate resource; embed its content instead`),
		})
		.on("style", {
			text(chunk) {
				if (chunk.text) {
					chunk.replace(
						attempt(() => inlineCss(restyle(chunk.text), locateRead, "<style>"), chunk.text),
						{ html: true },
					);
				}
			},
		});
}

const DIAGRAM_COLOURS =
	"a packed page loads nothing, so give style, classDef and linkStyle colours (fill:#e33) or kit tokens (fill:var(--accent))";

/** A problem findLoads reports, as the author fixes it; one in a diagram points to the Mermaid style syntax. */
function loadMessage({ origin, kind, target }: Load): string {
	if (origin.block && kind !== "unreadable" && kind !== "entity") {
		return `mermaid block ${origin.block}: the diagram references ${target}; ${DIAGRAM_COLOURS}`;
	}
	const remote = isRemote(target);
	switch (kind) {
		case "url":
			return `remote url(${target}) in ${origin.label}`;
		case "local":
			return `url(${target}) in ${origin.label} is not inlined: write url() without CSS escapes so pack can inline it`;
		case "import":
			return `@import in ${origin.label}: ${IMPORT_FIX}`;
		case "href":
			return remote
				? `remote ${origin.label}: ${target}`
				: `${origin.label} loads ${target}: put what it points to in the page and point at its #id`;
		case "entity":
			return `${origin.label} uses the HTML entity ${target}, which pack does not read: write the character itself`;
		case "unreadable":
			return `pack cannot read the CSS in ${origin.label} (${target}), so it cannot tell what that CSS loads: fix the CSS`;
	}
}

/**
 * Packs an .mdx page into one HTML file: it is compiled and prerendered (mdx/page.ts), then goes through `packPage`.
 * Throws PackError listing everything the author must fix; `warnings` are the frontmatter's, then the HTML pass's; `reads` are the
 * files it was made of, which `embedSource` (page-source.ts) puts in it. `options.embed` packs it for a host's iframe instead
 * (@fig/embed's mountFig). With `inline: true`, serve the returned `module` as JavaScript instead: its `mount` installs
 * the trusted lesson, including `html` and `css`, directly in a host's document. One lesson at a time; no embed or chrome.
 */
export function pack(
	mdxPath: string,
	options: PackOptions & { inline: true },
): Promise<InlineResult & { reads: FileRead[] }>;
export function pack(
	mdxPath: string,
	options?: PackOptions,
): Promise<{ html: string; warnings: string[]; reads: FileRead[] }>;
export async function pack(
	mdxPath: string,
	options: PackOptions = {},
): Promise<{ html: string; warnings: string[]; reads: FileRead[] }> {
	if (options.inline && (options.embed || options.chrome)) {
		throw new PackError("inline lessons have no iframe: omit embed and chrome");
	}
	let inline: InlineBuild | undefined;
	const path = resolve(mdxPath);
	const warnings: string[] = [];
	// The page draws its diagrams before it chooses its kit scripts, so diagram parts bring link.js.
	const packed = await packPage(
		dirname(path),
		async (drawDiagrams) => {
			const page = await mdxPage(path, drawDiagrams, options);
			inline = page.inline;
			warnings.push(...page.warnings);
			return page;
		},
		options,
	);
	return {
		...packed,
		...(inline && (await inlineResult(packed.html, inline))),
		warnings: [...warnings, ...packed.warnings],
	};
}

/**
 * Everything after prerendering: the page `render` returns (it draws the Mermaid blocks with the function it is given, in this
 * process), with the records its filled Views drew, becomes one HTML file with local CSS, scripts, images and fonts inlined, relative to `baseDir`. Authors reach it only
 * through `pack`; the kit runtime tests hand it hand-written HTML. Throws PackError listing every remaining network dependency
 * (remote src/href/url(), srcset, and anything findLoads finds in the finished page) and every diagram that fails to render,
 * then, once those are fixed, what is wrong with the recalls (recalls.ts, which also places each Recall's text at its Terms),
 * every ref a Stepper or Explore names that no element carries (ref-states.ts, which also writes the starting states) and every
 * id the finished page has on more than one element.
 * `warnings` lists Recalls no Term mentions, mentions that say another number than their part's tag (tags.ts), links that go nowhere and page classes the
 * kit styles too (see classCollisions). `reads` adds the files it inlined to those `render` read.
 */
export async function packPage(
	baseDir: string,
	render: (
		drawDiagrams: (html: string) => Promise<string>,
	) => Promise<{ html: string; records?: PlacedRecord[]; reads?: FileRead[] }>,
	options: PackOptions = {},
): Promise<{ html: string; warnings: string[]; reads: FileRead[] }> {
	const problems: string[] = [];
	const diagramWarnings: string[] = [];
	const diagramRefs = new Set<string>();
	const diagramTags = new Map<string, TagSource>();
	const {
		html: rendered,
		records,
		reads = [],
	} = await render(async (html) =>
		renderSchematicBlocks(
			await renderMermaidBlocks(html, problems, diagramWarnings, diagramRefs, diagramTags),
			problems,
			diagramRefs,
		),
	);
	const recalls = await placeRecalls(rendered);
	const { html: source, warnings: tagWarnings } = await markTagMentions(
		recalls.html,
		new Map([...diagramTags].map(([id, { tag }]) => [id, tag])),
	);
	// A ControlLoop already carries its generated parts in the prerendered SVG. As with
	// Mermaid and schematics, only the refs the author wrote need a partner.
	const inlined = await inliningRewriter(
		baseDir,
		problems,
		reads,
		options.embed ? fixWindowHeights : (css) => css,
	)
		.on("svg[data-control-loop] g[data-ref]", {
			element(el) {
				const ref = el.getAttribute("data-ref");
				if (ref) {
					diagramRefs.add(ref);
				}
			},
		})
		.transform(new Response(source))
		.text();
	const states = await writeRefStates(await themeSvgImages(inlined), records);
	const html = states.html;
	// The inliner names the loads it sees as written; findLoads also finds the escaped ones, so the same load can come twice.
	const all = [...new Set([...problems, ...(await findLoads(html)).map(loadMessage)])];
	if (all.length) {
		const remote = all.some((p) => !/^(mermaid|schematic) block/.test(p));
		throw new PackError(
			`${all.map((p) => `- ${p}`).join("\n")}${remote ? "\nFix: save remote files next to the page and import or reference them relatively." : ""}`,
		);
	}
	const unaddressed = [...recalls.problems, ...states.problems, ...(await idProblems(html))];
	if (unaddressed.length) {
		throw new PackError(unaddressed.map((p) => `- ${p}`).join("\n"));
	}
	const warnings = [
		...diagramWarnings,
		...recalls.warnings,
		...tagWarnings,
		...(await literalLinkWarnings(html)),
		...loneRefs(source, diagramRefs, states.named).map(
			(ref) => `data-ref="${ref}" is the only element with that ref, so it links to nothing`,
		),
		...(await classCollisions(source, (href) => {
			const path = isRemote(href) ? "" : refPath(href, baseDir);
			return path && existsSync(path) ? path : undefined;
		})),
	];
	return { html, warnings, reads };
}
