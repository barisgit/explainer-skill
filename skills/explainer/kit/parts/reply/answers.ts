/* reply answers: the lines of the reply's Answers section, for kit:reply.js. Not referenced from pages: pack joins it in front of
   reply.js, which calls it with the answers. One choice or text follows its question on one line; several choices are a nested
   list, so a comma in a label never reads as the end of a choice. A note stands under its answer, and the questions left without
   answer or note are named in one line at the end. */
window.ReplyAnswers = (answers) => {
	const hang = (text: string, start = "") => text.replaceAll("\n", `\n  ${start}`);

	function marks({ value, recommended, touched }: ReplyAnswer) {
		const said = [recommended && "recommended", !touched && "default"].filter(Boolean);
		return value !== null && said.length ? ` (${said.join(", ")})` : "";
	}

	function answerLine(a: ReplyAnswer) {
		// A legend that is already a question reads badly with a colon after it: "Which fix?: Second barista".
		const asked = `- ${a.label}${/[?:]$/.test(a.label) ? "" : ":"}`;
		const value = a.value ?? "no answer";
		return a.several
			? `${asked}${marks(a)}\n  - ${hang(value, "- ")}`
			: `${asked} ${hang(value)}${marks(a)}`;
	}

	/** What stands before a line under `a`: a list ends with an empty line, or rendered Markdown reads the line as its last choice. */
	const after = (a?: ReplyAnswer) => (a?.several ? "\n" : "");

	const done = answers.filter((a) => a.value !== null || a.note);
	const left = answers.filter((a) => a.value === null && !a.note).map((a) => a.label);
	return [
		...done.map((a) => answerLine(a) + (a.note && `${after(a)}\n  Note: ${hang(a.note)}`)),
		...(left.length ? [`${after(done.at(-1))}Not answered: ${left.join("; ")}`] : []),
	];
};
