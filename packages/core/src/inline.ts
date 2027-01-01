/** The inline shell. Only the fragment and styles go through packPage; no document boot scripts or page storage. */
import type { IslandData } from "../kit/islands/server.ts";
import { inlineCss } from "./inline-css.ts";
import { kitPath, readKitText } from "./kit.ts";
import type { Frontmatter } from "./mdx/compile.ts";
import type { KitScript } from "./mdx/kit-scripts.ts";
import { PackError } from "./pack-error.ts";

interface Client {
	needed: Set<KitScript>;
	code: string;
	islands: IslandData[];
}
export interface InlineBuild extends Client {
	front: Frontmatter;
}

/** Remove document chrome before the shared pack pass; the host supplies the title and navigation. */
export async function inlinePage(
	front: Frontmatter,
	body: string,
	styles: string[],
	warnings: string[],
	unreported: boolean,
	client: Client,
) {
	if (front.navigation === "tabs" || body.includes("<explainer-view>")) {
		throw new PackError("inline lessons have one overview: remove tabs and Views or use an iframe");
	}
	if (front.reply || front.replyTo) {
		throw new PackError("inline lessons leave answers to the host: omit reply and replyTo");
	}
	if (client.needed.has("scrolly.js")) {
		throw new PackError(
			"inline lessons use the host's scroll: use a plain Stepper instead of scrolly",
		);
	}
	const ids = new Set<string>();
	const links = new Set<string>();
	const bare = await new HTMLRewriter()
		.on("[id]", {
			element(el) {
				ids.add(el.getAttribute("id") ?? "");
			},
		})
		.on('a[href^="#"]', {
			element(el) {
				const href = el.getAttribute("href");
				if (href && href.length > 1) {
					links.add(href);
				}
			},
		})
		.on("[data-overview] > .masthead", { element: (el) => void el.remove() })
		.on("[data-note], [data-reply]:not(fieldset)", {
			element() {
				unreported = true;
			},
		})
		.on("script, .records, [data-view]", {
			element(el) {
				throw new PackError(
					`inline lessons do not support ${el.tagName === "script" ? "script tags; use a client component" : "Records or Views; use an iframe"}`,
				);
			},
		})
		.transform(new Response(body))
		.text();
	if (front.navigation === "sidebar") {
		const missing = [...links].filter((href) => {
			try {
				return !ids.has(decodeURIComponent(href.slice(1)));
			} catch {
				return true;
			}
		});
		warnings.push(
			"inline lesson: the host replaces the sidebar and search" +
				(missing.length ? `; add explicit IDs for ${missing.join(", ")}` : ""),
		);
	}
	if (unreported) {
		warnings.push(
			"inline lesson: only Question answers reach the host; omit notes and extra data-reply fields",
		);
	}
	if (client.islands.length !== (bare.match(/<!--island:\d+-->/g)?.length ?? 0)) {
		throw new PackError("inline lessons omit the title: put client components below it");
	}
	return {
		html: `${styles.join("\n")}\n<main class="page">${bare}</main>`,
		inline: { ...client, front },
	};
}

/** Each classic kit script writes to a private object, just as runKitPart does at pack time. ECharts writes globalThis. */
function install(needed: Set<KitScript>) {
	const scripts: KitScript[] = ["charts.js", "plot.js", "steps.js", "code.js", "viewer.js"];
	const library = needed.has("echarts.js")
		? `((globalThis) => {\n${readKitText(kitPath("echarts.js"))}\n})(figRuntime);`
		: "";
	const code = scripts
		.filter((name) => needed.has(name))
		.map((name) => readKitText(kitPath(name)))
		.join("\n");
	return `${library}
const echarts = figRuntime.echarts;
((window) => {
${readKitText(kitPath("parts/views/place.js"))}
${code}
})(figRuntime);`;
}

/** A fresh bundle invocation per mount also gives Preact, the page's client modules and shared Controls a fresh lifetime. */
export async function inlineResult(packed: string, { front, code, needed, islands }: InlineBuild) {
	const styles: string[] = [];
	const body = await new HTMLRewriter()
		.on("style", {
			element(el) {
				el.remove();
				styles.push("\n");
			},
			text(chunk) {
				styles.push(chunk.text);
			},
		})
		.transform(new Response(packed))
		.text();
	const html = body.trim();
	const css = inlineCss(styles.join(""));
	const { lang, scheme, labels } = front;
	const module = `export const html = ${JSON.stringify(html)};
export const css = ${JSON.stringify(css)};
export function mount(container, options = {}) {
const lesson = { html, css, ...${JSON.stringify({ lang, scheme })}, islands: JSON.parse(${JSON.stringify(JSON.stringify(islands))}) };
const figRuntime = {lang:lesson.lang, kitLabels:${JSON.stringify(labels)}, setTimeout: window.setTimeout.bind(window), __figScopedSteps:true};
function install(root, signal) {
figRuntime.__figInline = {root, signal};
${install(needed)}
return figRuntime;
}
let mounted;
const figBoot = (run, modules) => { mounted = run(container, options, lesson, modules, install); };
${code}
return mounted;
}`;
	return { html, css, module };
}
