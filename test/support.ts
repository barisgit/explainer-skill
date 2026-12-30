import { expect } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Cdp } from "../skills/explainer/src/cdp.ts";
import { CheckedPage, type Screen } from "../skills/explainer/src/checked-page.ts";
import { renderMermaid } from "../skills/explainer/src/mermaid.ts";
import { packPage } from "../skills/explainer/src/pack.ts";
import { PackError } from "../skills/explainer/src/pack-error.ts";
import { SETTLE_JS } from "../skills/explainer/src/page-js.ts";
import { runStep, type ShotPath } from "../skills/explainer/src/steps.ts";
import { withTestPage } from "./browser.ts";

/** The skill directory as an installer would copy it. */
export const SKILL_DIR = join(import.meta.dir, "..", "skills", "explainer");

export interface CliResult {
	code: number;
	signal: NodeJS.Signals | number | null;
	stdout: string;
	stderr: string;
}

/** Runs `bun skills/explainer/cli.ts <args>` the way an agent would and captures its streams. */
export async function runCli(args: string[]): Promise<CliResult> {
	const proc = Bun.spawn([process.execPath, join(SKILL_DIR, "cli.ts"), ...args], {
		stdout: "pipe",
		stderr: "pipe",
	});
	const [stdout, stderr, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	return { code, signal: proc.signalCode, stdout, stderr };
}

/** What packHtml made of a page: `error` is the PackError's message (empty when it packed), `warnings` what pack would print. */
export interface Packed {
	error: string;
	warnings: string[];
}

/**
 * Packs a hand-written HTML page through pack's pipeline after prerendering (packPage), writing `output` when it packs. Authors
 * pack only .mdx; the tests of the kit runtime and of the HTML pass write the markup the components render by hand.
 */
export async function packHtml(input: string, output: string): Promise<Packed> {
	try {
		const { html, warnings } = await packPage(dirname(input), async (drawDiagrams) => ({
			html: await drawDiagrams(readFileSync(input, "utf8")),
		}));
		writeFileSync(output, html);
		return { error: "", warnings };
	} catch (e) {
		if (!(e instanceof PackError)) {
			throw e;
		}
		return { error: e.message, warnings: [] };
	}
}

/**
 * Packs `source` as `<name>.mdx` in `dir`, with `files` written beside it first; returns the CLI result and the output path. The
 * page is packed without its source, so what a test finds in it is what the page itself holds (page-source.test.ts has the rest).
 */
export async function packMdx(
	dir: ReturnType<typeof scratch>,
	name: string,
	source: string,
	files: Record<string, string> = {},
): Promise<{ result: CliResult; output: string }> {
	for (const [file, text] of Object.entries(files)) {
		dir.write(file, text);
	}
	const output = dir.path(`${name}.out.html`);
	const input = dir.write(`${name}.mdx`, source);
	return { result: await runCli(["pack", input, "-o", output, "--no-source"]), output };
}

/** packMdx for a page that must pack: fails the test unless pack succeeds with nothing on stderr; returns the output path. */
export async function packedMdx(
	dir: ReturnType<typeof scratch>,
	name: string,
	source: string,
	files: Record<string, string> = {},
): Promise<string> {
	const { result, output } = await packMdx(dir, name, source, files);
	expect(result.stderr).toBe("");
	expect(result.code).toBe(0);
	return output;
}

/** The kit scripts a page can include, in the order pack writes them. */
const KIT_SCRIPTS = [
	"echarts",
	"charts",
	"plot",
	"tabs",
	"views",
	"search",
	"steps",
	"scrolly",
	"code",
	"viewer",
	"link",
	"recall",
	"keep",
	"reply",
];

/** The kit scripts the packed file includes, found by the documentation comment pack puts in front of each. */
export const kitScriptsIn = (file: string): string[] => {
	const html = readFileSync(file, "utf8");
	return KIT_SCRIPTS.filter((name) =>
		html.includes(`${name === "code" ? "<script>" : ""}/* ${name}: `),
	);
};

/** A temporary directory that is removed by `cleanup()`, with a helper to write files into it. */
export function scratch() {
	const root = mkdtempSync(join(tmpdir(), "explainer-test-"));
	return {
		path: (name: string) => join(root, name),
		write(name: string, content: string): string {
			const file = join(root, name);
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(file, content);
			return file;
		},
		cleanup: () => rmSync(root, { recursive: true, force: true }),
	};
}

/** Writes `files` by path below `root`, and the symbolic `links`, each to what it points to. */
export function writeTree(
	root: string,
	files: Record<string, string | Buffer>,
	links: Record<string, string> = {},
) {
	for (const [path, content] of Object.entries(files)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), content);
	}
	for (const [path, to] of Object.entries(links)) {
		symlinkSync(to, join(root, path));
	}
}

