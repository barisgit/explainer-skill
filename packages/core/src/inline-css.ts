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

/** Tailwind 4 puts Preflight in base. Roll its properties back in that same layer, so an
 * attribute (ol type, image height, table cellpadding, SVG display) still supplies its value.
 * Other layered host styles are not isolated. The final unlayered rule handles Tailwind 3. */
const BASELINE = `@layer base {
 :scope *, ::before, ::after { margin: revert-layer; padding: revert-layer; border: revert-layer; }
 hr { color: revert-layer; height: revert-layer; }
 ol, ul, menu { list-style: revert-layer; }
 h4, h5, h6 { font-size: revert-layer; font-weight: revert-layer; }
 a { text-decoration: revert-layer; }
 small, sub, sup { font-size: revert-layer; }
 sub, sup { line-height: revert-layer; position: revert-layer; top: revert-layer; bottom: revert-layer; vertical-align: revert-layer; }
 table { border-collapse: revert-layer; text-indent: revert-layer; }
 img, svg, video, canvas, audio, iframe, embed, object { display: revert-layer; vertical-align: revert-layer; }
 img, video { height: revert-layer; }
 video { max-width: revert-layer; }
 button, input, select, textarea { background-color: revert-layer; border-radius: revert-layer; appearance: revert-layer; letter-spacing: revert-layer; opacity: revert-layer; }
 textarea { resize: revert-layer; }
 ::placeholder { color: revert-layer; opacity: revert-layer; }
}`;

export function inlineCss(css: string): string {
	const literals: string[] = [];
	const masked = css.replace(LITERAL, (text) =>
		text.startsWith("/*") ? " " : `\0${literals.push(text)}\0`,
	);
	const rules = scopeRules(masked).replace(/\0(\d+)\0/g, (_, n) => literals[Number(n) - 1] ?? "");
	return `@scope (.fig-scope[data-fig-inline]) to (:scope .fig-scope) {
 ${BASELINE}
 @layer fig-inline {
  @layer root, kit, look;
  @layer root { :scope { all: initial; display: block; -webkit-locale: attr(lang); } }
  ${rules}
  ${FRAME}
 }
 :scope ::placeholder { color: revert-layer; opacity: revert-layer; }
 :scope[data-fig-inline], :scope[data-fig-inline] *,
 :scope[data-fig-inline]::before, :scope[data-fig-inline]::after,
 :scope[data-fig-inline] ::before, :scope[data-fig-inline] ::after { all: revert-layer; }
}`;
}
