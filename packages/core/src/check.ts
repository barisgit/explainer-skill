import { mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { ChromeError } from "./cdp.ts";
import { CheckedPage, type Screen } from "./checked-page.ts";
import { withPage } from "./chrome.ts";
import { CONTRAST_JS } from "./contrast.ts";
import { sweepControls } from "./control-sweep.ts";
import { type FigureText, figureTextWarnings } from "./figure-text.ts";
import { fullPageScreenshot, OMITTED_FIXED_WARNING } from "./full-page.ts";
import { cleanUpOnSignal } from "./on-signal.ts";
import {
	DISCOVER_JS,
	FIRST_SCREEN_JS,
	LINKED_JS,
	STEPPERS_JS,
	scrollSweepJs,
} from "./page-probes.ts";
import { READING_JS, type ReadingLoad, readingWarnings } from "./reading-load.ts";
import { filmStep } from "./step-film.ts";
import { runStep, stepsError } from "./steps.ts";

type Viewport = Pick<Screen, "name" | "vp">;

const VIEWPORTS: Viewport[] = [
	{ name: "desktop", vp: { width: 1440, height: 900 } },
	{ name: "narrow", vp: { width: 390, height: 844 } },
];
const THEMES = ["light", "dark"] as const;
/**
 * The first viewport before any `--do` step: its optional PNG, the headline, the figures a reader sees without scrolling, and `links`: the most
 * in-page links (href="#...") that one list shows in the viewport, i.e. a text map of the page's questions or sections.
 */
export interface FirstScreen {
	png?: string | undefined;
	headline: string;
	figures: string[];
	links: number;
}
/** An element PNG from a shot: or film: step. */
export interface ElementShot {
	step: string;
	png: string;
}
/**
 * `view` is the hash of a drill-down view ("" for the overview); `first` describes the first viewport, taken before any step (overview only).
 * `elements` are the shot: and film: PNGs, in step order (overview only; views run no steps).
 * `problems` fail the check; `warnings` are worth a look but do not (console warnings, sideways-scrolling containers, tiny diagram text,
 * a missing viewport meta, content cut off in a clipping box, a diagram or chart taller than 1.5 viewports, text of a drawn figure
 * crossing its box or other text (FIGURE_TEXT_JS, light theme), a stepper whose steps
 * change only its captions, linked parts more than a screen apart (desktop width), a colour token under the contrast its use needs
 * (CONTRAST_JS, desktop width), an incomplete scroll sweep, visible fixed elements omitted from a full-page PNG).
 */
export interface Shot {
	theme: string;
	viewport: string;
	view: string;
	png?: string | undefined;
	first?: FirstScreen | undefined;
	/** The overview's reading load, on the light desktop screen only. */
	reading?: ReadingLoad | undefined;
	elements: ElementShot[];
	problems: string[];
	warnings: string[];
}
/**
 * `quick`: light theme only, no first-screen info, overview PNGs (when requested) named desktop.png and narrow.png. `views` are --view values:
 * hashes, "all" or "none". `timeoutSeconds`: the whole run's limit, past which check stops Chrome and throws a ChromeError.
 */
export interface CheckOptions {
	steps: string[];
	views: string[];
	tag: string;
	quick: boolean;
	/** Save first-screen and full-page PNGs in addition to any explicit element shots. */
	shots: boolean;
	timeoutSeconds: number;
	/** Additional desktop-mode viewports, named by their dimensions. */
	viewports: Screen["vp"][];
	/** If set, replaces both sweep budgets and lifts the control count cap. */
	sweepBudgetMs: number | undefined;
}

/** The overall limit of one check run when --timeout gives none: far above a page with every view checked and many steps. */
export const DEFAULT_TIMEOUT_SECONDS = 600;
/** `found`: every drill-down hash the overview links to or declares; `captured` / `uncaptured`: checked / skipped hashes (legacy JSON names, independent of PNGs); `templates`: view names with a param that no link reaches. */
export interface ViewReport {
	found: string[];
	captured: string[];
	uncaptured: string[];
	templates: string[];
}
/** One explicit reply action, preserving its order and screen even when the Markdown repeats. */
export interface ReplyCapture {
	step: number;
	theme: string;
	viewport: string;
	markdown: string;
}
export interface CheckResult {
	shots: Shot[];
	views: ViewReport;
	stepNotes: string[];
	replies: ReplyCapture[];
}

/**
 * The distinct `kit:` references in page source: they only resolve after `pack`, so a page that has them is not ready to check.
 * Parsed as HTML, so a `"kit:..."` inside a script's text or an escaped code sample is not mistaken for an unpacked page.
 */
export async function kitReferences(html: string): Promise<string[]> {
	const refs = new Set<string>();
	const collect = (attr: string) => ({
		element(el: { getAttribute(name: string): string | null }) {
			refs.add(el.getAttribute(attr) ?? "");
		},
	});
	await new HTMLRewriter()
		.on('[href^="kit:"]', collect("href"))
		.on('[src^="kit:"]', collect("src"))
		.transform(new Response(html))
		.text();
	return [...refs];
}

/** The most views a check visits when `--view` names none. */
const MAX_DISCOVERED = 6;

/** The view a hash belongs to: "#repo/mobile" is a link into the view "repo". */
const viewName = (hash: string) => hash.slice(1).split("/")[0] ?? "";

/**
 * Which views to check from the `--view` values: none given = the first hash of each view (at most 6 views), `all` = every hash found,
 * `none` = overview only, hashes = exactly those (added to the found ones with `all`).
 */
function chooseViews(requested: string[], found: string[]): { check: string[]; skipped: string[] } {
	const hashes = requested
		.filter((v) => v !== "all" && v !== "none")
		.map((v) => (v.startsWith("#") ? v : `#${v}`));
	if (requested.includes("none")) {
		return { check: [], skipped: found };
	}
	if (requested.includes("all")) {
		return { check: [...new Set([...hashes, ...found])], skipped: [] };
	}
	if (hashes.length) {
		return { check: hashes, skipped: found.filter((f) => !hashes.includes(f)) };
	}
	const firsts = found
		.filter((h, i) => found.findIndex((o) => viewName(o) === viewName(h)) === i)
		.slice(0, MAX_DISCOVERED);
	return { check: firsts, skipped: found.filter((h) => !firsts.includes(h)) };
}

/** Everything one check run shares: the page, its log, where files go, and what has been collected. */
interface Run {
	page: CheckedPage;
	/** Staging directory for requested PNGs, if any; staged moves them into --out when the run completes. */
	outDir: string | undefined;
	stem: string;
	opts: CheckOptions;
	shots: Shot[];
	views: ViewReport;
	/** The drill-down hashes to check, set once by the first overview pass (light, desktop) and reused for every other screen. */
	viewHashes: string[];
	stepNotes: Set<string>;
	replies: ReplyCapture[];
	/** Where the run is now ("at dark narrow, view #fix/none", or STARTING), for an error that stops it. */
	where: string;
}

/**
 * The page analysis for whatever the page currently shows, with an optional full-page PNG; returns the warnings. `drawn`: what the overview's
 * script-free load found in pack's drawings, reported with the live figures' text so a figure that shows the same is named once.
 */
async function inspect(
	run: Run,
	png: string | undefined,
	screen: Screen,
	view = "",
	drawn: FigureText[] = [],
): Promise<string[]> {
	const page = await run.page.inspect(screen);
	const links = await run.page.inspectLinks();
	// Where text sits is the same in both themes.
	const live = screen.theme === THEMES[0] ? await run.page.liveFigureText() : [];
	const figures = figureTextWarnings(screen.vp.width, drawn, live);
	const omitted = png ? await captureFullPage(run, screen, png) : [];
	const hint = view ? "open this view to inspect them" : "use --do shot:<css> to capture them";
	return [
		...page.warnings,
		...figures,
		...links,
		...(omitted.length ? [`${OMITTED_FIXED_WARNING}: ${omitted.join(", ")}; ${hint}`] : []),
		...page.scrolls,
		...new Set(run.page.warnings),
	];
}

async function captureFullPage(run: Run, screen: Screen, png: string): Promise<string[]> {
	const { data, omitted } = await fullPageScreenshot(run.page.cdp, screen.vp.width);
	writeFileSync(png, Buffer.from(data, "base64"));
	return omitted;
}

/** Only screenshot actions ask for paths, after staging has been allocated. */
function pngPath(run: Run, name: string): string {
	if (!run.outDir) {
		throw new Error("PNG capture requires an output directory");
	}
	return join(run.outDir, `${name}.png`);
}

/**
 * The path of an overview PNG for one screen, `part` saying what it shows beyond the full page: `<stem>[-<part>]-<theme>-<size>.png`,
 * or under --quick, whose one theme the name leaves out, `[<tag>-][<part>-]<size>.png`.
 */
function overviewPng(run: Run, { theme, name }: Screen, part = "") {
	const { tag, quick } = run.opts;
	const parts = quick ? [tag, part, name] : [run.stem, part, theme, name];
	return pngPath(run, parts.filter(Boolean).join("-"));
}

/** The first viewport before any step: headline, figures in view and an optional PNG. */
async function firstScreen(run: Run, screen: Screen): Promise<FirstScreen> {
	const { cdp } = run.page;
	const png = run.opts.shots ? overviewPng(run, screen, "first") : undefined;
	if (png) {
		const { data } = await cdp.send<{ data: string }>("Page.captureScreenshot", { format: "png" });
		writeFileSync(png, Buffer.from(data, "base64"));
	}
	return { png, ...(await cdp.evaluate<Omit<FirstScreen, "png">>(FIRST_SCREEN_JS)) };
}

/** Sweeps the document and inner scrollers under one per-load budget, recording incomplete coverage as one warning. */
async function sweep(run: Run) {
	const budget = run.opts.sweepBudgetMs;
	// The browser owns the sweep deadline; give its final scroll restoration and CDP reply time to finish.
	const deadline = budget === undefined ? undefined : budget + 5_000;
	run.page.warnings.push(
		...(await run.page.cdp.evaluate<string[]>(scrollSweepJs(budget), true, deadline)),
	);
}

/** Custom screen names already are their dimensions. Keep the default report's name and size. */
function reportedViewport({ name, vp }: Screen): string {
	const size = `${vp.width}x${vp.height}`;
	return name === size ? size : `${name} ${size}`;
}

/** Finds the drill-down hashes on the freshly loaded overview and records them in the report and in `run.viewHashes`. */
async function discoverViews(run: Run) {
	const found = await run.page.cdp.evaluate<{ hashes: string[]; templates: string[] }>(DISCOVER_JS);
	const chosen = chooseViews(run.opts.views, found.hashes);
	run.views.found = found.hashes;
	run.views.uncaptured = chosen.skipped;
	run.views.templates = found.templates;
	run.viewHashes = chosen.check;
}

/**
 * The `part` of a `--do shot:` PNG's name: the shot's ordinal among the shot: steps, the selector as a slug, then the match index
 * when the step names one (`shot2-card-0`, as in `example-shot2-card-0-light-desktop.png`).
 */
function shotPart(prefix: string, selector: string, index: number | undefined) {
	const slug =
		selector
			.replace(/[^\w-]+/g, "-")
			.replace(/^-+|-+$/g, "")
			.slice(0, 40) || "element";
	return `${prefix}-${slug}${index === undefined ? "" : `-${index}`}`;
}

/**
 * Runs the `--do` steps in order, recording their problems and notes; returns the PNGs the shot: and film: steps wrote. While a step runs,
 * `run.where` names it with its ordinal, so an error that stops check in a step says which.
 */
async function runSteps(run: Run, screen: Screen): Promise<ElementShot[]> {
	const elements: ElementShot[] = [];
	const { where } = run;
	let ordinal = 0;
	let films = 0;
	let film: string | undefined;
	for (const [i, step] of run.opts.steps.entries()) {
		if (step.startsWith("film:")) {
			film = step;
			continue;
		}
		run.where = `${where}, --do step ${i + 1}: ${step}`;
		const shot = step.startsWith("shot:") ? ++ordinal : 0;
		const result = film
			? await filmStep(
					run.page,
					screen.theme,
					film,
					step,
					overviewPng(run, screen, shotPart(`film${++films}`, film.slice(5), undefined)),
				)
			: await runStep(run.page.cdp, step, (selector, index) =>
					overviewPng(run, screen, shotPart(`shot${shot}`, selector, index)),
				);
		if (result.problem) {
			run.page.problems.push(`--do ${result.problem}`);
		}
		if (result.note) {
			run.stepNotes.add(`${result.note} [${screen.theme} ${screen.name}]`);
		}
		if (result.reply !== undefined) {
			run.replies.push({
				step: i + 1,
				theme: screen.theme,
				viewport: screen.name,
				markdown: result.reply,
			});
		}
		elements.push(...(result.pngs ?? []).map((png) => ({ step: film ?? step, png })));
		film = undefined;
	}
	run.where = where;
	return elements;
}

/** The overview page for one theme and viewport: first screen, view discovery (first screen only), `--do` steps, inspection. */
async function shootOverview(run: Run, screen: Screen) {
	const { theme, name } = screen;
	const { opts } = run;
	run.where = `at ${theme} ${name}, overview`;
	// Pack's drawings, views' included, on a load of their own before the page's: where text sits is the same in both themes.
	const drawn = theme === THEMES[0] ? await run.page.drawnFigureText() : [];
	await run.page.open();
	const first = opts.quick ? undefined : await firstScreen(run, screen);
	const firstPass = theme === THEMES[0] && name === "desktop";
	// The arrival state, before the sweep scrolls or the steppers change anything.
	const reading = firstPass ? await run.page.cdp.evaluate<ReadingLoad>(READING_JS) : undefined;
	if (firstPass) {
		await discoverViews(run);
	}
	await sweep(run);
	// Stepping behaves the same in every theme and width, so one pass finds a stepper that changes nothing.
	const stepperWarnings = firstPass ? await run.page.cdp.evaluate<string[]>(STEPPERS_JS, true) : [];
	const linkedWarnings =
		theme === THEMES[0] && name !== "narrow"
			? await run.page.cdp.evaluate<string[]>(LINKED_JS)
			: [];
	const elements = await runSteps(run, screen);
	const png = opts.shots ? overviewPng(run, screen) : undefined;
	const warnings = [
		...stepperWarnings,
		...linkedWarnings,
		...(reading ? readingWarnings(reading) : []),
		...(await inspect(run, png, screen, "", drawn)),
	];
	const problems = [...run.page.problems];
	if (firstPass && !opts.quick && !opts.steps.length) {
		run.where += ", kit control sweep";
		const controls = await sweepControls(run.page, screen, opts.sweepBudgetMs);
		problems.push(...controls.problems);
		warnings.push(...controls.warnings);
	}
	// Last on this load, since its probe touches the page. Each theme resolves light-dark() its own way; the desktop overview
	// stands for the widths, as page rules rarely set tokens per width.
	if (name !== "narrow") {
		warnings.push(...(await run.page.cdp.evaluate<string[]>(CONTRAST_JS)));
	}
	run.shots.push({
		theme,
		viewport: reportedViewport(screen),
		view: "",
		png,
		first,
		reading,
		elements,
		problems: [...new Set(problems)],
		warnings,
	});
}

/** One drill-down view, loaded fresh from its hash so no `--do` state applies. */
async function shootView(run: Run, screen: Screen, hash: string) {
	const { theme, name } = screen;
	run.where = `at ${theme} ${name}, view ${hash}`;
	await run.page.open(hash);
	if (
		!(await run.page.cdp.evaluate<boolean>(
			`document.documentElement.classList.contains("in-view") ||
			[...document.querySelectorAll('main[data-navigation="tabs"] [data-chapter-route]:not([data-chapter-away])')]
				.some(section => '#' + section.dataset.chapterRoute === ${JSON.stringify(hash)})`,
		))
	) {
		run.page.problems.push(`${hash}: no view is shown for this hash`);
	}
	await sweep(run);
	// Where parts sit is the same in both themes; desktop width is where they can stand side by side.
	const linkedWarnings =
		theme === THEMES[0] && name !== "narrow"
			? await run.page.cdp.evaluate<string[]>(LINKED_JS)
			: [];
	const slug = hash.slice(1).replace(/[^\w-]+/g, "-");
	const png = run.opts.shots
		? pngPath(run, `${run.stem}-view-${slug}-${theme}-${name}`)
		: undefined;
	const warnings = [...linkedWarnings, ...(await inspect(run, png, screen, hash))];
	run.shots.push({
		theme,
		viewport: reportedViewport(screen),
		view: hash,
		png,
		elements: [],
		problems: [...new Set(run.page.problems)],
		warnings,
	});
	if (!run.views.captured.includes(hash)) {
		run.views.captured.push(hash);
	}
}

/** Every theme x viewport: the overview, then each chosen view. */
async function shootAll(run: Run, themes: readonly string[]) {
	const custom = new Map(run.opts.viewports.map((vp) => [`${vp.width}x${vp.height}`, vp]));
	const viewports = [...VIEWPORTS, ...[...custom].map(([name, vp]) => ({ name, vp }))];
	await run.page.start();
	for (const theme of themes) {
		for (const viewport of viewports) {
			const screen = { theme, ...viewport };
			await run.page.screen(screen);
			await shootOverview(run, screen);
			for (const hash of run.viewHashes) {
				await shootView(run, screen, hash);
			}
		}
	}
}

/** Where a run is until its first screen: the overall limit's error and any other name the place with it. */
const STARTING = "while starting Chrome";

/**
 * Runs shootAll; a ChromeError other than the overall limit's (`limit.reason`, which says where the run was itself) gets the run's
 * `where` added, so a stalled call names the screen it stalled on.
 */
async function shootNamingWhere(run: Run, themes: readonly string[], limit: AbortSignal) {
	try {
		await shootAll(run, themes);
	} catch (error) {
		if (error instanceof ChromeError && error !== limit.reason) {
			throw new ChromeError(`${error.message} (${run.where})`);
		}
		throw error;
	}
}

/**
 * Runs `write` with a fresh staging directory inside `outDir` for every file it writes, and moves those files into `outDir` only
 * once it has succeeded, replacing files of the same name: a run that fails, or that a signal ends, leaves `outDir` as it was.
 * Staging inside `outDir` keeps the move a rename within one file system.
 */
async function staged<T>(outDir: string, write: (staging: string) => Promise<T>): Promise<T> {
	mkdirSync(outDir, { recursive: true });
	const staging = mkdtempSync(join(outDir, ".check-"));
	const remove = async () => rmSync(staging, { recursive: true, force: true });
	const release = cleanUpOnSignal(remove);
	try {
		const result = await write(staging);
		for (const name of readdirSync(staging)) {
			renameSync(join(staging, name), join(outDir, name));
		}
		return result;
	} finally {
		await remove();
		release();
	}
}

/** `shots` with each PNG path moved from the staging directory into `outDir`, where staged puts the files. */
function inOutDir(shots: Shot[], outDir: string): Shot[] {
	const moved = (png: string) => join(outDir, basename(png));
	return shots.map((shot) => ({
		...shot,
		png: shot.png && moved(shot.png),
		first: shot.first && { ...shot.first, png: shot.first.png && moved(shot.first.png) },
		elements: shot.elements.map((element) => ({ ...element, png: moved(element.png) })),
	}));
}

/**
 * Opens `file` in headless Chrome for every theme x viewport and optionally writes PNGs to `outDir`:
 * the first viewport before any step, the full page after a scroll sweep (see scrollSweepJs) and the `--do` steps (their state persists into those shots), and a full-page shot
 * of each chosen drill-down view (see chooseViews), each loaded fresh from its hash, so no `--do` state applies to views.
 * Each load and step is followed by a wait until the page has settled (settlePage: frames, fonts, charts drawn, short timers), not a fixed time.
 * Reports as problems console/page errors, network requests, failed loads, page-level horizontal overflow, repeated ids and what a page had
 * still not drawn at the settle deadline; as warnings console warnings, sideways-scrolling containers, cut-off content, tiny diagram text, a
 * missing viewport meta, tall diagrams and charts, figure text crossing its box or other text (FIGURE_TEXT_JS, light theme), steppers that change only their captions, linked parts more than a screen apart
 * (LINKED_JS, light desktop and custom viewports), colour tokens under the contrast their use needs (CONTRAST_JS, desktop and custom viewports) and incomplete scroll sweeps. Reduced motion is emulated except during a filmed action.
 * A ChromeError ends the run with no result and no PNG written: Chrome failed to start or stalled, or the run passed
 * `opts.timeoutSeconds`. The PNGs of a run that succeeds replace those of the same name in `outDir`.
 */
export function check(
	file: string,
	outDir: string | undefined,
	opts: CheckOptions,
): Promise<CheckResult> {
	const name = basename(file).replace(/\.html?$/, "");
	return checkTarget(`file://${resolve(file)}`, name, outDir, opts);
}

/** `check` for the page at `url`, a file's or one served from memory (check-html.ts), whose PNGs are named after `name`. */
export async function checkTarget(
	url: string,
	name: string,
	outDir: string | undefined,
	opts: CheckOptions,
): Promise<CheckResult> {
	const bad = stepsError(opts.steps);
	if (bad) {
		throw new Error(bad);
	}
	const themes = opts.quick ? THEMES.slice(0, 1) : THEMES;
	const stem = `${name}${opts.tag ? `-${opts.tag}` : ""}`;
	// The limit runs from before Chrome starts, so a Chrome that hangs while starting is stopped at it too.
	let current: Run | undefined;
	const limit = new AbortController();
	const timer = setTimeout(() => {
		limit.abort(
			new ChromeError(
				`check passed its ${opts.timeoutSeconds} s limit ${current?.where ?? STARTING}, after ${current?.shots.length ?? 0} page(s): raise --timeout for a page with many views or --do steps`,
			),
		);
	}, opts.timeoutSeconds * 1000);
	try {
		const runCheck = (staging?: string) =>
			withPage(async (cdp) => {
				const run: Run = {
					page: new CheckedPage(cdp, url),
					outDir: staging,
					stem,
					opts,
					shots: [],
					views: { found: [], captured: [], uncaptured: [], templates: [] },
					viewHashes: [],
					stepNotes: new Set(),
					replies: [],
					where: STARTING,
				};
				current = run;
				await shootNamingWhere(run, themes, limit.signal);
				return {
					shots: run.shots,
					views: run.views,
					stepNotes: [...run.stepNotes],
					replies: run.replies,
				};
			}, limit.signal);
		if (!outDir) {
			return await runCheck();
		}
		const result = await staged(outDir, runCheck);
		return { ...result, shots: inOutDir(result.shots, outDir) };
	} finally {
		clearTimeout(timer);
	}
}