/** Every file below `root`, by path, with its text. */
export const filesIn = (root: string) =>
	Object.fromEntries(
		readdirSync(root, { recursive: true, withFileTypes: true })
			.filter((entry) => entry.isFile())
			.map((entry) => join(entry.parentPath, entry.name))
			.sort()
			.map((path) => [path.slice(root.length + 1), readFileSync(path, "utf8")]),
	);

/**
 * Page script that throws "<contract>: <name>" when `body` is false 300 ms after each load. Each contract gets its own throw, so
 * one failure does not hide the others; check reports them as page errors. check waits after every load and step for the timers
 * of up to 1 s a page has pending, so the assertion always runs before check measures and a false one is always reported. A page
 * that needs no step or fresh view uses pageContract instead (#38).
 */
export const pageAssertion = (contract: string, name: string, body: string) =>
	`addEventListener("load", () => setTimeout(() => { if (!(${body})) throw new Error("${contract}: ${name}"); }, 300));`;

/** The screens `check --quick` opens a page at. */
const QUICK_SCREENS: Screen[] = [
	{ theme: "light", name: "desktop", vp: { width: 1440, height: 900 } },
	{ theme: "light", name: "narrow", vp: { width: 390, height: 844 } },
];

/**
 * Drives a packed page as `check --quick` does, with check's own CheckedPage and steps but in the test run's shared Chrome, so a
 * test of the page's behaviour starts no process: at each screen (both at once, each in a browser context of its own), the overview with `steps`, then each of `views` opened fresh.
 * Returns every problem found; an empty list is a pass. Tests of check itself run the CLI.
 */
export async function drivePage(
	output: string,
	steps: string[],
	views: string[] = [],
): Promise<string[]> {
	const found = await Promise.all(
		QUICK_SCREENS.map((screen) =>
			withTestPage((cdp) => driveScreen(cdp, output, screen, steps, views)),
		),
	);
	return found.flat();
}

/** drivePage at one screen. */
async function driveScreen(
	cdp: Cdp,
	output: string,
	screen: Screen,
	steps: string[],
	views: string[],
): Promise<string[]> {
	const page = new CheckedPage(cdp, `file://${output}`);
	const problems: string[] = [];
	const visit = async (hash: string, run: string[]) => {
		await page.open(hash);
		for (const step of run) {
			const { problem } = await runStep(cdp, step, () => `${output}-${screen.name}.png`);
			if (problem) {
				page.problems.push(problem);
			}
		}
		// As check does: the layout the steps leave, which is the fresh one when there are none.
		await page.inspect(screen);
		problems.push(...page.problems.map((problem) => `${screen.name} ${hash}: ${problem}`));
	};
	await page.start();
	await page.screen(screen);
	await visit("", steps);
	for (const view of views) {
		await visit(`#${view}`, []);
	}
	return problems;
}

/** Packs `page` as `<name>.html` in `dir` and drives it (drivePage); fails the test when it does not pack or has a problem. */
export async function packAndDrive(
	dir: ReturnType<typeof scratch>,
	name: string,
	page: string,
	steps: string[],
	views: string[] = [],
) {
	const output = dir.path(`${name}.out.html`);
	expect((await packHtml(dir.write(`${name}.html`, page), output)).error).toBe("");
	expect(await drivePage(output, steps, views)).toEqual([]);
}

/**
 * Page script defining `settled`, a promise of the moment a page has drawn what its load starts: after the load event, then a task
 * queued behind the kit's own load-time tasks, the fonts (charts and plots redraw when theirs arrive), and two frames, so the first
 * resize callbacks have run. Each step is a signal, not a time, so a slow machine only makes the wait longer.
 */
export const SETTLED = `const settled = new Promise((loaded) => addEventListener("load", () => setTimeout(loaded)))
	.then(() => document.fonts.ready)
	.then(() => new Promise(requestAnimationFrame))
	.then(() => new Promise(requestAnimationFrame));`;

/**
 * Page script for packAndRun: once the page has `settled` and packAndRun's `steps` have run (`stepsDone`, defined only when there
 * are steps), evaluates each check in order (one may act, such as a click, for the next) and resolves `contract` with the names of
 * those that are false.
 */
export const pageContract = (checks: Record<string, string>) => `${SETTLED}
var contract = settled.then(() => window.stepsDone).then(() => [${Object.entries(checks)
	.map(([name, body]) => `(${body}) ? "" : ${JSON.stringify(name)}`)
	.join(",\n")}].filter(Boolean));`;

