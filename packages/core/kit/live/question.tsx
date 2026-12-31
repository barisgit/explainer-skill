/*
 * Question as a live page renders it: the kit's own, keeping the reader's choice when the host renders again. Preact writes a
 * checkbox's or radio's `checked` prop to the DOM at every render, and the kit's Question passes the opening one, so a host that
 * keeps the answer in its state would clear the very choice it heard.
 */
import { Component } from "preact";
import { Question as KitQuestion, type QuestionProps } from "../components/question.tsx";

type Chosen = [HTMLInputElement, boolean][];

export class Question<Row> extends Component<QuestionProps<Row>> {
	override getSnapshotBeforeUpdate(): Chosen {
		const field = this.base;
		return field instanceof Element
			? [
					...field.querySelectorAll<HTMLInputElement>(
						`input[name="${CSS.escape(this.props.name)}"]`,
					),
				].map((input) => [input, input.checked])
			: [];
	}

	override componentDidUpdate(before: QuestionProps<Row>, _: unknown, chosen: Chosen) {
		// A host that changes `checked` or the question itself sets the choice.
		if (
			before.name === this.props.name &&
			JSON.stringify(before.checked) === JSON.stringify(this.props.checked)
		) {
			for (const [input, checked] of chosen) {
				input.checked = checked;
			}
		}
	}

	override render() {
		return <KitQuestion {...(this.props as QuestionProps<Row>)} />;
	}
}
