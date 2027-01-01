#!/usr/bin/env bun
/**
 * Prepares a release commit: renames `## Unreleased` in CHANGELOG.md to `## vX.Y.Z` and sets
 * VERSION in packages/core/src/paths.ts to `X.Y.Z`. Does not commit or tag automatically.
 *
 * Usage: bun run release <vX.Y.Z | X.Y.Z>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseTag } from "./release-notes.ts";

const ROOT = resolve(import.meta.dir, "..");
const UNRELEASED = /^## Unreleased[ \t]*\r?\n/;
const VERSION_LINE = /^(export const VERSION = )"[^"]+";/m;

/** Renames `## Unreleased` to `## <tag>` once it has entries, refusing duplicates or an empty section. */
export function prepareChangelog(changelog: string, rawTag: string): string {
	const { tag } = parseTag(rawTag);
	const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	if (new RegExp(`^## ${escaped}[ \\t]*$`, "m").test(changelog)) {
		throw new Error(`CHANGELOG.md already has a "## ${tag}" section`);
	}
	const heading = new RegExp(UNRELEASED.source, "m").exec(changelog);
	if (!heading) {
		throw new Error('CHANGELOG.md has no "## Unreleased" section to release');
	}
	const after = changelog.slice(heading.index + heading[0].length);
	const next = /^## /m.exec(after);
	const body = (next ? after.slice(0, next.index) : after).trim();
	if (!/^- /m.test(body)) {
		throw new Error('CHANGELOG.md "## Unreleased" has no "- " entries to release');
	}
	return `${changelog.slice(0, heading.index)}## ${tag}\n${after}`;
}

/** Sets `export const VERSION = "<version>";` in `packages/core/src/paths.ts`. */
export function prepareVersionSource(source: string, rawTag: string): string {
	const { version } = parseTag(rawTag);
	if (!VERSION_LINE.test(source)) {
		throw new Error("packages/core/src/paths.ts has no VERSION constant to update");
	}
	return source.replace(VERSION_LINE, `$1"${version}";`);
}

function main(argv: string[]): number {
	const raw = argv[0];
	if (!raw || raw === "--help" || raw === "-h") {
		console.error("Usage: bun run release <vX.Y.Z | X.Y.Z>");
		return raw ? 0 : 2;
	}
	try {
		const { tag, version } = parseTag(raw);
		const changelogPath = join(ROOT, "CHANGELOG.md");
		const pathsFile = join(ROOT, "packages/core/src/paths.ts");
		const nextChangelog = prepareChangelog(readFileSync(changelogPath, "utf8"), tag);
		const nextPaths = prepareVersionSource(readFileSync(pathsFile, "utf8"), tag);
		writeFileSync(changelogPath, nextChangelog);
		writeFileSync(pathsFile, nextPaths);
		console.log(
			[
				`Prepared ${tag}:`,
				`  - CHANGELOG.md: renamed "## Unreleased" -> "## ${tag}"`,
				`  - packages/core/src/paths.ts: VERSION = "${version}"`,
				"",
				"Next steps:",
				"  1. Review CHANGELOG.md and repack examples if the kit changed.",
				"  2. Verify: bun run typecheck && bun run lint && bun test test/kit.test.ts test/release-notes.test.ts",
				`  3. Commit and merge to main (e.g. "chore(release): prepare ${tag}").`,
				`  4. Tag main and push: git tag -a ${tag} -m ${tag} && git push origin ${tag}`,
				"     GitHub Actions (.github/workflows/release.yml) will publish the release notes automatically.",
			].join("\n"),
		);
		return 0;
	} catch (e) {
		console.error(`error: ${e instanceof Error ? e.message : String(e)}`);
		return 1;
	}
}

if (import.meta.main) {
	process.exit(main(process.argv.slice(2)));
}
