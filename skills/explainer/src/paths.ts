import { join, relative } from "node:path";

/** The kit's version: CHANGELOG.md's newest release, with `-dev` while it lists changes since (`test/kit.test.ts` ties the two). */
export const VERSION = "0.25.0-dev";

/** The installed skill directory (the parent of `src/`); everything the CLI reads at run time lives below it. */
export const SKILL_ROOT = join(import.meta.dir, "..");
/** What pages reference as `kit:<file>`. */
export const KIT_DIR = join(SKILL_ROOT, "kit");

/** A file as messages name it for the author: relative to the working directory, where the command was run. */
export const shownPath = (path: string): string => relative(process.cwd(), path) || path;
