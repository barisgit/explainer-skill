/** subset-font ships no types: the one call build/vendor.ts makes. */
declare module "subset-font" {
	/** A font cut to the glyphs `text` needs; a number pins a variation axis, which leaves the font without it. */
	export default function subsetFont(
		font: Buffer,
		text: string,
		options?: {
			targetFormat?: "sfnt" | "woff" | "woff2";
			variationAxes?: Record<string, number | { min?: number; max?: number; default?: number }>;
		},
	): Promise<Buffer>;
}
