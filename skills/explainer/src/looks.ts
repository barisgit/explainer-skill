/**
 * Looks: the optional token skins in kit/looks/<name>.css that a page asks for with frontmatter `look: <name>`. A look file sets
 * only :root custom properties and @font-face rules (test/looks.test.ts holds it to that), so the kit's rules stay the same and
 * a page without a look carries none of its bytes.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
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

/** The file of look `name`. */
export const lookFile = (name: string): string => join(LOOKS_DIR, `${name}.css`);

/** Whether look `name` sets its headings in capitals, so pack keeps cased words' case in them (as for display: condensed). */
export const lookCapitals = (name: string): boolean =>
	/--display-case:\s*uppercase/.test(readFileSync(lookFile(name), "utf8"));
