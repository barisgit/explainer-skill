/* A leaf's story: every state at once, in light and in dark side by side, for a person to look over without clicking. */
import type { ComponentChildren } from "preact";

/** The scheme one copy of the states is drawn in; ids in a state take it as a suffix, so the two copies differ. */
export type Scheme = "light" | "dark";

/** One state: its name, and the leaf drawn in it. */
export interface StoryState {
	name: string;
	show: (scheme: Scheme) => ComponentChildren;
}

/** The states in a grid, once per scheme. */
export function Story({ states }: { states: StoryState[] }) {
	return (
		<div class="wide story">
			{(["light", "dark"] as const).map((scheme) => (
				<div class={`story-scheme story-${scheme}`}>
					<p class="story-label">{scheme === "light" ? "Light" : "Dark"}</p>
					{states.map(({ name, show }) => (
						<div class="story-state">
							<p class="story-label">{name}</p>
							{show(scheme)}
						</div>
					))}
				</div>
			))}
		</div>
	);
}
