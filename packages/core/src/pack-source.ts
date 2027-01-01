import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import type { PackOptions } from "./embed-mode.ts";
import type { InlineResult } from "./inline-types.ts";
import { pack } from "./pack.ts";
import { PackError } from "./pack-error.ts";
import { embedSource, pathsProblem } from "./page-source.ts";
import { shownPath } from "./paths.ts";
import { inScratchDir } from "./scratch-dir.ts";

export interface PackSourceOptions extends PackOptions {
	/**
	 * The files the page imports or references, by path from the folder that also holds `entry`, with `/` between names (`./model.ts`, `img/logo.svg`).
	 * A PackError for a path that is absolute, leaves the folder, or names a hidden file or one that some system does not take.
	 */
	files?: Record<string, string | Uint8Array>;
	/**
	 * Whether the page carries its source, for `readSource` and `unpack`; its readers then receive every imported file whole.
	 * Default false, unlike the CLI's `pack`: the caller already holds the source.
	 */
	source?: boolean;
	/** The page's own path in the same folder (must end in lowercase `.mdx`), which error messages and a page without a title name; `source: true` normalizes the embedded layout to the page's folder. Default `page.mdx`. */
	entry?: string;
}

export interface PackSourceResult {
	html: string;
	/** What `pack` warns about, and with `source: true` why the source could not be embedded whole. */
	warnings: string[];
}

/** The page and its files by path, `./` left out; a PackError for a path that no folder could hold. */
function sourceFiles(mdx: string, { files = {}, entry = "page.mdx" }: PackSourceOptions) {
	const page = entry.replace(/^\.\//, "");
	if (!/\.mdx$/.test(page)) {
		throw new PackError(`the entry is a lowercase .mdx page, not ${JSON.stringify(entry)}`);
	}
	const all = new Map<string, string | Uint8Array>([[page, mdx]]);
	for (const [name, content] of Object.entries(files)) {
		const path = name.replace(/^\.\//, "");
		if (all.has(path)) {
			throw new PackError(
				path === page
					? `files names ${JSON.stringify(name)}, which is the page itself: give the page another entry`
					: `files names ${JSON.stringify(path)} twice`,
			);
		}
		all.set(path, content);
	}
	const problem = pathsProblem(all.keys());
	if (problem) {
		throw new PackError(problem);
	}
	return { page, all };
}

/** Takes the scratch directory out of a message, so it names the caller's files as the caller does. */
function withoutDir(dir: string): (message: string) => string {
	// Messages name files from the working directory or in full; the longer form is taken out first, as it may hold the other.
	const forms = [dir + sep, shownPath(dir) + sep].sort((a, b) => b.length - a.length);
	return (message) => forms.reduce((text, form) => text.replaceAll(form, ""), message);
}

/** The lines of embedSource's note that are warnings, as pack returns them. */
const noteWarnings = (note: string) =>
	note.split("\n").flatMap((line) => /^warning: (.*)/.exec(line)?.[1] ?? []);

/**
 * `pack` for a page held in memory: `mdx` and the `files` it imports become one HTML file's text. The bundler reads the files
 * from a temporary directory, which is gone when this returns, throws or a signal ends the process. Like `pack`, it runs the page's code in this
 * process, so take source only from someone you trust with it. Throws PackError listing what the author must fix.
 * With `inline: true` returns the same standalone browser module and fragments as pack; no source archive.
 */
export function packSource(
	mdx: string,
	options: PackSourceOptions & { inline: true },
): Promise<InlineResult>;
export function packSource(mdx: string, options?: PackSourceOptions): Promise<PackSourceResult>;
export async function packSource(
	mdx: string,
	options: PackSourceOptions = {},
): Promise<PackSourceResult> {
	const { page, all } = sourceFiles(mdx, options);
	return await inScratchDir("explainer-source-", async (dir) => {
		const clean = withoutDir(dir);
		for (const [path, content] of all) {
			const file = join(dir, path);
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(file, content);
		}
		const path = join(dir, page);
		try {
			if (options.inline) {
				if (options.source) {
					throw new PackError("inline lessons do not embed source: omit source");
				}
				const { html, css, module, warnings } = await pack(path, { ...options, inline: true });
				return { html, css, module, warnings: warnings.map(clean) };
			}
			const { html, warnings, reads } = await pack(path, options);
			const packed = options.source ? await embedSource(html, path, reads) : { html, note: "" };
			return {
				html: packed.html,
				warnings: [...warnings, ...noteWarnings(packed.note)].map(clean),
			};
		} catch (e) {
			throw e instanceof PackError ? new PackError(clean(e.message)) : e;
		}
	});
}
