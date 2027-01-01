"use client";
/* Records with controls (see ../records.tsx): the island that keeps the reader's state. Its first render is the state pack
   prerendered; then it reads its part of the URL hash (Views.local: the whole hash on the overview, #team?crew?view=table in
   the View team) and writes the whole state back in place (Views.setLocal), so a link to the page or a reload shows what the
   reader saw and Back from an item's view returns to it. Opening or closing a fold writes only over
   this block's own hash or none, so an anchor the reader came by (#plan.1.wp1, which opens its group) stays. Print shows the
   whole tree. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import {
	createRecords,
	type GroupRow,
	type Records,
	type RecordsConfig,
	type RecordsState,
	type RecordsView,
} from "../../records/index.ts";
import { type AnswerMemory, rememberAnswers } from "./answer-memory.ts";
import { pageLabels, pageLang } from "./format.ts";
import { onFocusIn, onKeyDown, rove } from "./records-keys.ts";
import { type RecordsActions, RecordsBlock } from "./records-view.tsx";

const groupsOf = (rows: readonly GroupRow[]): GroupRow[] =>
	rows.flatMap((g) => [g, ...groupsOf(g.children.filter((c) => c.kind === "group"))]);

const groupsShown = (vm: RecordsView) => (vm.body.kind === "tree" ? groupsOf(vm.body.groups) : []);

/** The state with `id` in its open groups or details when `open`, else without it; the same state when it already is. */
function flipped(
	state: RecordsState,
	key: "open" | "details",
	id: string,
	open: boolean,
): RecordsState {
	const ids = state[key];
	if (ids.includes(id) === open) {
		return state;
	}
	return { ...state, [key]: open ? [...ids, id] : ids.filter((other) => other !== id) };
}

/** What print shows: the default state as the tree (when the block has one) with every group and detail open. */
function printState(records: Records): RecordsState {
	const tree = records.view({ ...records.initial, view: "tree" });
	return tree.body.kind === "tree" ? tree.body.expandAll : records.initial;
}

/** Whether two states differ only in their open groups and details. */
const sameBesideFolds = (records: Records, a: RecordsState, b: RecordsState) =>
	records.writeHash({ ...a, open: [], details: [] }) ===
	records.writeHash({ ...b, open: [], details: [] });

/**
 * Keeps the hash in step with `state`, which follows `previous`. Over a hash that is not this block's (an anchor, another
 * block's state), a change of folds alone and a return to the default write nothing; any other change replaces it.
 */
function syncHash(
	records: Records,
	block: HTMLElement,
	state: RecordsState,
	previous: RecordsState,
) {
	const current = Views.local(block);
	if (current === null) {
		return;
	}
	const want = records.writeHash(state);
	const mine = current === "" || records.readHash(current) !== null;
	if (!mine && (want === records.config.id || sameBesideFolds(records, state, previous))) {
		return;
	}
	const next = want === records.config.id ? "" : want;
	if (next !== current) {
		Views.setLocal(block, next);
	}
}

/**
 * Reads the hash now and at every hashchange. A hash that is not this block's leaves the state as it is; a change to no hash
 * (Back to the page as it opened) is the default state, since the block writes none for it.
 */
function useHash(
	records: Records,
	root: { current: HTMLElement | null },
	state: RecordsState,
	set: (s: RecordsState) => void,
) {
	const ready = useRef(false);
	const current = useRef(state);
	current.current = state;
	useEffect(() => {
		let away = false;
		const scroll = () => root.current?.scrollIntoView({ block: "start" });
		const restore = (found: RecordsState, wasAway: boolean) => {
			// The router restores overview scroll when returning to the unchanged list.
			const returning = wasAway && records.writeHash(found) === records.writeHash(current.current);
			set(found);
			if (!returning) {
				requestAnimationFrame(scroll);
			}
		};
		const read = (event?: Event) => {
			const hash = root.current ? Views.local(root.current) : null;
			if (hash === null) {
				away = true;
				return;
			}
			const wasAway = away;
			away = false;
			if (event && hash === "") {
				set(records.initial);
				return;
			}
			const found = records.readHash(hash);
			if (!found) {
				return;
			}
			restore(found, wasAway);
		};
		// The first read waits for the page's scripts: views.js, which loads after the islands, says which view is shown.
		const start = () => {
			read();
			ready.current = true;
			addEventListener("hashchange", read);
		};
		if (document.readyState === "loading") {
			addEventListener("DOMContentLoaded", start, { once: true });
		} else {
			start();
		}
		return () => {
			removeEventListener("DOMContentLoaded", start);
			removeEventListener("hashchange", read);
		};
	}, [records, root, set]);
	return ready;
}

