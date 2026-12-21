/**
 * Measures the kit's controls and figures in a packed page with stories/geometry.ts and figure-geometry.ts (the rules are
 * there). build/stories.ts runs it on every story at a desktop and a phone width; run alone it draws the guides over a page for a person to look at:
 *   bun build/story-geometry.ts <page.html> [--out shot.png] [--clip <css>] [--width 1440] [--dark]
 * prints the findings and, with --out, saves a shot of the page (or of the first match of --clip) with the guides drawn on it.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Cdp } from "../skills/explainer/src/cdp.ts";
import { type Browser, openBrowser } from "../skills/explainer/src/chrome.ts";
import { SETTLE_JS } from "../skills/explainer/src/page-js.ts";

/** The rules as one script for the page: geometry.ts, then figure-geometry.ts, whose imports are geometry.ts's own functions. */
const SOURCE = ["geometry.ts", "figure-geometry.ts"]
	.map((file) =>
		new Bun.Transpiler({ loader: "ts" })
			.transformSync(readFileSync(join(import.meta.dir, "..", "stories", file), "utf8"))
			.replace(/^import [^;]*;$/gm, "")
			.replace(/^export /gm, ""),
	)
	.join("\n");

/** What a rule found: its name, where (story side, scheme, state, element) and what is off. */
export interface Finding {
	rule: string;
	where: string;
	detail: string;
}

/** The widths a story is measured at: the desktop and the phone check uses. */
export const WIDTHS = [1440, 390] as const;

export interface Measure {
	width: number;
	dark?: boolean;
	/** Draw the guides and save a shot here. */
	out?: string;
	/** Shoot only the first element this selector matches. */
	clip?: string;
}

async function shoot(cdp: Cdp, out: string, clip: string | undefined) {
	const box = await cdp.evaluate<{ x: number; y: number; width: number; height: number }>(
		clip
			? `(() => { const r = document.querySelector(${JSON.stringify(clip)}).getBoundingClientRect(); return { x: r.left + scrollX - 12, y: r.top + scrollY - 12, width: r.width + 24, height: r.height + 24 }; })()`
			: "({ x: 0, y: 0, width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })",
	);
	const { data } = await cdp.send<{ data: string }>("Page.captureScreenshot", {
		format: "png",
		captureBeyondViewport: true,
		clip: { ...box, x: Math.max(0, box.x), y: Math.max(0, box.y), scale: 1 },
	});
	writeFileSync(out, Buffer.from(data, "base64"));
}

/** Loads `file` at the given width and scheme and returns what the rules find; draws and shoots when `out` is set. */
export function measure(
	browser: Browser,
	file: string,
	{ width, dark = false, out, clip }: Measure,
): Promise<Finding[]> {
	return browser.isolatedPage(async (cdp) => {
		await Promise.all(["Page", "Runtime"].map((domain) => cdp.send(`${domain}.enable`)));
		await cdp.send("Emulation.setEmulatedMedia", {
			features: [
				{ name: "prefers-reduced-motion", value: "reduce" },
				{ name: "prefers-color-scheme", value: dark ? "dark" : "light" },
			],
		});
		await cdp.send("Emulation.setDeviceMetricsOverride", {
			width,
			height: 900,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await cdp.load(`file://${resolve(file)}`);
		await cdp.evaluate(`(${SETTLE_JS})`, true);
		const findings = await cdp.evaluate<Finding[]>(
			`(() => { ${SOURCE}; return [...storyGeometry(${out !== undefined}), ...figureGeometry(${out !== undefined})]; })()`,
		);
		if (out) {
			await shoot(cdp, out, clip);
		}
		return findings;
	});
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	const flag = (name: string) => {
		const i = args.indexOf(name);
		return i >= 0 ? args[i + 1] : undefined;
	};
	const file = args[0];
	if (!file) {
		console.error(
			"usage: bun build/story-geometry.ts <page.html> [--out shot.png] [--clip <css>] [--width 1440] [--dark]",
		);
		process.exit(2);
	}
	const browser = await openBrowser();
	try {
		const findings = await measure(browser, file, {
			width: Number(flag("--width") ?? WIDTHS[0]),
			dark: args.includes("--dark"),
			...(flag("--out") ? { out: flag("--out") as string } : {}),
			...(flag("--clip") ? { clip: flag("--clip") as string } : {}),
		});
		for (const f of findings) {
			console.log(`${f.rule}: ${f.where}: ${f.detail}`);
		}
		console.log(`${findings.length} findings`);
	} finally {
		await browser.close();
	}
}
