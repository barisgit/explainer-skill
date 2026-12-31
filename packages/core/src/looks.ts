/**
 * Looks: a page's tokens, faces and restyles in one stylesheet, named by frontmatter `look:`: a kit look in kit/looks/<name>.css
 * (`look: book`) or the page's own file beside it (`look: ./look.css`). pack puts the look in `@layer look`, after the kit's
 * layer, so a look's rules beat the kit's whatever their specificity while the page's own CSS still beats both, and it reads the
 * look as a restyle rather than a clash (collisions.ts). A page without a look carries none of a look's bytes.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { KIT_DIR } from "./paths.ts";

export const LOOKS_DIR = join(KIT_DIR, "looks");

/** The looks the kit has, by name, in name order. */
export const lookNames = (): string[] =>
	existsSync(LOOKS_DIR)
		? readdirSync(LOOKS_DIR)
				.filter((file) => file.endsWith(".css"))
				.map((file) => basename(file, ".css"))
				.sort()
		: [];

/** The file of kit look `name`. */
export const lookFile = (name: string): string => join(LOOKS_DIR, `${name}.css`);

/**
 * The file frontmatter `look` names for a page in `dir`: a kit look's, or a `.css` path relative to the page. A message saying
 * what to write instead when it names neither.
 */
export function lookPath(look: unknown, dir: string): { file: string } | { problem: string } {
	const names = lookNames();
	const takes = `look takes ${names.join(", ")} (kit looks) or a stylesheet beside the page (look: ./look.css); leave it out for the kit's own look`;
	if (typeof look !== "string") {
		return { problem: takes };
	}
	if (look.endsWith(".css")) {
		const file = resolve(dir, look);
		return existsSync(file) ? { file } : { problem: `look ${look}: no such file beside the page` };
	}
	return names.includes(look) ? { file: lookFile(look) } : { problem: takes };
}

/** Whether the look in `file` sets its headings in capitals, so pack keeps cased words' case in them (as for display: condensed). */
export const lookCapitals = (file: string): boolean =>
	/--display-case:\s*uppercase/.test(readFileSync(file, "utf8"));

/** A look's CSS as the page carries it: in `@layer look`, which the kit's layer precedes. */
export const lookLayer = (css: string): string =>
	`@layer kit, look;\n@layer look {\n${css.trimEnd()}\n}`;
