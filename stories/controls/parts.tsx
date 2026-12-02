/* The controls story's frame: a block drawn today (.current) and as proposed (.proposed), each in light and dark side by side,
   and the small parts its blocks are made of. A state a pointer or key would cause is forced with data-force (forced-states.ts
   copies each state rule onto it), so every state shows at once. */
import type { ComponentChildren } from "preact";

/** The suffix a block's ids and names take, so its copies on the page differ. */
export type Draw = (s: string) => ComponentChildren;

/** A state's name under the control drawn in it. */
export function Cell({
	name,
	full,
	children,
}: {
	name: string;
	full?: boolean;
	children: ComponentChildren;
}) {
	return (
		<div class={full ? "cx-cell cx-full" : "cx-cell"}>
			<div class="cx-show">{children}</div>
			<span class="cx-cap">{name}</span>
		</div>
	);
}

/** One control (a row) across its states (cells). */
export function Row({ name, children }: { name: string; children: ComponentChildren }) {
	return (
		<div class="cx-row">
			<p class="cx-row-name">{name}</p>
			<div class="cx-cells">{children}</div>
		</div>
	);
}

const SCHEMES = ["light", "dark"] as const;

/** Two boxes, light then dark, of one side (and its classes). */
function Pair({
	side,
	extra,
	label,
	draw,
	id,
}: {
	side: string;
	extra?: string;
	label: string;
	draw: Draw;
	id: string;
}) {
	return (
		<div class="cx-side">
			<p class="cx-side-name">{label}</p>
			<div class="story">
				{SCHEMES.map((scheme) => (
					<div class={`story-scheme story-${scheme} ${side}${extra ? ` ${extra}` : ""}`}>
						<p class="story-label">{scheme === "light" ? "Light" : "Dark"}</p>
						{draw(`${id}-${scheme}`)}
					</div>
				))}
			</div>
		</div>
	);
}

/** A block today and as proposed, in light and dark. */
export function Compare({ id, draw }: { id: string; draw: Draw }) {
	return (
		<div class="wide cx-compare">
			<Pair side="current" label="Current" draw={draw} id={`${id}-now`} />
			<Pair side="proposed" label="Proposed" draw={draw} id={`${id}-new`} />
		</div>
	);
}

/** An open choice: the pick and the other, both as proposed, in light and dark. */
export function Variants({
	id,
	draw,
	pick,
	other,
}: {
	id: string;
	draw: Draw;
	pick: [string, string];
	other: [string, string];
}) {
	return (
		<div class="wide cx-compare">
			<Pair side="proposed" extra={pick[1]} label={pick[0]} draw={draw} id={`${id}-a`} />
			<Pair side="proposed" extra={other[1]} label={other[0]} draw={draw} id={`${id}-b`} />
		</div>
	);
}

/** The proposal under each look's tokens, light and dark side by side. */
export function UnderLooks({ draw }: { draw: Draw }) {
	const looks: [string, string][] = [
		["quiet", "Quiet+"],
		["instrument", "Instrument"],
		["custom", "A page's own look"],
	];
	return (
		<div class="wide cx-compare">
			{looks.map(([look, name]) => (
				<Pair side="proposed" extra={`look-${look}`} label={name} draw={draw} id={`look-${look}`} />
			))}
		</div>
	);
}

/** A segmented switch as Choice draws it (div.seg of label > radio + span), with states forced on its cells by index. */
export function Seg({
	name,
	texts,
	chosen,
	force,
	disabled,
	label,
}: {
	name: string;
	texts: string[];
	chosen: number;
	force?: Record<number, string> | undefined;
	disabled?: boolean;
	label: string;
}) {
	return (
		<div class="seg" role="radiogroup" aria-label={label}>
			{texts.map((text, i) => (
				<label data-force={force?.[i]?.replace("focus", "").trim() || undefined}>
					<input
						type="radio"
						name={name}
						value={String(i)}
						checked={i === chosen}
						disabled={disabled}
						data-force={force?.[i]?.includes("focus") ? "focus" : undefined}
					/>
					<span>{text}</span>
				</label>
			))}
		</div>
	);
}

/** A slider field as Slider draws it, its range's state forced. */
export function Range({
	label,
	value,
	text,
	force,
	disabled,
	tint,
}: {
	label: string;
	value: number;
	text: string;
	force?: string;
	disabled?: boolean;
	tint?: boolean;
}) {
	return (
		<div class={`controls${tint ? " story-accent" : ""}`}>
			<label class="field">
				<span>{label}</span>
				<input
					type="range"
					min="0"
					max="100"
					step="1"
					value={value}
					disabled={disabled}
					data-force={force}
				/>
				<output>{text}</output>
			</label>
		</div>
	);
}
