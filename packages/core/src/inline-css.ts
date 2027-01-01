/** The packed lesson still has its .page, but the host supplies the frame around it. */
const FRAME = `:scope { position: relative; }
:scope > main.page {
	--full-reach: 0px;
	--wide-room: 0px;
	--wide-reach: 0px;
	inline-size: 100%;
	margin: 0;
	padding: 0;
	display: flow-root;
}
:scope > main.page > :first-child,
:scope > main.page > [data-overview] > :first-child {
	margin-block-start: 0;
}
.band {
	box-shadow: none;
	clip-path: none;
}`;

/** Hide strings, comments and embedded URLs from the selector and block passes. Packed CSS cannot contain NUL. */
const LITERAL =
	/\/\*[\s\S]*?\*\/|(?:url|local)\((?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^'"\\)]|\\.)*\)|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/gi;

function selectors(head: string): string {
	if (head.trimStart().startsWith("@")) {
		return head;
	}
	// Match the root div with the specificity of a type selector, not a pseudo-class.
	return head
		.replace(/:root\b/gi, ":scope")
		.replace(/(^|[\s>+~,(])(?:html|body)(?![\w-])/gi, "$1div:where(:scope)")
		.replace(/((?:div:where\(:scope\)|:scope)[^\s,>+~]*)(?:\s*>\s*|\s+)div:where\(:scope\)/g, "$1");
}

/** Registered properties have document-wide inheritance rules. Keep the kit's internal ones private.
 * Leave authored names and conditional at-rules in place: fonts and animations can also be used from JS or inline styles. */
function scopeRules(css: string): string {
	const properties = new Set(
		Array.from(css.matchAll(/@property\s+(--_[\w-]+)/g), (match) => match[1]),
	);
	return css
		.replace(/--_[\w-]+/g, (name) =>
			properties.has(name) ? `--fig-inline-${name.slice(2)}` : name,
		)
		.replace(/[^;{}]+/g, (part, at, text) =>
			text[at + part.length] === "{" ? selectors(part) : part,
		);
}

/** The base layer restores browser defaults only on HTML: SVG presentation attributes must survive.
 * Roll ordinary unlayered host rules back to the lesson layers; more specific host overrides still win. */
export function inlineCss(css: string): string {
	const literals: string[] = [];
	const masked = css.replace(LITERAL, (text) =>
		text.startsWith("/*") ? " " : `\0${literals.push(text)}\0`,
	);
	const rules = scopeRules(masked).replace(/\0(\d+)\0/g, (_, n) => literals[Number(n) - 1] ?? "");
	return `@namespace html "http://www.w3.org/1999/xhtml";
@scope (.fig-scope[data-fig-inline]) to (:scope .fig-scope) {
 @layer fig-inline {
  @layer base, kit, look;
  @layer base {
   :scope { all: initial; display: block; }
   :scope html|*, ::before, ::after { all: revert; }
  }
  ${rules}
  ${FRAME}
 }
 :scope[data-fig-inline], :scope[data-fig-inline] *,
 :scope[data-fig-inline]::before, :scope[data-fig-inline]::after,
 :scope[data-fig-inline] ::before, :scope[data-fig-inline] ::after { all: revert-layer; }
}`;
}
