/**
 * A story shows every state of a control at once, without a pointer or a key: forcedStates copies each CSS rule that styles a
 * state (:hover, :active, :focus-visible) with the pseudo-class written as an attribute a story sets on the element
 * (data-force="hover", "active", "focus"), so `<button class="btn" data-force="hover">` draws as the pointer would make it.
 * The copies are read from the stylesheet itself, so they cannot drift from it. A scope, when given, goes in front of every
 * selector, so the copies reach only the stories' boxes that ask for them.
 */

const STATES: [RegExp, string][] = [
	[/:hover\b/g, '[data-force~="hover"]'],
	[/:active\b/g, '[data-force~="active"]'],
	[/:focus-visible\b/g, '[data-force~="focus"]'],
];
const STATEFUL = /:(?:hover|active|focus-visible)\b/;

/** The index of the brace that closes the block opening at `open`. */
function closing(css: string, open: number): number {
	let depth = 0;
	for (let i = open; i < css.length; i++) {
		if (css[i] === "{") {
			depth++;
		} else if (css[i] === "}" && --depth === 0) {
			return i;
		}
	}
	return css.length;
}

/** Splits a selector list at its top-level commas (not those inside :is(), :not(), :has()). */
function selectors(list: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < list.length; i++) {
		const c = list[i];
		if (c === "(") {
			depth++;
		} else if (c === ")") {
			depth--;
		} else if (c === "," && depth === 0) {
			parts.push(list.slice(start, i));
			start = i + 1;
		}
	}
	parts.push(list.slice(start));
	return parts.map((part) => part.trim()).filter(Boolean);
}

/** One rule's copy: its stateful selectors with the states as attributes, scoped; undefined when none is stateful. */
function copyRule(list: string, body: string, scope: string): string | undefined {
	const forced = selectors(list)
		.filter((selector) => STATEFUL.test(selector))
		.map((selector) => STATES.reduce((out, [state, attr]) => out.replace(state, attr), selector))
		.map((selector) => (scope ? `${scope} ${selector}` : selector));
	return forced.length ? `${forced.join(",\n")} {${body}}` : undefined;
}

/** The forced copies of `css`'s state rules, inside the same @media and @supports blocks as their originals. */
export function forcedStates(css: string, scope = ""): string {
	const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
	const out: string[] = [];
	let at = 0;
	while (at < text.length) {
		const open = text.indexOf("{", at);
		if (open < 0) {
			break;
		}
		const head = text.slice(at, open).trim();
		const end = closing(text, open);
		const body = text.slice(open + 1, end);
		if (/^@(?:media|supports|container)\b/.test(head)) {
			const inner = forcedStates(body, scope);
			if (inner) {
				out.push(`${head} {\n${inner}\n}`);
			}
		} else if (!head.startsWith("@")) {
			const copy = copyRule(head, body, scope);
			if (copy) {
				out.push(copy);
			}
		}
		at = end + 1;
	}
	return out.join("\n");
}
