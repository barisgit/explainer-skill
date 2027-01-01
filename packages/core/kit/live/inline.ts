/* One trusted lesson in the host's document. All kit scripts and islands are instantiated afresh on each mount. */
import { isCssTokenName } from "@fig/embed";
import type { InlineOptions, MountedLesson } from "../../src/inline-types.ts";
import { hydrateIslands } from "../islands/client.ts";
import type { IslandData } from "../islands/server.ts";
import { wireLinks } from "./links.ts";
import { wireQuestions } from "./questions.ts";
import { wireRecalls } from "./recalls.ts";
import { bindSteppers } from "./steppers.ts";

interface Lesson {
	html: string;
	css: string;
	lang: string;
	scheme?: "light" | "dark";
	islands: IslandData[];
}

/** Do this detached: inserting a checked radio could already have changed the host's answer. */
function checkNames(root: HTMLElement) {
	if (document.querySelector("[data-fig-inline]")) {
		throw new Error("Fig: destroy the previous inline lesson before mounting another");
	}
	for (const el of root.querySelectorAll("[id]")) {
		if (el.id && document.getElementById(el.id)) {
			throw new Error(`Fig: lesson id "${el.id}" is already in the host`);
		}
	}
	for (const { name } of root.querySelectorAll<HTMLInputElement>('input[type="radio"][name]')) {
		if (
			name &&
			[...document.getElementsByName(name)].some((el) => el.matches('input[type="radio"]'))
		) {
			throw new Error(`Fig: lesson radio name "${name}" is already in the host`);
		}
	}
}

/** Following a lesson fragment must not drive a host's hash router. */
function jump(event: MouseEvent, goTo: typeof ViewsPlace.goTo) {
	const root = event.currentTarget;
	const link = event.target instanceof Element && event.target.closest('a[href^="#"]');
	if (!link || !(root instanceof HTMLElement) || event.defaultPrevented) {
		return;
	}
	const hash = link.getAttribute("href")?.slice(1) ?? "";
	let id: string;
	try {
		id = decodeURIComponent(hash);
	} catch {
		return;
	}
	const target = document.getElementById(id);
	if (target && root.contains(target)) {
		event.preventDefault();
		goTo(target);
	}
}

export function mountLesson(
	container: HTMLElement,
	options: InlineOptions,
	lesson: Lesson,
	modules: Record<string, unknown>[],
	install: (
		root: HTMLElement,
		signal: AbortSignal,
	) => { Steps?: typeof Steps; ViewsPlace: typeof ViewsPlace },
): MountedLesson {
	const root = document.createElement("div");
	root.className = "fig-scope";
	root.dataset.figInline = "";
	root.lang = lesson.lang;
	root.innerHTML = lesson.html;
	checkNames(root);
	const style = document.createElement("style");
	style.textContent = lesson.css;
	const setScheme: MountedLesson["setScheme"] = (scheme) => {
		if (scheme === "auto") {
			delete root.dataset.scheme;
		} else {
			root.dataset.scheme = scheme;
		}
	};
	const setTokens: MountedLesson["setTokens"] = (tokens) => {
		for (const [name, value] of Object.entries(tokens)) {
			if (isCssTokenName(name)) {
				root.style.setProperty(name, value);
			}
		}
	};
	setScheme(options.scheme ?? lesson.scheme ?? "auto");
	setTokens(options.tokens ?? {});
	const listening = new AbortController();
	const undo: (() => void)[] = [];
	const destroy = () => {
		listening.abort();
		try {
			for (const stop of undo.splice(0).reverse()) {
				stop();
			}
		} finally {
			root.remove();
			style.remove();
		}
	};
	try {
		document.head.append(style);
		container.append(root);
		const { Steps: steps, ViewsPlace: place } = install(root, listening.signal);
		root.addEventListener("click", (event) => jump(event, place.goTo), {
			signal: listening.signal,
		});
		undo.push(hydrateIslands(modules, root, lesson.islands));
		if (steps) {
			undo.push(bindSteppers(root, steps));
		}
		undo.push(wireLinks(root));
		undo.push(wireRecalls(root));
		undo.push(
			wireQuestions(
				root,
				(answer) => options.onAnswer?.({ type: "fig:answer", ...answer }),
				options.answers,
			),
		);
		return { root, setScheme, setTokens, destroy };
	} catch (error) {
		destroy();
		throw error;
	}
}
