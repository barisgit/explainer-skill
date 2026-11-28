/**
 * bun run stories [name ...]: packs each stories/<name>/page.mdx (every one by default) to index.html beside it, then runs
 * check on it, one at a time since check drives Chrome; exits 1 when a pack fails or a check finds problems.
 */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const STORIES = join(ROOT, "stories");
const CLI = join(ROOT, "skills", "explainer", "cli.ts");

/** Runs the CLI in `cwd`; returns its exit code and output. */
async function cli(cwd: string, args: string[]): Promise<{ code: number; out: string }> {
	const run = Bun.spawn(["bun", CLI, ...args], { cwd, stdout: "pipe", stderr: "pipe" });
	const [out, err, code] = await Promise.all([
		new Response(run.stdout).text(),
		new Response(run.stderr).text(),
		run.exited,
	]);
	return { code, out: out + err };
}

const asked = process.argv.slice(2);
const names = readdirSync(STORIES, { withFileTypes: true })
	.filter((entry) => entry.isDirectory() && existsSync(join(STORIES, entry.name, "page.mdx")))
	.map((entry) => entry.name)
	.filter((name) => asked.length === 0 || asked.includes(name))
	.sort();
const unknown = asked.filter((name) => !names.includes(name));
if (unknown.length) {
	console.error(`no stories/${unknown[0]}/page.mdx; stories: ${names.join(", ")}`);
	process.exit(2);
}

let failed = 0;
for (const name of names) {
	const dir = join(STORIES, name);
	const packed = await cli(dir, ["pack", "page.mdx", "-o", "index.html"]);
	const checked = packed.code === 0 ? await cli(dir, ["check", "index.html"]) : packed;
	const verdict = checked.out.match(/^Verdict: .*$/m)?.[0] ?? "";
	if (checked.code !== 0) {
		failed++;
		console.log(`stories/${name}: failed\n${checked.out.trim()}`);
	} else {
		console.log(`stories/${name}: ${verdict}`);
	}
}
process.exit(failed ? 1 : 0);