/** A window size a page runs at; `mobile` emulates a phone (touch, mobile viewport). */
export interface Viewport {
	width: number;
	height: number;
	mobile: boolean;
}

/** The desktop window `check` shoots first. */
export const DESKTOP: Viewport = { width: 1440, height: 900, mobile: false };

/** The widths `check` shoots, desktop then phone, so a page run covers the same layouts. */
export const WIDTHS: Viewport[] = [DESKTOP, { width: 390, height: 844, mobile: true }];

/** How packAndRun runs a page; every field has the default given here. */
export interface RunOptions {
	/** How many times the CPU is slowed; 1 runs at full speed. */
	slowdown?: number;
	/** "print" runs the page as it prints. */
	media?: "screen" | "print";
	/** The window sizes, opened at once; default the two `check` uses. */
	widths?: Viewport[];
	/** `check --do` steps, run in order at each width once the page has `settled`, before its pageContract checks. */
	steps?: string[];
	/** Lets the page move (prefers-reduced-motion: no-preference); by default it runs with reduced motion, as `check` does. */
	motion?: boolean;
}

/** Defines `stepsDone` before any page script runs, so a pageContract waits until `finishSteps()` says the steps have run. */
const AWAIT_STEPS = "window.stepsDone = new Promise((done) => { window.finishSteps = done; });";

/**
 * Runs `steps` in the open page once it has `settled`, then lets its contract go on; returns the problems the steps reported. A
 * shot: step writes to `shotPath`.
 */
async function runSteps(cdp: Cdp, steps: string[], shotPath: ShotPath): Promise<string[]> {
	await cdp.evaluate("settled", true);
	const problems: string[] = [];
	for (const step of steps) {
		const { problem } = await runStep(cdp, step, shotPath);
		if (problem) {
			problems.push(problem);
		}
	}
	await cdp.evaluate("finishSteps()");
	return problems;
}

/**
 * Packs `page` as `<name>.html` (packHtml) and runs the packed file with `runPacked`; the pack must succeed.
 */
export async function packAndRun(
	dir: ReturnType<typeof scratch>,
	name: string,
	page: string,
	options: RunOptions = {},
): Promise<string[]> {
	const output = dir.path(`${name}.out.html`);
	expect((await packHtml(dir.write(`${name}.html`, page), output)).error).toBe("");
	return runPacked(output, options);
}

/**
 * Opens a packed page in headless Chrome at each of `widths` (all at once, each in a browser context of its own), with reduced motion and the CPU slowed `slowdown` times
 * (1 runs at full speed), as the screen or, with `media` "print", as it prints. The page's global `contract` is a promise of the
 * failures it found, and the run waits for it, however long the page takes: a page that never settles fails on the test's
 * timeout, never by passing early. Returns those failures, the problems of any `steps` and every uncaught page error, prefixed
 * with the width; an empty list is a pass. A shot: step writes `<output without .html>-<width>-<index>.png`.
 */
export async function runPacked(
	output: string,
	{ widths = WIDTHS, ...options }: RunOptions = {},
): Promise<string[]> {
	const found = await Promise.all(
		widths.map((viewport) => withTestPage((cdp) => runAt(cdp, output, viewport, options))),
	);
	return found.flat();
}

/** runPacked at one window size. */
async function runAt(
	cdp: Cdp,
	output: string,
	viewport: Viewport,
	{ slowdown = 1, media = "screen", steps = [], motion = false }: Omit<RunOptions, "widths">,
): Promise<string[]> {
	const failures: string[] = [];
	cdp.on("Runtime.exceptionThrown", ({ exceptionDetails: d }) =>
		failures.push((d.exception?.description ?? d.text).split("\n")[0] ?? d.text),
	);
	await Promise.all(["Page", "Runtime"].map((domain) => cdp.send(`${domain}.enable`)));
	if (steps.length) {
		await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: AWAIT_STEPS });
	}
	await cdp.send("Emulation.setCPUThrottlingRate", { rate: slowdown });
	await cdp.send("Emulation.setEmulatedMedia", {
		media,
		features: [{ name: "prefers-reduced-motion", value: motion ? "no-preference" : "reduce" }],
	});
	await cdp.send("Emulation.setDeviceMetricsOverride", { ...viewport, deviceScaleFactor: 1 });
	await cdp.load(`file://${output}`);
	if (steps.length) {
		const shotPath: ShotPath = (_selector, index) =>
			`${output.replace(/\.html$/, "")}-${viewport.width}-${index ?? 0}.png`;
		failures.push(...(await runSteps(cdp, steps, shotPath)));
	}
	failures.push(...(await cdp.evaluate<string[]>("contract", true)));
	return failures.map((failure) => `${viewport.width}: ${failure}`);
}

