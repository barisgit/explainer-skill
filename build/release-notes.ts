#!/usr/bin/env bun
/**
 * Builds GitHub Release notes for a tag `vX.Y.Z` from CHANGELOG.md, verified against VERSION in
 * packages/core/src/paths.ts, plus pinned install commands and optional GitHub auto-generated PR notes.
 *
 * Usage: bun build/release-notes.ts <vX.Y.Z> [--check-version] [--generated <file>]
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { VERSION } from "../packages/core/src/paths.ts";

const ROOT = resolve(import.meta.dir, "..");
const SEMVER_TAG = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

/** Normalises `v0.28.0` or `0.28.0` to `{ tag: "v0.28.0", version: "0.28.0" }`, or throws on invalid input. */
export function parseTag(raw: string): { tag: string; version: string } {
	const normalised = raw.startsWith("v") ? raw : `v${raw}`;
	const match = SEMVER_TAG.exec(normalised);
	if (!match?.[1]) {
		throw new Error(`expected a semver tag like v0.28.0, not ${JSON.stringify(raw)}`);
	}
	return { tag: normalised, version: match[1] };
}

/** Extracts the trimmed Markdown body under `## <tag>` in `changelog`; throws when missing or empty. */
export function extractReleaseNotes(changelog: string, rawTag: string): string {
	const { tag } = parseTag(rawTag);
	const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const heading = new RegExp(`^## ${escaped}[ \\t]*\\r?\\n`, "m");
	const found = heading.exec(changelog);
	if (!found) {
		throw new Error(`CHANGELOG.md has no "## ${tag}" section`);
	}
	const rest = changelog.slice(found.index + found[0].length);
	const next = /^## /m.exec(rest);
	const body = (next ? rest.slice(0, next.index) : rest).trim();
	if (!body) {
		throw new Error(`CHANGELOG.md section "## ${tag}" is empty`);
	}
	return body;
}

/** Combines curated CHANGELOG notes, pinned install commands, and optional GitHub auto-generated PR notes. */
export function formatReleaseBody(tag: string, curated: string, generated?: string): string {
	const { tag: validTag } = parseTag(tag);
	const install = [
		"### Install",
		"",
		"```sh",
		`bun add -g github:barisgit/fig#${validTag}              # install the fig CLI`,
		`bunx --bun -p github:barisgit/fig#${validTag} fig kit    # or run without installing`,
		`npx skills add barisgit/fig#${validTag} --skill fig --global -y  # install the agent skill`,
		`caplet add github:barisgit/fig@fig --pin ${validTag} --scope user`,
		"```",
	].join("\n");
	const extra = generated?.trim();
	return [curated.trim(), install, ...(extra ? [extra] : [])].join("\n\n");
}

function main(argv: string[]): number {
	const rawTag = argv[0];
	if (!rawTag || rawTag === "--help" || rawTag === "-h") {
		console.error(
			"Usage: bun build/release-notes.ts <vX.Y.Z> [--check-version] [--generated <file>]",
		);
		return rawTag ? 0 : 2;
	}
	const checkVersion = argv.includes("--check-version");
	const genIdx = argv.indexOf("--generated");
	const genPath = genIdx >= 0 ? argv[genIdx + 1] : undefined;
	if (genIdx >= 0 && !genPath) {
		console.error("error: --generated needs a file path");
		return 2;
	}
	try {
		const { tag, version } = parseTag(rawTag);
		if (checkVersion && VERSION !== version) {
			throw new Error(
				`tag ${tag} does not match packages/core/src/paths.ts VERSION (${VERSION}); run "bun run release ${tag}" first`,
			);
		}
		const changelog = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8");
		const curated = extractReleaseNotes(changelog, tag);
		const generated = genPath ? readFileSync(genPath, "utf8") : undefined;
		console.log(formatReleaseBody(tag, curated, generated));
		return 0;
	} catch (e) {
		console.error(`error: ${e instanceof Error ? e.message : String(e)}`);
		return 1;
	}
}

if (import.meta.main) {
	process.exit(main(process.argv.slice(2)));
}
