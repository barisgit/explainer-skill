import type { Cdp, ExceptionDetails } from "./cdp.ts";
import { FIGURE_TEXT_JS, type FigureText } from "./figure-text.ts";
import { LINKS_JS, type LinkReport, missingLinkFiles } from "./link-probes.ts";
import { TIMERS_JS, TIMERS_URL } from "./page-js.ts";
import { PAGE_JS, type PageReport } from "./page-probes.ts";
import { settlePage } from "./steps.ts";

/** One emulated screen; the same dimensions and media apply to screenshots and control probes. */
export interface Screen {
	theme: string;
	name: string;
	vp: { width: number; height: number };
}

/** The script-free document a server of a page from memory (check-html.ts) answers with here, on the page's own origin. */
export const BLANK_PATH = "/blank";
/** Chrome asks a server for this on its own, as a request of type Other; one the page makes (an image, a fetch) has another type. */
export const FAVICON_PATH = "/favicon.ico";
/** For a file: the shipped plaintext license is a script-free document of Chrome's shared file:// origin. */
const BLANK_FILE = new URL("../kit/licenses/preact.txt", import.meta.url).href;

/** `url` without its query and hash. */
const documentOf = (url: string) => url.split(/[?#]/)[0] ?? url;

/** A live checked page, a file or one served from memory: error collection, fresh Keep-cleared loads, emulation and layout analysis without screenshots. */
export class CheckedPage {
	readonly cdp: Cdp;
	readonly url: string;
	private readonly blank: string;
	private clearing = false;
	problems: string[] = [];
	warnings: string[] = [];

	constructor(cdp: Cdp, url: string) {
		this.cdp = cdp;
		this.url = url;
		this.blank = url.startsWith("http:") ? new URL(BLANK_PATH, url).href : BLANK_FILE;
		cdp.on("Runtime.exceptionThrown", ({ exceptionDetails: d }) => {
			const message = `page error: ${d.exception?.description ?? d.text}`;
			this.problems.push(`${message.split("\n")[0] ?? message} (at ${errorLocation(d)})`);
		});
		cdp.on("Runtime.consoleAPICalled", ({ type, args }) => this.onConsole(type, consoleText(args)));
		cdp.on("Log.entryAdded", ({ entry }) => {
			if (entry.level === "warning" && entry.source !== "console-api") {
				this.warnings.push(shorten(`${entry.source} warning: ${entry.text}`));
			}
			if (entry.level === "error") {
				this.problems.push(`${entry.source}: ${entry.text} ${entry.url ?? ""}`);
			}
		});
		cdp.on("Network.requestWillBeSent", ({ request, type }) => {
			if (/^(https?|wss?|ftp):/.test(request.url) && !this.isOwn(request.url, type)) {
				this.problems.push(`network request: ${request.url}`);
			}
		});
		cdp.on("Network.loadingFailed", ({ canceled, errorText }) => {
			if (!canceled) {
				this.problems.push(`failed load: ${errorText}`);
			}
		});
	}

	/** Enables diagnostics and tracks short timers on every later document. */
	async start(): Promise<void> {
		await Promise.all(
			["Page", "Runtime", "Log", "Network"].map((d) => this.cdp.send(`${d}.enable`)),
		);
		await this.cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: TIMERS_JS });
	}

	/** Applies the screen before loading, including reduced motion for deterministic settled states. */
	async screen({ theme, name, vp }: Screen): Promise<void> {
		await this.cdp.send("Emulation.setDeviceMetricsOverride", {
			...vp,
			deviceScaleFactor: 1,
			mobile: name === "narrow",
		});
		await this.media(theme, "reduce");
	}

	async media(theme: string, motion: "reduce" | "no-preference") {
		await this.cdp.send("Emulation.setEmulatedMedia", {
			features: [
				{ name: "prefers-color-scheme", value: theme },
				{ name: "prefers-reduced-motion", value: motion },
			],
		});
	}

	/**
	 * Whether a request opens the served page itself, or its blank document while `open` does, or is Chrome's own; any other to its
	 * server is a problem.
	 */
	private isOwn(url: string, type: string | undefined): boolean {
		return type === "Document"
			? documentOf(url) === (this.clearing ? this.blank : this.url)
			: type === "Other" && url === new URL(FAVICON_PATH, this.url).href;
	}

	/** Clears storage from a loaded, script-free document of the page's origin after author unload, never on explicit reloads. */
	async open(hash = ""): Promise<void> {
		this.problems = [];
		this.warnings = [];
		// First accessing Storage in a new-document preload can race Chrome's commit-time storage binding.
		this.clearing = true;
		await this.cdp.load(this.blank);
		this.clearing = false;
		// Unavailable storage needs no clearing; still clear the other area for memory-only pages.
		await this.cdp.evaluate(`for (const name of ["localStorage", "sessionStorage"]) {
			try { window[name]?.clear(); }
			catch (error) {
				if (!(error instanceof DOMException && error.name === "SecurityError")) throw error;
			}
		}`);
		await this.cdp.load(this.url + hash);
		const missing = await settlePage(this.cdp);
		if (missing) {
			this.problems.push(`${hash ? `${hash}: ` : ""}${missing}`);
		}
	}

	/** Collects repeated IDs/overflow as problems and returns layout warnings; console warnings remain in warnings. */
	async inspect({ name, vp }: Screen): Promise<{ warnings: string[]; scrolls: string[] }> {
		const page = await this.cdp.evaluate<PageReport>(PAGE_JS(name === "narrow"));
		this.problems.push(...page.repeated);
		if (page.overflow) {
			this.problems.push(
				`horizontal page overflow at ${vp.width}px; outside any scroll container: ${page.culprits.join(", ") || "unknown"}`,
			);
		}
		return {
			warnings: page.warnings,
			scrolls: page.scrolls.map((s) => `scrolls sideways: ${s}`),
		};
	}

	/**
	 * The text of the figures pack drew, as a reader sees them before the kit scripts run: loads the page with its scripts off,
	 * once its fonts are in. Leaves the tab on that load, so `open` must follow before anything else reads the page.
	 */
	async drawnFigureText(): Promise<FigureText[]> {
		await this.cdp.send("Emulation.setScriptExecutionDisabled", { value: true });
		try {
			await this.cdp.load(this.url);
			await this.cdp.evaluate("document.fonts.ready.then(() => undefined)", true);
			return await this.cdp.evaluate<FigureText[]>(FIGURE_TEXT_JS(true));
		} finally {
			await this.cdp.send("Emulation.setScriptExecutionDisabled", { value: false });
		}
	}

	/** The text of the figures the kit scripts drew as SVG (a Plot) on the page as it is now. */
	liveFigureText(): Promise<FigureText[]> {
		return this.cdp.evaluate<FigureText[]>(FIGURE_TEXT_JS(false));
	}

	/** Checks each inspected document state, not every control-sweep reload of that same document. */
	async inspectLinks(): Promise<string[]> {
		const links = await this.cdp.evaluate<LinkReport>(LINKS_JS);
		this.problems.push(...links.problems);
		// Chrome asks a server for a page's icon at a time of its own, or not at all once it has one, so the page tells.
		if (this.url.startsWith("http:")) {
			this.problems.push(...links.icons.map((url) => `network request: ${url}`));
		}
		return [...links.warnings, ...missingLinkFiles(links.files, this.url)];
	}

	private onConsole(type: string, text: string) {
		if (type === "error") {
			this.problems.push(`console.error: ${text}`);
		}
		// ECharts also sends warnings through console.log.
		if (type === "warning" || /^\[ECharts\]/.test(text)) {
			const hint = /grid\.containLabel/.test(text)
				? " [kit: delete containLabel; charts.js already keeps axis labels inside the grid margins]"
				: "";
			this.warnings.push(shorten(`console.${type}: ${text}`) + hint);
		}
	}
}

/** The top page-owned stack frames, excluding the timer instrumentation, or the syntax-error position. */
function errorLocation(d: ExceptionDetails): string {
	const frames = (d.stackTrace?.callFrames ?? []).filter((f) => f.url !== TIMERS_URL).slice(0, 3);
	if (!frames.length) {
		return `${d.lineNumber + 1}:${d.columnNumber + 1}`;
	}
	return frames
		.map((f) => `${f.functionName || "<anonymous>"} ${f.lineNumber + 1}:${f.columnNumber + 1}`)
		.join(", ");
}

const consoleText = (args: Array<{ value?: unknown; description?: string }>) =>
	args.map((a) => a.value ?? a.description ?? "").join(" ");
const shorten = (text: string) => (text.length > 220 ? `${text.slice(0, 217)}...` : text);
