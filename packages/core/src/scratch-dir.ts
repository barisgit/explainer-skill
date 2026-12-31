import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanUpOnSignal, signalExit } from "./on-signal.ts";

/** Waits for the exit a signal has started, which never returns; nothing otherwise. */
async function exitStarted() {
	await signalExit();
}

/** Runs `work` with a fresh temporary directory (its real path), deleted once it ends: with a result, an error or a signal. */
export async function inScratchDir<T>(
	prefix: string,
	work: (dir: string) => Promise<T>,
): Promise<T> {
	// The cleanups a signal runs are chosen when it comes, so a directory made after it would stay.
	await exitStarted();
	const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
	const remove = async () => rmSync(dir, { recursive: true, force: true });
	const release = cleanUpOnSignal(remove);
	try {
		return await work(dir);
	} finally {
		await remove();
		// Work that lost its files to the signal's cleanup must not fail the program while another cleanup still runs.
		await exitStarted();
		release();
	}
}
