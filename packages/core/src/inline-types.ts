import type { MountedFig, MountFigOptions } from "@fig/embed";

/** A trusted lesson uses the host's document, not a browsing context or storage of its own. */
export interface InlineOptions extends Pick<MountFigOptions, "scheme" | "tokens" | "onAnswer"> {
	/** Previously reported values keyed by Question name. Questions also restore silently when revealed later, using the latest answer. */
	answers?: Readonly<Record<string, string>>;
}

export interface MountedLesson extends Pick<MountedFig, "setScheme" | "setTokens" | "destroy"> {
	/** Query sections, terms and answers here. Removed by destroy(). */
	readonly root: HTMLElement;
}

/** The exports of the JavaScript file returned as `module`. */
export interface InlineLesson {
	readonly html: string;
	readonly css: string;
	mount(container: HTMLElement, options?: InlineOptions): MountedLesson;
}

/** Serve `module` alone as text/javascript. It already contains both pieces. */
export interface InlineResult extends Pick<InlineLesson, "html" | "css"> {
	module: string;
	warnings: string[];
}
