/* Made-up trees for the TreeDiagram story: an org chart, a file tree, a B+ tree of key pages, and tones on a decision. Each
   state draws its tree once per scheme, so ids take the scheme and the state as a prefix and no two copies share a ref. */

import { Stepper, TreeDiagram, type TreeNode } from "kit";
import type { ComponentChildren } from "preact";
import { patched } from "../patch.tsx";
import type { Scheme, StoryState } from "../story.tsx";

const ORG: TreeNode = {
	id: "ceo",
	label: "Director",
	children: [
		{
			id: "eng",
			label: "Engineering",
			children: [
				{ id: "plat", label: "Platform" },
				{ id: "apps", label: "Apps" },
			],
		},
		{
			id: "ops",
			label: "Operations",
			children: [
				{ id: "fin", label: "Finance" },
				{ id: "sup", label: "Support" },
				{ id: "hire", label: "Hiring" },
			],
		},
	],
};

const FILES: TreeNode = {
	id: "shop",
	label: "shop/",
	children: [
		{
			id: "src",
			label: "src/",
			children: [
				{ id: "cart", label: "cart.ts" },
				{ id: "pay", label: "payment.ts" },
				{ id: "api", label: "api/", children: [{ id: "routes", label: "routes.ts" }] },
			],
		},
		{ id: "tests", label: "tests/", children: [{ id: "cart-test", label: "cart.test.ts" }] },
		{ id: "readme", label: "README.md" },
	],
};

const leaf = (id: string, keys: number[]): TreeNode => ({ id, keys, tone: "info" });

const INDEX: TreeNode = {
	id: "r",
	keys: [50],
	children: [
		{
			id: "i1",
			keys: [20, 35],
			children: [leaf("a", [5, 12, 18]), leaf("b", [20, 27, 33]), leaf("c", [35, 41, 47])],
		},
		{
			id: "i2",
			keys: [65, 80],
			children: [leaf("d", [50, 58, 62]), leaf("e", [65, 71, 74]), leaf("f", [80, 85, 93])],
		},
	],
};

const TONES: TreeNode = {
	id: "q",
	label: "In the cache?",
	children: [
		{ id: "fresh", label: "Fresh", tone: "ok" },
		{ id: "stale", label: "Stale", tone: "warn" },
		{ id: "gone", label: "Expired", tone: "bad" },
		{ id: "ask", label: "Ask the origin", tone: "info" },
	],
};

/** The tree with every id prefixed, so each scheme's copy has refs of its own. */
const named = (node: TreeNode, prefix: string): TreeNode => ({
	...node,
	id: `${prefix}${node.id}`,
	...(node.children && { children: node.children.map((kid) => named(kid, prefix)) }),
});

const tree = (root: TreeNode, prefix: string, chain = false) => (
	<TreeDiagram label="A tree" root={named(root, prefix)} chain={chain} />
);

/** The figure drawn with `refs` lit, as hovering a linked term would light them. */
function lit(root: TreeNode, prefix: string, refs: string[], chain = false) {
	const on = new Set(refs.map((ref) => ref.replace(/(^|->)/g, `$1${prefix}`)));
	return patched(tree(root, prefix, chain), (type, props) => {
		if (type === "svg") {
			return { class: "has-lit" };
		}
		const ref = props["data-ref"];
		return typeof ref === "string" && on.has(ref) ? { class: `${props.class} is-lit` } : undefined;
	});
}

const LOOKUP = [
	"Read the root: 71 is at least 50, so take the right pointer.",
	"Read the branch: 71 is between 65 and 80, so take the middle pointer.",
	"Read the leaf and find 71.",
	"The leaf points at the row.",
];

function lookup(scheme: Scheme) {
	const prefix = `${scheme}-step-`;
	const p = (refs: string) =>
		refs
			.split(" ")
			.map((ref) => ref.replace(/(^|->)/g, `$1${prefix}`))
			.join(" ");
	return (
		<Stepper
			start={2}
			label="Looking up 71"
			captions={LOOKUP}
			refs={[p("r"), p("r r->i2 i2"), p("r r->i2 i2 i2->e e e.71"), p("e e.71")]}
		>
			{tree(INDEX, prefix)}
		</Stepper>
	);
}

const narrow = (child: ComponentChildren) => <div style="max-inline-size: 20rem">{child}</div>;

export const STATES: StoryState[] = [
	{ name: "Labels: an org chart", show: (s) => tree(ORG, `${s}-org-`) },
	{ name: "Labels: a file tree", show: (s) => tree(FILES, `${s}-files-`) },
	{
		name: "Key pages with the leaf chain (B+ tree)",
		show: (s) => tree(INDEX, `${s}-index-`, true),
	},
	{ name: "Tones", show: (s) => tree(TONES, `${s}-tones-`) },
	{
		name: "Lit: a page, and a key with the link to it",
		show: (s) => lit(INDEX, `${s}-lit-`, ["i2", "i2->e", "e.71", "d->e"], true),
	},
	{ name: "A Stepper's second step: now, and not yet on the path", show: lookup },
	{ name: "Narrow: the side copy", show: (s) => narrow(tree(INDEX, `${s}-side-`, true)) },
	{ name: "Narrow: labels on the side", show: (s) => narrow(tree(FILES, `${s}-side-files-`)) },
];
