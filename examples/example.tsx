import type { ComponentChildren } from "preact";
import { prompts } from "./prompts.ts";

interface ExampleProps {
	page: keyof typeof prompts;
	/** Preserve the links the original gallery's Contents generated from its old labels. */
	id: string;
	title: string;
	description: string;
	children: ComponentChildren;
}

/** Only the heading opens the full page. Its opening figure keeps its own controls. */
export function Example({ page, id, title, description, children }: ExampleProps) {
	const parts = prompts[page].trim().split("`");
	return (
		<section class={`entry ${page}`} id={id} data-nav={title}>
			<h2>
				<a href={`${page}/index.html`}>
					<span>{title}</span>
					<span class="open-example">
						Open example
						<svg
							aria-hidden="true"
							viewBox="0 0 16 16"
							width="16"
							height="16"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<path d="M3 8h10m-5-5 5 5-5 5" />
						</svg>
					</span>
				</a>
			</h2>
			<p class="description">{description}</p>
			<div class="demo">{children}</div>
			<details class="prompt">
				<summary>Original prompt</summary>
				<p>“{parts.map((part, i) => (i % 2 ? <code>{part}</code> : part))}”</p>
			</details>
		</section>
	);
}
