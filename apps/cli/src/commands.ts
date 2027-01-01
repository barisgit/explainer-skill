import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import {
	authorTsconfig,
	type CheckOptions,
	check,
	embedSource,
	kitReferences,
	PackError,
	type PackOptions,
	pack,
	readSource,
	report,
	serve,
	serveHub,
	VERSION,
	writeSource,
} from "@fig/core";
import { DEFAULT_TIMEOUT_SECONDS } from "@fig/core/internal/check.ts";
import { CONTROL_BUDGET_MS, CONTROL_LIMIT } from "@fig/core/internal/control-sweep.ts";
import { findIcons } from "@fig/core/internal/icons.ts";
import { pageSources } from "@fig/core/internal/mdx/sources.ts";
import { SCROLL_BUDGET_MS } from "@fig/core/internal/page-probes.ts";
import { DRAG_FORM } from "@fig/core/internal/step-drag.ts";
import { MAX_WAIT_MS, stepsError } from "@fig/core/internal/steps.ts";
import { hasEndpointSlot, PAGE_ID, UNSENDABLE } from "@fig/embed";
import { dev } from "./dev.ts";
import {
	exampleDoc,
	exampleListing,
	kitListing,
	labelsBlock,
	leavesListing,
	topicDoc,
} from "./kit-listing.ts";
import { CLI } from "./name.ts";

/** One command: its help texts, the flags it accepts (`-o <file>  text` takes a value; `--quick  text` is a switch) and what it runs. */
export interface Command {
	summary: string;
	usage: string;
	flags: string[];
	examples: string[];
	/** How many arguments it takes; 1 when left out. */
	maxArgs?: number;
	run: (args: string[], flags: Map<string, string[]>) => Promise<number>;
}

/**
 * `kit types`: prints the tsconfig for the .mdx pages in the current directory, and on stderr which files it covers, since a file
 * a page imports later needs a new one.
 */
async function types(): Promise<number> {
	const dir = process.cwd();
	if (!readdirSync(dir).some((name) => name.endsWith(".mdx"))) {
		return usage(
			"kit types makes a tsconfig.json for the .mdx pages in the current directory, and there are none: run it beside page.mdx",
		);
	}
	try {
		const sources = await pageSources(dir);
		console.log(authorTsconfig(dir, sources));
		console.error(
			sources.length
				? `kit types: config only, not checked yet; covers ${sources.map((file) => relative(dir, file)).join(", ")} and the files they import; run bun --check; run it again when a page imports another file`
				: "kit types: the pages import no .ts or .tsx file, so there is nothing to check yet; run it again when one does",
		);
		return 0;
	} catch (e) {
		if (!(e instanceof PackError)) {
			throw e;
		}
		console.error(`error: ${e.message}`);
		return 1;
	}
}

/** A path as a shell reads it back, whatever the page that names it put in it. */
const shellArg = (path: string) =>
	/^[\w./-]+$/.test(path) ? path : `'${path.replaceAll("'", "'\\''")}'`;

/** Chrome limits each emulated dimension to 10,000,000 px; zero disables the override. */
function viewportSize(text: string) {
	const match = /^([1-9]\d*)x([1-9]\d*)$/.exec(text);
	const width = Number(match?.[1]);
	const height = Number(match?.[2]);
	return width <= 10_000_000 && height <= 10_000_000 ? { width, height } : undefined;
}

