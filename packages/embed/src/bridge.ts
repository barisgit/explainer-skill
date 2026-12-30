/**
 * What an embedded page (packed with `embed: true`) and its host say to each other with postMessage: the types both sides use and
 * the guards that read them from untrusted message data. kit/embed.ts is the page's side and takes the types from here;
 * mount.ts is the host's.
 */
import { parseEnvelope, REPLY_VERSION, type ReplyEnvelope } from "./reply/protocol.ts";

export type FigScheme = "light" | "dark" | "auto";

/** Which of the page's own furniture shows: its title, and its contents rail with the reader bar. A part left out stays as it is. */
export interface FigChrome {
	masthead?: boolean;
	rail?: boolean;
}

/** The reader's reply as the page's "reply" event carries it: what the envelope sends, with the page's title and file name. */
export type FigReplyDetail = ReplyEnvelope["reply"] & { title: string; page: string };

/** The page has loaded and takes commands. */
export interface FigReadyEvent {
	type: "fig:ready";
	height: number;
	title: string;
}

/** The page's content has another height, in CSS px. */
export interface FigResizeEvent {
	type: "fig:resize";
	height: number;
}

/**
 * A question's answer. `name` is the Question's name, `label` its legend, `value` the chosen option's value (one a line when several
 * are, "" when none is) or the text or number written. `touched` is false when the page restored or cleared the answer rather than
 * the reader giving it. `correct` is there for a self-check with a verdict, `recommended` where the page recommends an option:
 * whether the choice is exactly that. Only questions send it: the settings of a panel (`data-reply` on another element than a
 * fieldset) are in the reply.
 */
export interface FigAnswerEvent {
	type: "fig:answer";
	name: string;
	label: string;
	value: string;
	touched: boolean;
	correct?: boolean;
	recommended?: boolean;
}

/** The reader copied the reply. */
export interface FigReplyEvent {
	type: "fig:reply";
	detail: FigReplyDetail;
}

/** The page shows another view or place; `hash` is its location.hash. */
export interface FigNavigateEvent {
	type: "fig:navigate";
	hash: string;
}

export type FigFrameEvent =
	| FigReadyEvent
	| FigResizeEvent
	| FigAnswerEvent
	| FigReplyEvent
	| FigNavigateEvent;

export type FigHostCommand =
	| { type: "fig:scheme"; scheme: FigScheme }
	/** Custom properties for the page's root; an empty value gives a token back to the page. */
	| { type: "fig:tokens"; tokens: Record<string, string> }
	| ({ type: "fig:chrome" } & FigChrome);

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
	typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown) => typeof value === "string";
const isFlag = (value: unknown) => typeof value === "boolean";
const isOptionalFlag = (value: unknown) => value === undefined || isFlag(value);
const isHeight = (value: unknown) =>
	typeof value === "number" && Number.isFinite(value) && value >= 0;

/** A reply detail holds what an envelope's reply does, so the envelope's guard reads it. */
const isReplyDetail = (value: unknown) => {
	if (!isObject(value)) {
		return false;
	}
	const { title, page } = value;
	return (
		isText(title) &&
		isText(page) &&
		parseEnvelope({ v: REPLY_VERSION, id: "embedded", reply: value }).ok
	);
};

const FRAME_EVENTS: Record<FigFrameEvent["type"], (fields: Fields) => boolean> = {
	"fig:ready": ({ height, title }) => isHeight(height) && isText(title),
	"fig:resize": ({ height }) => isHeight(height),
	"fig:answer": ({ name, label, value, touched, correct, recommended }) =>
		[name, label, value].every(isText) &&
		isFlag(touched) &&
		isOptionalFlag(correct) &&
		isOptionalFlag(recommended),
	"fig:reply": ({ detail }) => isReplyDetail(detail),
	"fig:navigate": ({ hash }) => isText(hash),
};

const HOST_COMMANDS: Record<FigHostCommand["type"], (fields: Fields) => boolean> = {
	"fig:scheme": ({ scheme }) => ["light", "dark", "auto"].some((choice) => choice === scheme),
	"fig:tokens": ({ tokens }) => isObject(tokens) && Object.values(tokens).every(isText),
	"fig:chrome": ({ masthead, rail }) => isOptionalFlag(masthead) && isOptionalFlag(rail),
};

/** Whether `value` is a message of one of `kinds` with the fields its type takes. */
const isMessage = (value: unknown, kinds: Record<string, (fields: Fields) => boolean>) => {
	if (!isObject(value)) {
		return false;
	}
	const { type } = value;
	return typeof type === "string" && Object.hasOwn(kinds, type) && kinds[type]?.(value) === true;
};

export const isFigFrameEvent = (value: unknown): value is FigFrameEvent =>
	isMessage(value, FRAME_EVENTS);

export const isFigHostCommand = (value: unknown): value is FigHostCommand =>
	isMessage(value, HOST_COMMANDS);

/** Whether `name` is a custom property a host may set. */
export const isCssTokenName = (name: string): boolean => /^--[a-zA-Z0-9_-]+$/.test(name);
