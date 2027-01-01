/**
 * The SDK: everything the CLI does to a page, as functions. It runs in Bun. `./internal/*` in package.json exists for the CLI's
 * help and listings and may change at any time.
 */
export * from "@fig/embed";
export {
	type CheckOptions,
	type CheckResult,
	check,
	kitReferences,
	type ReplyCapture,
	type Shot,
	type ViewReport,
} from "./check.ts";
export { type CheckHtmlOptions, type CheckHtmlResult, checkHtml } from "./check-html.ts";
export type { PackOptions } from "./embed-mode.ts";
export type { InlineLesson, InlineOptions, InlineResult, MountedLesson } from "./inline-types.ts";
export { authorTsconfig, kitLabels } from "./kit.ts";
export { pack, packPage } from "./pack.ts";
export { PackError } from "./pack-error.ts";
export { type PackSourceOptions, type PackSourceResult, packSource } from "./pack-source.ts";
export type { FileRead } from "./page-files.ts";
export { embedSource, type PageSource, readSource, writeSource } from "./page-source.ts";
export { CORE_ROOT, KIT_DIR, VERSION } from "./paths.ts";
export { fileStorage, replyFiles } from "./reply/file-storage.ts";
export {
	type HubOptions,
	type HubPage,
	type HubServer,
	type ServeOptions,
	serve,
	serveHub,
	startHubServer,
} from "./reply/serve.ts";
export { report } from "./report.ts";
