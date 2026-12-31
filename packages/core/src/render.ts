/**
 * The drawings pack makes of a page's fences and formulas, each a function from source text to markup, with no DOM and no file
 * access. The page that shows them brings the kit's styles: theme.css, math.css for formulas, code.css for code.
 */
import type { ElementContent } from "hast";
import { escapeHtml } from "./escape.ts";
import { highlightedLines } from "./mdx/code.ts";

export { mathMarkup as renderMath } from "./mdx/math.ts";
export { type Diagram, renderMermaid } from "./mermaid.ts";
export { PackError } from "./pack-error.ts";
export { renderSchematic, type Schematic } from "./schematic/index.ts";

/** The spans of a drawn fence as HTML: text, and elements with the class and style code.ts gives them. */
const spansHtml = (nodes: ElementContent[]): string =>
	nodes
		.map((node) => {
			if (node.type !== "element") {
				return node.type === "text" ? escapeHtml(node.value) : "";
			}
			const { className, style } = node.properties;
			const classes = Array.isArray(className) ? ` class="${escapeHtml(className.join(" "))}"` : "";
			const styles = style ? ` style="${escapeHtml(String(style))}"` : "";
			return `<span${classes}${styles}>${spansHtml(node.children)}</span>`;
		})
		.join("");

/**
 * Code as a page's fence shows it, for inside `<pre><code>`: a span per line, coloured by token where the language is known.
 * `diff` and `diff-<language>` mark changed lines; an unknown `diff-<language>` throws a PackError.
 */
export const highlightCode = (code: string, language?: string): string =>
	spansHtml(highlightedLines(code, language));
