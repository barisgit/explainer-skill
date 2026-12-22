/* reply answers: the lines of the reply's Answers section, for kit:reply.js. Not referenced from pages: pack joins it in front of
   reply.js, which calls it with the answers. One choice or text follows its question on one line; several choices are a nested
   list, so a comma in a label never reads as the end of a choice. A note stands under its answer, and the questions left without
   answer or note are named in one line at the end, after an empty line, or rendered Markdown reads it into the last answer. */
window.ReplyAnswers = (answers) => {
	const hang = (text: string) => text.replaceAll("\n", "\n  ");
	/** Starts Markdown reads as a quote, heading, list, rule, fence or task box, and as a numbered list. */
	const BLOCK = /^(?=>|#{1,6}(\s|$)|[-+*](\s|$)|([-*_])(\s*\3){2}|`{3}|~{3}|\[[ x]\]\s)/i;
	const NUMBER = /^\d{1,9}(?=[.)](\s|$))/;
	/** A label as a list item: "> 5 ms" and "1. First" get a backslash, so rendered Markdown shows them as they are written. */
	const item = (label: string) => label.replace(BLOCK, "\\").replace(NUMBER, "$&\\");

	function marks({ value, recommended, touched }: ReplyAnswer) {
		const said = [recommended && "recommended", !touched && "default"].filter(Boolean);
		return value !== null && said.length ? ` (${said.join(", ")})` : "";
	}

	function answerLine(a: ReplyAnswer) {
		// A legend that is already a question reads badly with a colon after it: "Which fix?: Second barista".
		const asked = `- ${item(a.label)}${/[?:]$/.test(a.label) ? "" : ":"}`;
		const value = a.value ?? "no answer";
		return a.several
			? [asked + marks(a), ...value.split("\n").map(item)].join("\n  - ")
			: `${asked} ${hang(value)}${marks(a)}`;
	}

	/** Under a list of choices an empty line comes first, or rendered Markdown reads the note as the last choice's. */
	const noteUnder = ({ note, several }: ReplyAnswer) =>
		note && `${several ? "\n" : ""}\n  Note: ${hang(note)}`;

	const done = answers.filter((a) => a.value !== null || a.note);
	const left = answers.filter((a) => a.value === null && !a.note).map((a) => a.label);
	return [
		...done.map((a) => answerLine(a) + noteUnder(a)),
		...(done.length && left.length ? [""] : []),
		...(left.length ? [`Not answered: ${left.join("; ")}`] : []),
	];
};
