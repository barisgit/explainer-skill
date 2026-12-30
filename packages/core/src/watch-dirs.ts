/** The directory watch `dev` and a hub follow their files with: directories, since an editor may save by replacing the file. */
import { existsSync, type FSWatcher, watch } from "node:fs";
import { dirname, join } from "node:path";

const DEBOUNCE_MS = 150;

/** `dir`, or while it is not there its nearest parent that is, where it will appear. */
function existing(dir: string): string {
	let found = dir;
	while (!existsSync(found) && dirname(found) !== found) {
		found = dirname(found);
	}
	return found;
}

/**
 * Calls `onChange` shortly after the last of a burst of changes in the watched directories; `matters` says whether a changed
 * path counts (a change the platform gives no name for always does).
 */
export function watchDirs(onChange: () => void, matters: (path: string) => boolean = () => true) {
	const watchers = new Map<string, FSWatcher>();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const drop = (dir: string) => {
		watchers.get(dir)?.close();
		watchers.delete(dir);
	};
	const add = (dirs: string[]) => {
		for (const dir of new Set(dirs.map(existing))) {
			if (watchers.has(dir)) {
				continue;
			}
			try {
				const watcher = watch(dir, (_event, name) => {
					if (name === null || matters(join(dir, name))) {
						clearTimeout(timer);
						timer = setTimeout(onChange, DEBOUNCE_MS);
					}
				});
				watcher.on("error", () => drop(dir));
				watchers.set(dir, watcher);
			} catch (e) {
				console.error(
					`warning: not watching ${dir} (${e instanceof Error ? e.message : String(e)})`,
				);
			}
		}
	};
	const clear = () => {
		for (const dir of [...watchers.keys()]) {
			drop(dir);
		}
	};
	return {
		add,
		/**
		 * Watches `dirs` and no other, every one anew: the watch on a directory that was deleted and made again is dead without a
		 * sign. Call it right before reading the files, which then covers any change the closed watches had not reported.
		 */
		restart(dirs: string[]) {
			clear();
			add(dirs);
		},
		close() {
			clearTimeout(timer);
			clear();
		},
	};
}
