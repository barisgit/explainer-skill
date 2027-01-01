/* Verdict: an icon and a word in the result's colour, as in Question.
   <Verdict state={correct ? "right" : "wrong"} /> or <Verdict state={total >= goal ? "met" : "risk"} />
   States: right, wrong, met (Target met), risk (At risk), neither (Neither: a tie, no result), invalid (Enter a number.).
   Change the words with kit labels or supply your own: <Verdict state="met">On budget</Verdict>. For live feedback keep a role="status" around it. */
import {
	CircleCheck,
	CircleEqual,
	CircleX,
	Target,
	TriangleExclamationPoint,
} from "../../../vendor/icons/index.js";
import { leafText } from "./labels.ts";

const results = {
	right: [CircleCheck, "right"],
	wrong: [CircleX, "wrong"],
	met: [Target, "targetMet"],
	risk: [TriangleExclamationPoint, "atRisk"],
	neither: [CircleEqual, "neither"],
	invalid: [TriangleExclamationPoint, "enterNumber"],
} as const;

export interface VerdictProps {
	state: keyof typeof results;
	children?: string;
}

export function Verdict({ state, children }: VerdictProps) {
	const [Mark, word] = results[state];
	return (
		<span data-verdict={state}>
			<Mark />
			{children ?? leafText(word)}
		</span>
	);
}
