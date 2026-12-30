import { afterAll, setDefaultTimeout } from "bun:test";
import { closeTestBrowser } from "./browser.ts";

// A preload, so it runs once after all test files. Disposed isolated contexts can leave Chrome needing the fallback stop:
// 3 s for pipe closure, 5 s for SIGTERM, then up to two 1 s group graces. Allow those plus cleanup/scheduling, not an unbounded wait.
afterAll(closeTestBrowser, 15_000);

// Bun's own default is 5 s, and when a test passes it Bun kills the worker's child processes, the shared Chrome among them, so
// every later test of that worker fails too. A test that packs or opens a page can take longer on a busy machine.
setDefaultTimeout(60_000);