/**
 * Waits in the page for a re-render and the effects and redraws it starts: a frame, a task, another frame. The task's delay orders
 * it after the effects Preact schedules in that frame (a frame, then a task of no delay), not a time to wait for something.
 */
export const FRAMES = `new Promise(requestAnimationFrame).then(() => new Promise((done) => setTimeout(done, 50))).then(() => new Promise(requestAnimationFrame))`;

/**
 * Page expression: waits as check does after a load or a step (SETTLE_JS: frames, the fonts, every chart the reader can see drawn,
 * frames again) and rejects with what is still missing at its deadline, so the test fails naming it.
 */
const SETTLE = `(${SETTLE_JS}).then((missing) => { if (missing) throw new Error(missing); })`;

/** Opens `url` (or reloads, keeping storage) and waits until the page has settled (SETTLE). */
export async function load(cdp: Cdp, url?: string) {
	await cdp.load(url);
	await cdp.evaluate(SETTLE, true);
}

/**
 * Runs `action` in the page, waits for the re-render and the redraws it starts (SETTLE), and returns the page's `state` expression.
 */
export const act = <T>(cdp: Cdp, action: string, state: string) =>
	cdp.evaluate<T>(`(() => { ${action} })(), ${SETTLE}.then(() => (${state}))`, true);

/** How long `until` waits for its condition, far above any write a test waits for. */
const UNTIL_DEADLINE_MS = 3000;

/**
 * Waits, a frame at a time, until the page expression `condition` holds, and says whether it did before the deadline: for state
 * a page writes after an action settles (history, storage), which no fixed delay orders.
 */
export const until = (cdp: Cdp, condition: string) =>
	cdp.evaluate<boolean>(
		`new Promise((done) => { const end = performance.now() + ${UNTIL_DEADLINE_MS}; const poll = () => { if (${condition}) done(true); else if (performance.now() > end) done(false); else requestAnimationFrame(poll); }; poll(); })`,
		true,
	);

/**
 * Opens a packed page in headless Chrome with reduced motion, at `viewport` (default the desktop), and runs `fn`; fails on any
 * uncaught page error or console error or warning.
 */
export function inPage<T>(
	output: string,
	fn: (cdp: Cdp) => Promise<T>,
	viewport: Viewport = DESKTOP,
): Promise<T> {
	return withTestPage(async (cdp) => {
		const errors: string[] = [];
		cdp.on("Runtime.exceptionThrown", ({ exceptionDetails: d }) =>
			errors.push(d.exception?.description ?? d.text),
		);
		cdp.on("Runtime.consoleAPICalled", ({ type, args }) => {
			if (type === "error" || type === "warning") {
				errors.push(`${type}: ${JSON.stringify(args)}`);
			}
		});
		await Promise.all(["Page", "Runtime"].map((domain) => cdp.send(`${domain}.enable`)));
		await cdp.send("Emulation.setEmulatedMedia", {
			features: [{ name: "prefers-reduced-motion", value: "reduce" }],
		});
		await cdp.send("Emulation.setDeviceMetricsOverride", { ...viewport, deviceScaleFactor: 1 });
		await load(cdp, `file://${output}`);
		const result = await fn(cdp);
		expect(errors).toEqual([]);
		return result;
	});
}

/** What the window shows inside `clip` (page pixels at scale 1), handed as an ImageData to the page function `read`. */
export async function onPixels<T>(
	cdp: Cdp,
	clip: { x: number; y: number; width: number; height: number },
	read: string,
): Promise<T> {
	const { data } = await cdp.send<{ data: string }>("Page.captureScreenshot", {
		clip: { ...clip, scale: 1 },
	});
	return cdp.evaluate<T>(
		`new Promise((done) => { const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const g = c.getContext("2d"); g.drawImage(img, 0, 0); done((${read})(g.getImageData(0, 0, c.width, c.height))); }; img.src = "data:image/png;base64,${data}"; })`,
		true,
	);
}

/** The rendered diagram's SVGs: the one wide screens show, then any phone copy; fails the test when the source does not render. */
export function copiesOf(source: string): string[] {
	const diagram = renderMermaid(source);
	if (diagram instanceof Error) {
		throw diagram;
	}
	return diagram.phone ? [diagram.svg, diagram.phone] : [diagram.svg];
}

/** The rendered diagram's SVG as wide screens show it, failing the test when the source does not render. */
export const svgOf = (source: string): string => copiesOf(source)[0] ?? "";

/** The message a source fails with, or "rendered". */
export function failureOf(source: string): string {
	const diagram = renderMermaid(source);
	return diagram instanceof Error ? diagram.message : "rendered";
}
