/*
 * Question as a live page renders it: the kit's own, keeping the reader's choice when the host renders again. Preact writes a
 * checkbox's or radio's `checked` prop to the DOM at every render, and the kit's Question passes the opening one, so a host that
 * keeps the answer in its state would clear the very choice it heard. A verdict goes when what it was measured by changes.
 */
import { Component } from "preact";
import { Question as KitQuestion, type QuestionProps } from "../components/question.tsx";
import { clearVerdict } from "./questions.ts";

/** Each option's value, and whether it is chosen: a render may give an option another input. */
type Chosen = Map<string, boolean>;

export class Question<Row> extends Component<QuestionProps<Row>> {
	inputs(): HTMLInputElement[] {
		return this.base instanceof Element
			? [
					...this.base.querySelectorAll<HTMLInputElement>(
						`input[name="${CSS.escape(this.props.name)}"]`,
					),
				]
			: [];
	}

	override getSnapshotBeforeUpdate(): Chosen {
		return new Map(this.inputs().map((input) => [input.value, input.checked]));
	}

	override componentDidUpdate(before: QuestionProps<Row>, _: unknown, chosen: Chosen) {
		const now = this.props;
		// A host that changes `checked` or the question itself sets the choice.
		if (
			before.name === now.name &&
			JSON.stringify(before.checked) === JSON.stringify(now.checked)
		) {
			for (const input of this.inputs()) {
				input.checked = chosen.get(input.value) ?? input.checked;
			}
		}
		const same =
			before.name === now.name &&
			before.answer === now.answer &&
			(before.tolerance ?? 0) === (now.tolerance ?? 0);
		if (!same && this.base instanceof HTMLElement) {
			clearVerdict(this.base);
		}
	}

	override render() {
		return <KitQuestion {...(this.props as QuestionProps<Row>)} />;
	}
}
