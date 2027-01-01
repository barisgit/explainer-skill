/** Only on the private window object passed to classic scripts by inline.ts. */
interface Window {
	__figInline?: { root: HTMLElement; signal: AbortSignal };
}
