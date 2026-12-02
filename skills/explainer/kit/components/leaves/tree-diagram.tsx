/* TreeDiagram: a hierarchy drawn as SVG (a B-tree of key pages, a file tree, an org or decision tree), its parts refs.
   <TreeDiagram label="An index on id" chain root={{ id: "r", keys: [50], children: [{ id: "a", keys: [5, 12] }, { id: "b", keys: [50, 71] }] }} />
     root   { id, label?, keys?, tone?, children? }: id is the node's ref and its text unless label is given; keys draw the node
            as a page of cells (a B-tree page), and a page with one child more than keys sends child i from the gap before key
            i; tone "info" | "ok" | "warn" | "bad" colours the node as Mermaid's :::info does
     label  the figure's accessible name
     chain  links each leaf to the next, left to right (a B+ tree's leaf chain)
   Refs, for Stepper refs, Explore states and linked text: a node is its id, a key's cell <id>.<key> (b.71: a lookup's key
   found), and every line <from>-><to>: the edge from a parent to its child (r->b), a chain link from a leaf to the next (a->b).
   A path is its nodes and the edges between them ("r r->b b b.71"); a range scan names chain links, not the edges down.
   Drawn top down; where that would shrink its text below 13 px, a copy with the root at the start and the children stacked
   after it shows instead. A plain function: it renders in MDX and inside your own "use client" component. */

export type TreeTone = "info" | "ok" | "warn" | "bad";

export interface TreeNode {
	id: string;
	label?: string;
	keys?: (string | number)[];
	tone?: TreeTone;
	children?: TreeNode[];
}

export interface TreeDiagramProps {
	label: string;
	root: TreeNode;
	chain?: boolean;
}

/** Text size (Mermaid's node text), the size below which the top-down drawing gives way, and a box's height. */
const TEXT = 15;
const READABLE = 13;
const BOX = 34;
/** A label's inset, a key's inset either side, and the narrowest box and cell. */
const INSET = 12;
const KEY_INSET = 8;
const MIN_BOX = 40;
const MIN_CELL = 30;
/** Space between levels, top down (RISE) and on the side (RUN); between siblings, and more between subtrees. */
const RISE = 46;
const RUN = 30;
const SIBLING = 14;
const COUSIN = 14;
/** Siblings and rows leave room for a chain link's arrow. */
const LINKED_SIBLING = 24;
const ROW = 10;
const LINKED_ROW = 20;
/** Room around the drawing for a lit part's heavier stroke. */
const MARGIN = 3;
/** How far inside a page's ends the edges from its first and last gaps leave. */
const CORNER = 5;
/** The column a phone gives a block (as Mermaid's phone copy), and the container widths (rem) a copy switches at. */
const PHONE = 326;
const SWITCHES = Array.from({ length: 23 }, (_, i) => 20 + 2 * i);

/**
 * A character's advance in Geist, in em, rounded up by class (digits as tabular figures), so a box is a little generous and
 * never clips: the kit's own measure (src/geist.ts) lives outside what client code may import.
 */
