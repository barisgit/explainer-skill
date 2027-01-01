import { join, relative } from "node:path";

/** The kit's version: CHANGELOG.md's newest release, with `-dev` while it lists changes since (`test/kit.test.ts` ties the two). */
export const VERSION = "0.28.0-dev";

/** This package's directory (the parent of `src/`); everything it reads at run time but the author's page lives below it. */
export const CORE_ROOT = join(import.meta.dir, "..");
/** What pages reference as `kit:<file>`. */
export const KIT_DIR = join(CORE_ROOT, "kit");

/** A file as messages name it for the author: relative to the working directory, where the command was run. */
export const shownPath = (path: string): string => relative(process.cwd(), path) || path;
