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
	return head
		.replace(/:root\b/gi, ":scope")
		.replace(/(^|[\s>+~,(])(?:html|body)(?![\w-])/gi, "$1:scope")
		.replace(/(:scope[^\s,>+~]*)(?:\s*>\s*|\s+):scope\b/g, "$1");
}

/** Names registered by the kit are document-wide even inside a scope. Keep font sources (including local()) intact. */
function namespace(css: string, unpack: (text: string) => string): string {
	const fonts = new Set<string>();
	for (const [face] of css.matchAll(/@font-face\s*\{[^{}]*\}/gi)) {
		const family = /font-family\s*:\s*([^;}]+)/i.exec(face)?.[1];
		if (family) {
			fonts.add(unpack(family.trim()).replace(/^["']|["']$/g, ""));
		}
	}
	const properties = new Set(
		Array.from(css.matchAll(/@property\s+(--[\w-]+)/g), (match) => match[1]),
	);
	const animations = new Set(
		Array.from(css.matchAll(/@keyframes\s+([\w-]+)/g), (match) => match[1]),
	);
	return css.replace(/[^;{}]+/g, (part: string, at: number) => {
		if (css[at + part.length] === "{") {
			part = selectors(part);
		}
		if (/^\s*(?:font(?:-family)?|--[\w-]+)\s*:/i.test(part)) {
			part = part.replace(/\0\d+\0|[\w-]+(?:[ \t]+[\w-]+)*/g, (token) => {
				const name = unpack(token).replace(/^["']|["']$/g, "");
				return fonts.has(name) ? `"FigInline ${name}"` : token;
			});
		}
		const animation = /^\s*(?:@keyframes\s|animation(?:-name)?\s*:)/.test(part);
		return part.replace(/[\w-]+/g, (name) => {
			if (properties.has(name)) {
				return `--fig-inline-${name.slice(2)}`;
			}
			return animation && animations.has(name) ? `fig-inline-${name}` : name;
		});
	});
}

/** Scope a trusted packed stylesheet, not arbitrary HTML or a security boundary. Like live.css, stop at nested FigScopes.
 * A private outer layer preserves kit < look < page. Rolling back unlayered host defaults to that layer keeps ordinary
 * element and class rules out, without erasing SVG presentation attributes or inline styles. */
export function inlineCss(css: string): string {
	const literals: string[] = [];
	const masked = css.replace(LITERAL, (text) =>
		text.startsWith("/*") ? " " : `\0${literals.push(text)}\0`,
	);
	const unpack = (text: string) =>
		text.replace(/\0(\d+)\0/g, (_, n) => literals[Number(n) - 1] ?? "");
	const globals: string[] = [];
	const rules = namespace(masked, unpack).replace(
		/@(?:property|font-face|keyframes)\b[^{}]*\{(?:[^{}]|\{[^{}]*\})*\}/gi,
		(rule) => {
			globals.push(rule);
			return "";
		},
	);
	return unpack(`${globals.join("\n")}
@scope (.fig-scope[data-fig-inline]) to (:scope .fig-scope) {
 @layer fig-inline {
  @layer base, kit, look;
  @layer base { :scope { all: initial; display: block; } }
  ${rules}
  ${FRAME}
 }
 :scope[data-fig-inline], :scope[data-fig-inline] * { all: revert-layer; }
}`);
}