function advance(char: string): number {
	const c = char.normalize("NFD")[0] ?? char;
	if (/[0-9]/.test(c)) {
		return 0.67;
	}
	if (/[mwMW@%]/.test(c)) {
		return 0.97;
	}
	if (/[ijl.,:;'!|]/.test(c)) {
		return 0.3;
	}
	if (/[frt ()[\]{}/\\"`-]/.test(c)) {
		return 0.5;
	}
	if (/[a-z]/.test(c)) {
		return 0.61;
	}
	return 0.77;
}

const textWidth = (text: string) => [...text].reduce((em, c) => em + advance(c), 0) * TEXT;

interface Box {
	node: TreeNode;
	keys: string[];
	w: number;
	depth: number;
	kids: Box[];
	up: Box | undefined;
	/** Its place among its parent's children. */
	slot: number;
	/** Top down, the width its subtree takes. */
	span: number;
	x: number;
	y: number;
}

/** The boxes of the tree, each measured: a page of keys as its cells, else its label. */
function measure(root: TreeNode): { boxes: Box[]; top: Box; cell: number } {
	const all: Box[] = [];
	const seen = new Set<string>();
	const make = (node: TreeNode, depth: number, up: Box | undefined, slot: number): Box => {
		if (seen.has(node.id)) {
			throw new Error(
				`<TreeDiagram> names node "${node.id}" twice: give each node an id of its own`,
			);
		}
		seen.add(node.id);
		const box: Box = {
			node,
			keys: (node.keys ?? []).map(String),
			w: 0,
			depth,
			kids: [],
			up,
			slot,
			span: 0,
			x: 0,
			y: 0,
		};
		all.push(box);
		box.kids = (node.children ?? []).map((kid, i) => make(kid, depth + 1, box, i));
		return box;
	};
	const top = make(root, 0, undefined, 0);
	const widest = Math.max(0, ...all.flatMap((b) => b.keys.map(textWidth)));
	const cell = Math.ceil(Math.max(MIN_CELL, widest + 2 * KEY_INSET));
	for (const b of all) {
		b.w = b.keys.length
			? b.keys.length * cell
			: Math.ceil(Math.max(MIN_BOX, textWidth(b.node.label ?? b.node.id) + 2 * INSET));
	}
	return { boxes: all, top, cell };
}

const leavesOf = (b: Box): Box[] => (b.kids.length ? b.kids.flatMap(leavesOf) : [b]);

/** Top down: each subtree as wide as its children side by side, a parent centred over its first and last child. */
function layDown(top: Box, sibling: number): void {
	const gap = (a: Box, b: Box) => (a.kids.length || b.kids.length ? sibling + COUSIN : sibling);
	const row = (kids: Box[]) =>
		kids.reduce((sum, k, i) => sum + k.span + (i ? gap(kids[i - 1] as Box, k) : 0), 0);
	const span = (b: Box): number => {
		for (const k of b.kids) {
			span(k);
		}
		b.span = Math.max(b.w, row(b.kids));
		return b.span;
	};
	const place = (b: Box, left: number) => {
		b.y = b.depth * (BOX + RISE);
		let x = left + (b.span - row(b.kids)) / 2;
		b.kids.forEach((k, i) => {
			x += i ? gap(b.kids[i - 1] as Box, k) : 0;
			place(k, x);
			x += k.span;
		});
		const first = b.kids[0];
		const last = b.kids.at(-1);
		const centre =
			first && last ? (first.x + first.w / 2 + last.x + last.w / 2) / 2 : left + b.span / 2;
		b.x = Math.min(Math.max(centre - b.w / 2, left), left + b.span - b.w);
	};
	span(top);
	place(top, 0);
}

/**
 * On the side: each family a column after its parent (siblings aligned, cousins as far as their own parents reach), the leaves
 * stacked in order, a parent level with the middle of its children.
 */
function laySide(top: Box, row: number): void {
	let y = 0;
	let previous: Box | undefined;
	const place = (b: Box) => {
		b.x = b.up ? b.up.x + b.up.w + RUN : 0;
		if (!b.kids.length) {
			y += previous ? row + (previous.up === b.up ? 0 : ROW) : 0;
			b.y = y;
			y += BOX;
			previous = b;
			return;
		}
		for (const k of b.kids) {
			place(k);
		}
		b.y = ((b.kids[0] as Box).y + (b.kids.at(-1) as Box).y) / 2;
	};
	place(top);
}

/** The edge into `b` from its parent: from the gap before key `slot` of a page with a child per gap, else the parent's middle. */
function edge(b: Box, cell: number, side: boolean): string {
	const up = b.up as Box;
	if (side) {
		const [x0, y0, x1, y1] = [up.x + up.w, up.y + BOX / 2, b.x, b.y + BOX / 2];
		const m = (x0 + x1) / 2;
		return `M${x0} ${y0}C${m} ${y0} ${m} ${y1} ${x1} ${y1}`;
	}
	const gaps = up.keys.length > 0 && up.kids.length === up.keys.length + 1;
	/* The first and last gaps are the page's ends: their edges leave just inside them, off the rounded corners. */
	const from = gaps ? Math.min(Math.max(b.slot * cell, CORNER), up.w - CORNER) : up.w / 2;
	const [x0, y0, x1, y1] = [up.x + from, up.y + BOX, b.x + b.w / 2, b.y];
	const m = (y0 + y1) / 2;
	return `M${x0} ${y0}C${x0} ${m} ${x1} ${m} ${x1} ${y1}`;
}

/** A chain link from leaf `a` to leaf `b`: its line and its arrowhead, drawn as a path (no marker, whose id would repeat). */
function link(a: Box, b: Box, side: boolean): [string, string] {
	const [x0, y0, x1, y1] = side
		? [a.x + Math.min(a.w, b.w) / 2, a.y + BOX, b.x + Math.min(a.w, b.w) / 2, b.y]
		: [a.x + a.w, a.y + BOX / 2, b.x, b.y + BOX / 2];
	const length = Math.hypot(x1 - x0, y1 - y0) || 1;
	const [ux, uy] = [(x1 - x0) / length, (y1 - y0) / length];
	const at = (d: number, n = 0) => `${r(x0 + ux * d - uy * n)} ${r(y0 + uy * d + ux * n)}`;
	const tip = length - 3;
	return [`M${at(3)}L${at(tip - 5)}`, `M${at(tip)}L${at(tip - 6, 3.5)}L${at(tip - 6, -3.5)}Z`];
}

const r = (n: number) => Math.round(n * 10) / 10;

/** One page or labelled node: its box, the dividers between its keys, and each key's cell with its own ref. */
function Node({ b, cell }: { b: Box; cell: number }) {
	const { node, keys, x, y, w } = b;
	return (
		<g class="td-node" data-ref={node.id} data-tone={node.tone}>
			<rect x={x} y={y} width={w} height={BOX} fill="transparent" />
			{keys.length > 1 && (
				<path
					class="td-div"
					d={keys
						.slice(1)
						.map((_, i) => `M${x + (i + 1) * cell} ${y}v${BOX}`)
						.join("")}
				/>
			)}
			{keys.length === 0 && (
				<text x={x + w / 2} y={y + BOX / 2} dy="0.35em">
					{node.label ?? node.id}
				</text>
			)}
			{keys.map((key, i) => (
				<g class="td-key" data-ref={`${node.id}.${key.replace(/\s+/g, "_")}`}>
					<rect
						x={x + i * cell + 2.5}
						y={y + 2.5}
						width={cell - 5}
						height={BOX - 5}
						fill="transparent"
						stroke="none"
					/>
					<text x={x + i * cell + cell / 2} y={y + BOX / 2} dy="0.35em">
						{key}
					</text>
				</g>
			))}
		</g>
	);
}

/** One copy of the tree, laid out top down or on its side (the phone copy, data-phone, right after the other). */
function Drawing({ root, label, chain, side }: TreeDiagramProps & { side: boolean }) {
	const { boxes, top, cell } = measure(root);
	if (side) {
		laySide(top, chain ? LINKED_ROW : ROW);
	} else {
		layDown(top, chain ? LINKED_SIBLING : SIBLING);
	}
	const w = Math.ceil(Math.max(...boxes.map((b) => b.x + b.w))) + 2 * MARGIN;
	const h = Math.ceil(Math.max(...boxes.map((b) => b.y + BOX))) + 2 * MARGIN;
	const leaves = chain ? leavesOf(top) : [];
	return (
		<svg
			viewBox={`${-MARGIN} ${-MARGIN} ${w} ${h}`}
			width={w}
			height={h}
			role="img"
			aria-label={label}
			data-phone={side ? "" : undefined}
			style={`--_td-w:${w}px`}
		>
			{boxes.slice(1).map((b) => (
				<path
					class="td-edge"
					data-ref={`${b.up?.node.id}->${b.node.id}`}
					d={edge(b, cell, side)}
					fill="none"
				/>
			))}
			{leaves.slice(1).map((b, i) => {
				const a = leaves[i] as Box;
				const [line, head] = link(a, b, side);
				return (
					<g class="td-link" data-ref={`${a.node.id}->${b.node.id}`}>
						<path class="td-line" d={line} fill="none" />
						<path class="td-head" d={head} stroke="none" />
					</g>
				);
			})}
			{boxes.map((b) => (
				<Node b={b} cell={cell} />
			))}
		</svg>
	);
}

/**
 * The container width (rem) under which the side copy shows: the first switch at which the top-down copy keeps READABLE text, or
 * "all" (the side copy at every width) for a tree too wide for any.
 */
function switchAt(width: number): number | "all" {
	const readable = (width * READABLE) / TEXT;
	return SWITCHES.find((rem) => rem * 16 >= readable) ?? "all";
}

export function TreeDiagram({ label, root, chain = false }: TreeDiagramProps) {
	const down = Drawing({ label, root, chain, side: false });
	const width = Number(down.props.width);
	const side = width > PHONE ? Drawing({ label, root, chain, side: true }) : undefined;
	const turned = side && Number(side.props.width) < width ? side : undefined;
	return (
		<div class="tree-diagram" data-narrow={turned ? switchAt(width) : undefined}>
			{down}
			{turned}
		</div>
	);
}