/** Parses the scheduling overrides before allocating Chrome or an output directory. */
function checkSchedule(
	flags: Map<string, string[]>,
): Pick<CheckOptions, "viewports" | "sweepBudgetMs" | "timeoutSeconds"> | string {
	const timeout = flags.get("--timeout")?.[0];
	const timeoutSeconds = timeout === undefined ? DEFAULT_TIMEOUT_SECONDS : Number(timeout);
	if (!(timeoutSeconds > 0)) {
		return `--timeout takes a number of seconds above 0, not "${timeout}"`;
	}
	const textBudget = flags.get("--budget")?.[0];
	const budget = Number(textBudget?.replace(/s$/, ""));
	if (
		textBudget !== undefined &&
		(!/^\d+s?$/.test(textBudget) || budget < CONTROL_BUDGET_MS / 1000 || budget > 600)
	) {
		return `--budget takes 8 to 600 whole seconds, not "${textBudget}"`;
	}
	const viewports: CheckOptions["viewports"] = [];
	for (const text of flags.get("--viewport") ?? []) {
		const size = viewportSize(text);
		if (!size) {
			return `--viewport takes a width and height from 1 to 10000000 as WxH, e.g. 1920x1080, not "${text}"`;
		}
		viewports.push(size);
	}
	return {
		viewports,
		sweepBudgetMs: textBudget === undefined ? undefined : budget * 1000,
		timeoutSeconds,
	};
}

/** Only allocate a PNG destination when the command requested a capture. */
function screenshotDir(out: string | undefined, shots: boolean, steps: string[]) {
	return shots || steps.some((step) => /^(shot|film):/.test(step))
		? resolve(out ?? mkdtempSync(join(tmpdir(), "explainer-check-")))
		: undefined;
}

/** Report unused capture settings on stderr, even when stdout is JSON. */
function warnIgnoredScreenshotFlags(flags: Map<string, string[]>) {
	const ignored = ["--out", "--tag"].filter((flag) => flags.has(flag));
	if (ignored.length) {
		console.error(
			`warning: ${ignored.join(" and ")} ${ignored.length === 1 ? "is" : "are"} ignored without --shots or --do shot:<css>.`,
		);
	}
}

/** `kit example [name]`: the list of worked examples, or one's source. */
function example(name: string | undefined): number {
	const doc = name === undefined ? exampleListing() : exampleDoc(name);
	if (doc === undefined) {
		return usage(`there is no example "${name}". Run: ${CLI} kit example`);
	}
	console.log(doc);
	return 0;
}

/** The --host and --port of a command that serves, or what is wrong with them. */
function listenOn(flags: Map<string, string[]>): { host: string; port: number } | string {
	const text = flags.get("--port")?.[0] ?? "4747";
	const port = Number(text);
	return /^\d+$/.test(text) && port <= 65535
		? { host: flags.get("--host")?.[0] ?? "127.0.0.1", port }
		: `--port takes a port number, such as 4747, not "${text}"`;
}

const isDirectory = (path: string) =>
	statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;

/** `serve` with a directory or several targets: all their pages behind one index. */
async function hub(targets: string[], flags: Map<string, string[]>): Promise<number> {
	const single = ["--wait", "--id"].filter((flag) => flags.has(flag));
	if (single.length) {
		return usage(`${single.join(" and ")} needs one packed file, not a directory or several files`);
	}
	const missing = targets.filter((target) => !existsSync(target));
	if (missing.length) {
		return usage(`serve needs existing packed files or directories, not ${missing.join(", ")}`);
	}
	const at = listenOn(flags);
	if (typeof at === "string") {
		return usage(at);
	}
	const [first = "."] = targets;
	const beside = isDirectory(first) ? first : dirname(first);
	return serveHub(targets, {
		...at,
		data: resolve(flags.get("--data")?.[0] ?? join(beside, "replies")),
	});
}

/** Parses `--embed` and `--chrome` for `pack`; returns a usage error string on an invalid combination. */
function packOptions(flags: Map<string, string[]>): PackOptions | string | undefined {
	const embed = flags.has("--embed");
	const chrome = flags.get("--chrome")?.[0];
	if (chrome !== undefined && !embed) {
		return "--chrome needs --embed";
	}
	if (chrome !== undefined && chrome !== "full" && chrome !== "bare") {
		return `--chrome takes full or bare, not "${chrome}"`;
	}
	return embed ? { embed: true, ...(chrome ? { chrome } : {}) } : undefined;
}

