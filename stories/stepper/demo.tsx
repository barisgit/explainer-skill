/* A stand-in for a Stepper's parts: a request crossing four boxes, one part per step, drawn in currentColor like a diagram. */

const BOXES = ["Browser", "CDN", "Server", "Database"];

/** The four boxes and the arrows between them; box n and the arrow into it are step n's part. */
export function Path() {
	return (
		<svg viewBox="0 0 344 64" role="img" aria-label="A request from the browser to the database">
			{BOXES.map((name, i) => (
				<g data-step={String(i + 1)} fill="none" stroke="currentColor">
					{i > 0 && <path d={`M${i * 90 - 18} 32h14m-5-4 5 4-5 4`} />}
					<rect x={i * 90 + 1} y="12" width="72" height="40" rx="3" />
					<text
						x={i * 90 + 37}
						y="36.5"
						fill="currentColor"
						stroke="none"
						font-size="12"
						text-anchor="middle"
					>
						{name}
					</text>
				</g>
			))}
		</svg>
	);
}

/** The same request told in a sentence, one phrase per step. */
export function Sentence() {
	return (
		<p>
			The <span data-step="1">browser</span> asks the <span data-step="2">CDN</span>, which forwards
			a miss to the <span data-step="3">server</span>, which reads the{" "}
			<span data-step="4">database</span>.
		</p>
	);
}

export const CAPTIONS = [
	"The browser sends the request.",
	"The CDN has no copy, so it passes the request on.",
	"The server builds the page.",
	"The server reads the rows it needs from the database.",
];
