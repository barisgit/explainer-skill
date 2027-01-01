import {
	type CheckOptions,
	type CheckResult,
	checkTarget,
	DEFAULT_TIMEOUT_SECONDS,
} from "./check.ts";
import { BLANK_PATH, FAVICON_PATH } from "./checked-page.ts";
import { stepsError } from "./steps.ts";

/** `check`'s options, each with the CLI's default. */
export interface CheckHtmlOptions extends Partial<CheckOptions> {
	/** Where `shots` and `shot:` and `film:` steps write their PNGs, which need it; without them nothing is written there. */
	outDir?: string;
}

export interface CheckHtmlResult extends CheckResult {
	/** Whether no screen has a problem; warnings do not count. */
	ok: boolean;
	/** Every screen's problems in the order of `shots`, so one that shows on several screens comes once for each. */
	problems: string[];
	/** Every screen's warnings, likewise. */
	warnings: string[];
}

const PAGE_PATH = "/page.html";
/** Chrome refuses a served page's unload listeners, as an error, where it takes a file's. */
const UNLOAD = { "permissions-policy": "unload=(self)" };

/** Serves the page and the blank document its storage is cleared on, to this machine only; anything else is not there, a missing favicon without an error. */
function servePage(html: string) {
	const bodies: Record<string, [string, string]> = {
		[PAGE_PATH]: [html, "text/html"],
		[BLANK_PATH]: ["", "text/plain"],
	};
	return Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch(request) {
			const { pathname } = new URL(request.url);
			const [body, type] = bodies[pathname] ?? [];
			return body === undefined
				? new Response(null, { status: pathname === FAVICON_PATH ? 204 : 404 })
				: new Response(body, { headers: { "content-type": `${type}; charset=utf-8`, ...UNLOAD } });
		},
	});
}

/** The options with their defaults; an Error for a step check cannot run, PNGs that have nowhere to go or a tag that would lead them elsewhere. */
function checkOptions({ outDir, ...options }: CheckHtmlOptions) {
	const opts: CheckOptions = {
		steps: options.steps ?? [],
		views: options.views ?? [],
		tag: options.tag ?? "",
		quick: options.quick ?? false,
		shots: options.shots ?? false,
		timeoutSeconds: options.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS,
		viewports: options.viewports ?? [],
		sweepBudgetMs: options.sweepBudgetMs,
	};
	const bad = stepsError(opts.steps);
	if (bad) {
		throw new Error(bad);
	}
	const takesPngs = opts.shots || opts.steps.some((step) => /^(shot|film):/.test(step));
	if (takesPngs && !outDir) {
		throw new Error("checkHtml needs outDir for the PNGs of shots, shot: and film: steps");
	}
	if (/[\\/]/.test(opts.tag)) {
		throw new Error(`tag is a name to add to file names, without a path separator: ${opts.tag}`);
	}
	return { opts, outDir: takesPngs ? outDir : undefined };
}

/**
 * `check` for a packed page held in memory: headless Chrome opens it from a server on this machine that lasts as long as the
 * check, so the page is never written to disk. What it reports is what `check` reports for a file with nothing beside it: any request but
 * for the page itself is a problem, and a relative link to another file a warning. Throws as `check` does when Chrome fails or
 * the time limit passes.
 */
export async function checkHtml(
	html: string,
	options: CheckHtmlOptions = {},
): Promise<CheckHtmlResult> {
	const { opts, outDir } = checkOptions(options);
	const server = servePage(html);
	try {
		const result = await checkTarget(new URL(PAGE_PATH, server.url).href, "page", outDir, opts);
		const problems = result.shots.flatMap((shot) => shot.problems);
		const warnings = result.shots.flatMap((shot) => shot.warnings);
		return { ...result, ok: !problems.length, problems, warnings };
	} finally {
		await server.stop(true);
	}
}