/** Shows the whole tree while the page prints, and the reader's state again after. */
function usePrint(set: (printing: boolean) => void) {
	useEffect(() => {
		const before = () => set(true);
		const after = () => set(false);
		addEventListener("beforeprint", before);
		addEventListener("afterprint", after);
		return () => {
			removeEventListener("beforeprint", before);
			removeEventListener("afterprint", after);
		};
	}, [set]);
}

/** Row focus that roves: one row in the Tab order, the arrow keys between rows (records-keys.ts), kept in step with each render. */
function useRowKeys(root: { current: HTMLElement | null }) {
	useEffect(() => {
		const block = root.current;
		if (!block) {
			return undefined;
		}
		const down = (event: KeyboardEvent) => onKeyDown(event, block);
		const focus = (event: FocusEvent) => onFocusIn(event, block);
		block.addEventListener("keydown", down);
		block.addEventListener("focusin", focus);
		return () => {
			block.removeEventListener("keydown", down);
			block.removeEventListener("focusin", focus);
		};
	}, [root]);
	useLayoutEffect(() => {
		if (root.current) {
			rove(root.current);
		}
	});
}

/** A table's rows glide from where they stood when its sort changes (rows are keyed by id); reduced motion keeps them still. */
function useGlide(root: { current: HTMLElement | null }, sort: string) {
	const tops = useRef(new WeakMap<Element, number>());
	const sorted = useRef(sort);
	useLayoutEffect(() => {
		const glide =
			sorted.current !== sort && !matchMedia("(prefers-reduced-motion: reduce)").matches;
		sorted.current = sort;
		for (const row of root.current?.querySelectorAll<HTMLElement>(".compare tbody tr") ?? []) {
			const was = tops.current.get(row);
			tops.current.set(row, row.offsetTop);
			if (glide && was !== undefined && was !== row.offsetTop) {
				row.animate(
					{ translate: [`0 ${was - row.offsetTop}px`, "0 0"] },
					{ duration: 220, easing: "cubic-bezier(0.25, 1, 0.5, 1)" },
				);
			}
		}
	});
}

/** Records with controls; `config` is the props the page gave Records, as JSON. */
export function RecordsIsland({ config }: { config: RecordsConfig }) {
	const records = useMemo(
		() => createRecords(config, { locale: pageLang(), labels: pageLabels() }),
		[config],
	);
	const [state, setState] = useState(records.initial);
	const [live, setLive] = useState(false);
	const [printing, setPrinting] = useState(false);
	const root = useRef<HTMLDivElement>(null);
	const vm = records.view(printing ? printState(records) : state);
	const shown = useRef(vm);
	shown.current = vm;

	const ready = useHash(records, root, state, setState);
	usePrint(setPrinting);
	useRowKeys(root);
	useGlide(root, JSON.stringify(state.sort));
	const answers = useMemo((): AnswerMemory => new Map(), []);
	useEffect(() => (root.current ? rememberAnswers(root.current, answers) : undefined), [answers]);
	useEffect(() => setLive(true), []);
	const written = useRef(state);
	// With the render, not after the paint: a Back in between would have this state written over the entry it returns to.
	useLayoutEffect(() => {
		if (ready.current && !printing && root.current) {
			syncHash(records, root.current, state, written.current);
			written.current = state;
		}
	}, [records, state, printing, ready]);
	// The reader may close a fold the state keeps open (a group a search opened); a later render opens it again. Only opening is
	// forced: a fold opened from outside (the router revealing an anchor) reaches the state through its toggle event, which a
	// render in between must not undo.
	useLayoutEffect(() => {
		for (const group of groupsShown(vm)) {
			const fold = document.getElementById(group.anchor);
			if (fold instanceof HTMLDetailsElement && group.open && !fold.open) {
				fold.open = true;
			}
		}
	});

	const actions = useMemo(
		(): RecordsActions => ({
			go: setState,
			search: (text) => setState((s) => ({ ...s, search: text })),
			groupToggled(id, open) {
				const group = groupsShown(shown.current).find((g) => g.id === id);
				if (group && group.open !== open) {
					setState((s) => flipped(s, "open", id, open));
				}
			},
			detailToggled(id, open) {
				setState((s) => flipped(s, "details", id, open));
			},
		}),
		[],
	);
	return <RecordsBlock vm={vm} actions={actions} live={live} root={root} answers={answers} />;
}
