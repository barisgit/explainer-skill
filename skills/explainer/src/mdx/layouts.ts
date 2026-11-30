/**
 * Whether a page uses one of kit:layouts.css's layouts, so it gets that file: as kit scripts are chosen (kit-scripts.ts), in its
 * prerendered `html` (a class attribute naming one) or in its client code (`scan`, a string holding the class name).
 */
const LAYOUT = /\b(?:scrolly|fig-side|fig-over)\b/;

export const holdsLayout = (html: string, scan: string): boolean =>
	new RegExp(`class="[^"]*${LAYOUT.source}`).test(html) ||
	new RegExp(`["'\`][^"'\`]*${LAYOUT.source}`).test(scan);