/** One spec per command: drives dispatch, flag validation and --help. Exit codes: 0 ok, 1 problems found, 2 usage. */
export const COMMANDS: Record<string, Command> = {
	kit: {
		summary:
			"List what an .mdx page can use, one line per component and feature, or print one's documentation. kit icons searches Lucide names and tags; kit leaves lists the smaller components the others are built from; kit example lists the worked examples and prints one's page.mdx; kit types prints a tsconfig.json that typechecks the page's own .ts and .tsx files with bun --check; kit labels prints the kit's texts as a frontmatter labels block to translate.",
		usage: "kit [<name> | leaves | icons [word] | example [decision | tour] | types | labels]",
		maxArgs: 2,
		flags: [],
		examples: [
			"kit",
			"kit Stepper",
			"kit leaves",
			"kit icons checkmark",
			"kit page",
			"kit example decision",
			"kit types > tsconfig.json",
			"kit labels",
		],
		run: async ([topic, name]) => {
			if (topic === "icons") {
				console.log(
					name
						? findIcons(name).join(" ") || "No matching icons."
						: [
								'import { Play, Check } from "kit/icons";   // Lucide, MDX or client; only used icons ship.',
								'<button type="button" class="btn"><Play />Play</button>',
								"btn primary: confirm; btn: secondary; btn quiet: utility; btn danger: destructive. For results: kit Verdict.",
								'16 px, currentColor, decorative. Alone: <Check label="Complete" size={20} />.',
								'kit icons <word> searches names and tags. In a live host import from "@fig/core/icons".',
							].join("\n"),
				);
				return 0;
			}
			if (topic === "example") {
				return example(name);
			}
			if (name !== undefined) {
				return usage(`kit takes one argument, not ${topic}, ${name}. Run: ${CLI} kit --help`);
			}
			if (!topic) {
				console.log(await kitListing());
				return 0;
			}
			if (topic === "leaves") {
				console.log(await leavesListing());
				return 0;
			}
			if (topic === "types") {
				return types();
			}
			if (topic === "labels") {
				console.log(labelsBlock());
				return 0;
			}
			const doc = topicDoc(topic);
			if (doc === undefined) {
				return usage(`the kit has no component or feature "${topic}". Run: ${CLI} kit`);
			}
			console.log(doc);
			return 0;
		},
	},
	pack: {
		summary:
			"Render an .mdx page into one HTML file that loads nothing: its CSS, images, fonts and the kit scripts it uses inlined, Mermaid fences drawn, code shipped only for client components. Fails on any network dependency. With --embed, adds the bridge for @fig/embed's mountFig (auto-height, theme/token sync, live answers). The page carries its own source, so unpack can give it back to whoever is asked to change it: readers receive page.mdx and every file of yours it imports whole, unused data and comments included. --no-source leaves it out.",
		usage: "pack <page.mdx> -o <artifact.html> [--embed] [--chrome <full|bare>] [--no-source]",
		flags: [
			"-o <file>             output path (required)",
			"--embed               pack for embedding inside a host app via @fig/embed's mountFig",
			"--chrome <full|bare>  with --embed: bare omits masthead, contents rail and reader bar (default: full)",
			"--no-source           leave the page's source out, when its files hold anything readers must not see",
		],
		examples: [
			"pack page.mdx -o artifact.html",
			"pack page.mdx -o lesson.html --embed --chrome bare",
			"pack page.mdx -o artifact.html --no-source",
		],
		run: async ([input], flags) => {
			const out = flags.get("-o")?.[0];
			if (!input || !out) {
				return usage("pack needs a page and -o. Example: pack page.mdx -o artifact.html");
			}
			if (extname(input).toLowerCase() !== ".mdx") {
				return usage(
					`pack takes an .mdx page, not "${input}": write the page as page.mdx (${CLI} kit lists what it can use)`,
				);
			}
			if (!existsSync(input)) {
				return usage(
					`pack needs an existing page, not "${input}". Example: pack page.mdx -o artifact.html`,
				);
			}
			const options = packOptions(flags);
			if (typeof options === "string") {
				return usage(options);
			}
			try {
				const { html: page, warnings, reads } = await pack(input, options);
				const { html, note } = flags.has("--no-source")
					? { html: page, note: "" }
					: await embedSource(page, input, reads);
				// Resolved, since Bun on Windows fails to make ".", which is there.
				mkdirSync(dirname(resolve(out)), { recursive: true });
				writeFileSync(out, html);
				console.log(
					`packed ${out} (${(html.length / 1024).toFixed(0)} KB), no network dependencies${note && `\n${note}`}${warnings.map((w) => `\nwarning: ${w}`).join("")}\nnext: ${CLI} check ${out}`,
				);
				return 0;
			} catch (e) {
				if (!(e instanceof PackError)) {
					throw e;
				}
				console.error(`pack failed:\n${e.message}`);
				return 1;
			}
		},
	},
	unpack: {
		summary:
			"Write a packed page's own source back as files (page.mdx and every file it imports, whole, unused data and comments included), to change it and pack it again: with the same kit version that gives the same page, byte for byte. A page packed with --no-source has none. pack runs the page's code, so look over source from someone else before you pack it.",
		usage: "unpack <artifact.html> [-o <dir>] [--force]",
		flags: [
			"-o <dir>  directory to write to, made when missing (default: <artifact>-source here)",
			"--force   replace files that are already there",
		],
		examples: ["unpack artifact.html", "unpack artifact.html -o plan"],
		run: async ([input], flags) => {
			if (!input || !existsSync(input) || flags.get("-o")?.[0] === "") {
				return usage("unpack needs an existing packed file, and -o a directory: see unpack --help");
			}
			const dir = flags.get("-o")?.[0] ?? `${basename(input, extname(input))}-source`;
			try {
				const { kit, entry, files, options } = await readSource(readFileSync(input, "utf8"));
				writeSource(files, dir, flags.has("--force"));
				const page = join(dir, entry);
				const embedFlags = options?.embed
					? ` --embed${options.chrome === "bare" ? " --chrome bare" : ""}`
					: "";
				console.log(
					`unpacked ${files.size} file${files.size === 1 ? "" : "s"} into ${dir}; the page is ${page}${kit === VERSION ? "" : `\nwarning: it was packed with kit ${kit} and this is ${VERSION}, so packing it again may draw it differently`}\nIf it is someone else's, look over the files before you pack them: pack runs their code.\nnext: change it, then ${CLI} pack ${shellArg(page)} -o ${shellArg(input)}${embedFlags}`,
				);
				return 0;
			} catch (e) {
				// The disk's own refusals (a directory for a page, no room, no permission) are as plain as ours.
				if (!(e instanceof PackError || (e instanceof Error && "errno" in e))) {
					throw e;
				}
				console.error(`unpack failed: ${input}: ${e.message}`);
				return 1;
			}
		},
	},
	check: {
		summary: `Open a packed file in headless Chrome: light+dark x desktop(1440)+narrow(390). Checks the overview, tabs and chosen drill-down views without saving PNGs. Add --shots for first-viewport and full-page PNGs, or --do shot:<css> for an element. Full-page PNGs put document-sticky boxes in flow and omit viewport-fixed overlays, listing visible author-fixed omissions as grouped warnings (text and JSON); the kit's contents rail is omitted silently. First-screen and --do shot:<css> PNGs keep them. Capture preserves scroll and interaction state, deferring timers and animation frames without discarding them. Sweeps the document and inner auto/scroll containers on each overview and view, so errors thrown by scroll handlers and IntersectionObserver callbacks are caught (one shared ${SCROLL_BUDGET_MS / 1000} s budget per page load; warns if an end was not reached). A default run also samples up to ${CONTROL_LIMIT} initially visible kit controls once on the light-desktop overview, each fresh with Keep cleared (${CONTROL_BUDGET_MS / 1000} s total including cleanup; no extra scroll sweeps or PNGs). One per role/component: view links, stepper navigation, DOM legends, choices and disclosures; graphical legends and ranges need --do. Findings name the control; incomplete coverage warns. --quick or --do skips it. After each load and step it waits until the page has settled: fonts loaded, every visible chart drawn, and the timers of up to 1 s the page set have run; what is still missing after 10 s is a problem. Prints first-screen info and the reading load. Problems (exit 1): errors, network requests, overflow, ids on more than one element, links to a missing #target, a failed --do step, and a --view hash that shows no view. Warnings: a section or ### topic with a wall of text and no figure, table, diagram or code, colour tokens short of their contrast, links to missing files, Markdown links left literal, console warnings, tiny diagram text, content cut off inside an overflow:hidden box, a missing viewport meta, over-tall diagrams and charts, text inside a drawn Chart or Plot that crosses the figure's box or other text, sideways-scrolling containers, oversized pinned drawing columns, steppers whose steps change only their captions, and linked parts (a data-ref, a stepper's captions and parts) more than a screen apart at desktop and custom sizes. When Chrome fails to start or stops answering, or the run passes --timeout, check prints one error line and exits 1 with no report.`,
		usage:
			"check <artifact.html> [--do <step>]... [--view <hash|all|none>]... [--viewport <WxH>]... [--budget <s>] [--quick] [--shots] [--tag <name>] [--out dir] [--timeout <seconds>] [--json]",
		flags: [
			`--do <step>      run on each overview in order, repeatable. With --shots, first-viewport PNGs show the state before the steps and full-page PNGs the state after. Views load fresh without the steps.\n                   click:<css>          first match (HTML or SVG DOM click, element focused first)\n                   click:<css>@all      every match in turn, re-queried before each click (the output says how many)\n                   click:<css>@<n>      the n-th match, 0-based\n                   click:<x,y>          real mouse click at a viewport point; reports what it hit\n                   ${DRAG_FORM}     real left-button drag, including canvas dataZoom sliders\n                   hover:<css | x,y>    real mouse move; fires :hover and chart tooltips (a tooltip is not in the full-page PNGs, which are taken after a relayout)\n                   focus:<css>          focus the first match, so key: reaches it\n                   key:<Key>            to the focused element: ArrowLeft/Right/Up/Down, Enter, Space, Escape, Tab, Home, End, Backspace, or one character; arrows move a focused range by its step and a select by one option\n                   type:<css>=<text>    type over the first match's text key by key (a newline presses Enter), then leave it, so input and change fire; type:#q= clears it\n                   set:<css>=<value>    set a range, select, date or other field's value at once, then fire input and change; a slider over a list of values takes the place in the list, from 0\n                   shot:<css>           PNG of the first match's box as the page is at this step (@all: each match; @<n>: that one), per theme and size, listed in the report\n                   film:<css>           timed PNG strip of the visible region during the next action or wait (motion on for up to 1.1 s of frames; click uses the real mouse, no @all clicks). No motion: note only.\n                   wait:<ms>            let that many milliseconds (up to ${MAX_WAIT_MS}) pass, so a running animation moves on between shots: click:'#line [data-play]' (check runs with reduced motion, which holds a Sim still), then wait:500, shot:#line\n                   reply                print current reply Markdown without copying or sending (JSON: replies, per step/theme/size); needs a page packed with the current kit\n                   reload               reload the page, keeping what it saved for the reader (kit keep); each load otherwise starts with empty storage\n                   Points are unsigned-integer viewport pixels after preceding scrolls. hover:<css> scrolls to its target and hovers its centre. Click/drag notes report hit targets, observed chart events and hash changes per theme/size, not mark indices or a full state diff.\n                   Attribute values may be unquoted: [value=0] works. The value of type: and set: starts after the first = outside [...].`,
			"--viewport <WxH>  add a desktop-mode size in CSS pixels, named by its dimensions in reports and PNGs; repeatable. Keeps the default desktop and narrow sizes",
			"--budget <s>     raise the sweep budgets (8–600 whole seconds, e.g. 60). Applies per scroll load and once to the control sweep, including cleanup; the 12-control cap is lifted. --timeout still limits the whole run",
			"--quick          light theme only; skip first-screen info and the control sweep. overview PNG names omit the theme (desktop.png, narrow.png)",
			"--view <what>    choose chapters and drill-down views to check. The report lists every view hash found (inactive tabs, links and static views) and which were checked. Default: the first hash of each view name, at most 6 names. --view all = every hash found. A hash (repo/mobile) checks exactly the hashes given; repeatable. none = overview only. Hashes only a script navigates to are never found: pass them as --view name/param.",
			"--shots          save first-viewport and full-page PNGs per theme and size, plus full-page PNGs of checked views; --quick skips first-viewport PNGs",
			"--tag <name>     add to the PNG names (a name, no path) so states do not overwrite each other; with --quick too (kind-desktop.png)",
			"--out <dir>      PNG directory, created only for --shots, shot: or film: (default: a new temp directory, printed in the report); a run that stops with an error publishes no PNGs there",
			`--timeout <s>    stop after this many seconds, Chrome's start-up included (default ${DEFAULT_TIMEOUT_SECONDS}): Chrome is stopped, nothing is reported, and the error says where the run was`,
			"--json           machine-readable result on stdout",
		],
		examples: [
			"check artifact.html",
			"check artifact.html --quick --shots --out shots",
			"check artifact.html --viewport 1920x1080 --viewport 1280x720 --budget 60",
			"check artifact.html --do 'click:[role=tab]@all' --do 'click:.plot-legend button@1'",
			"check artifact.html --do click:'[data-go=\"1\"]' --do click:'[data-go=\"1\"]' --shots --tag step3",
			"check artifact.html --do focus:[data-stepper] --do key:ArrowLeft --do key:ArrowLeft",
			"check artifact.html --do click:700,300 --do hover:#chart",
			"check artifact.html --do hover:#chart --do drag:200,300-320,300",
			"check artifact.html --do 'type:#search=heat pump' --do 'set:select[name=unit]=kWh'",
			"check artifact.html --quick --do shot:section@all",
			"check artifact.html --do film:#lab --do click:#after",
			"check artifact.html --do click:#choice --do reply --json",
			"check artifact.html --do shot:#chart --do 'click:.fig [role=tab]@1' --do shot:#chart",
			"check artifact.html --do click:'#line [data-play]' --do wait:500 --do shot:#line --do wait:500 --do shot:#line",
			"check artifact.html --view option/block-sort",
			"check artifact.html --view all",
		],
		run: async ([file], flags) => {
			if (!file || !existsSync(file)) {
				return usage(`check needs an existing file. Example: check artifact.html`);
			}
			const unpacked = await kitReferences(readFileSync(file, "utf8"));
			if (unpacked.length) {
				return usage(
					`${file} still references ${unpacked.join(", ")}: check opens packed files. Run: pack page.mdx -o artifact.html, then check artifact.html`,
				);
			}
			const steps = flags.get("--do") ?? [];
			const bad = stepsError(steps);
			if (bad) {
				return usage(bad);
			}
			const schedule = checkSchedule(flags);
			if (typeof schedule === "string") {
				return usage(schedule);
			}
			// The tag becomes part of each PNG's file name, so a path in it would write outside --out (and outside staging).
			const tag = flags.get("--tag")?.[0] ?? "";
			if (/[\\/]/.test(tag) || tag === "." || tag === "..") {
				return usage(
					`--tag takes a name to add to file names, without a path separator, not "${tag}"`,
				);
			}
			const takeShots = flags.has("--shots");
			const out = screenshotDir(flags.get("--out")?.[0], takeShots, steps);
			const { shots, views, stepNotes, replies } = await check(file, out, {
				steps,
				views: flags.get("--view") ?? [],
				tag,
				quick: flags.has("--quick"),
				shots: takeShots,
				...schedule,
			});
			if (!out) {
				warnIgnoredScreenshotFlags(flags);
			}
			const ok = shots.every((s) => !s.problems.length);
			if (flags.has("--json")) {
				console.log(JSON.stringify({ ok, out, shots, views, stepNotes, replies }, null, 2));
			} else {
				console.log(report(out, shots, views, stepNotes, replies));
			}
			return ok ? 0 : 1;
		},
	},
	dev: {
		summary:
			"Serve an .mdx page while you write it: it is packed in memory (no file is written), packed again when a file in its directory or beside one it imports changes, and open tabs reload. A pack that fails shows its error over the last page that packed. Use pack for the file you send, and serve for replies.",
		usage: "dev <page.mdx> [--port <n>] [--host <addr>]",
		flags: [
			"--port <n>     port to listen on (default 4747)",
			"--host <addr>  address to listen on (default 127.0.0.1, this machine only); 0.0.0.0 lets a phone on the same network open the page, and anyone else there",
		],
		examples: ["dev page.mdx", "dev page.mdx --port 4800"],
		run: async ([file], flags) => {
			if (!file || extname(file).toLowerCase() !== ".mdx" || !existsSync(file)) {
				return usage(
					`dev needs an existing .mdx page${file ? `, not "${file}"` : ""}. Example: dev page.mdx`,
				);
			}
			const at = listenOn(flags);
			return typeof at === "string" ? usage(at) : dev(file, at);
		},
	},
	serve: {
		summary:
			"Serve a packed page so its readers' replies come back here: the reply dialog gets Send beside Copy, each reply is printed as it arrives (a header line, then its Markdown indented two spaces) and kept as .md and .json in the data directory. Pack with the current kit. Notes are enabled by default; reply: false still allows reply questions. The page keeps one URL, and a changed file is served as its next version, readers' unsent answers kept. A copy opened elsewhere (file://, email) sends to the replyTo URL it prints, written in the page's frontmatter. Given a directory or several files, it serves all their pages, each at its own URL named after its file, with an index at /; a page packed into the directory later joins them.",
		maxArgs: Number.POSITIVE_INFINITY,
		usage:
			"serve <artifact.html | dir>... [--id <name>] [--port <n>] [--host <addr>] [--data <dir>] [--wait]",
		flags: [
			"--wait           print the next reply, then stop serving and exit (one file only)",
			"--id <name>      the page's id in its URL and replyTo (default: the file name, lowercase; one file only)",
			"--port <n>       port to listen on (default 4747); keep it, since the URL is where saved answers live",
			"--host <addr>    address to listen on (default 127.0.0.1, this machine only); 0.0.0.0 lets a team on the same network open the page. The API is anonymous: anyone who reaches it can read the page and post replies, so use it on a trusted network only",
			"--data <dir>     where replies and versions are kept (default: replies/ beside the first file, or in the first directory)",
		],
		examples: [
			"serve artifact.html",
			"serve artifact.html --wait",
			"serve plan.html --id plan --port 4800",
			"serve plan.html --host 0.0.0.0",
			"serve dist",
			"serve plan.html report.html",
		],
		run: async (files, flags) => {
			const [file] = files;
			if (files.length > 1 || (file && isDirectory(file))) {
				return hub(files, flags);
			}
			if (!file || !existsSync(file)) {
				return usage("serve needs an existing packed file. Example: serve artifact.html");
			}
			const html = readFileSync(file, "utf8");
			const unpacked = await kitReferences(html);
			if (unpacked.length) {
				return usage(
					`${file} still references ${unpacked.join(", ")}: serve takes packed files. Run: pack page.mdx -o artifact.html`,
				);
			}
			if (!hasEndpointSlot(html)) {
				return usage(`${file}: ${UNSENDABLE}. Then: pack page.mdx -o ${basename(file)}`);
			}
			const id = flags.get("--id")?.[0] ?? basename(file, extname(file)).toLowerCase();
			if (!PAGE_ID.test(id)) {
				return usage(
					`the page id "${id}" must be lowercase letters, digits, - or _ (up to 64): pass --id, such as --id plan`,
				);
			}
			const at = listenOn(flags);
			if (typeof at === "string") {
				return usage(at);
			}
			const data = resolve(flags.get("--data")?.[0] ?? join(dirname(file), "replies"));
			return serve(resolve(file), { ...at, id, data, wait: flags.has("--wait") });
		},
	},
};

/** Reports a usage error on stderr; returns the exit code for it. */
export function usage(message: string): number {
	console.error(`error: ${message}`);
	return 2;
}
