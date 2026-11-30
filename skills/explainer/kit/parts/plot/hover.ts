/* plot hover: what a line or stem plot shows under a mouse or pen, not referenced from pages: pack joins it in front of plot.js,
   which draws it over the plot. PlotHover({ lang }) gives markup(option, frame, shown, px, textWidth, size): at the data x nearest
   the pointer's px, a hairline down the plot, a dot on each line or stem shown there and its value beside it, and the x itself
   on the axis, unless the axis writes texts of its own (labels: [...]) or none (labels: false); "" off the plot. Only plot.js
   decides who sees it: a mouse or pen, never a touch, and nothing in print. Values are written by the axis's format, else to a
   digit past the axis's step. */
// biome-ignore lint/complexity/noExcessiveLinesPerFunction: the function only scopes the part's names away from the page; the code in it is split into small functions
window.PlotHover = ({ lang }) => {
	const { formatter } = window.PlotFormat({ lang });
	const px = (v: number) => +v.toFixed(1);
	const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
	type Point = [number, number];
	const finite = (p: number | PlotPoint): p is Point =>
		typeof p !== "number" && Number.isFinite(p[0]) && Number.isFinite(p[1]);

	/** How an axis writes a value under the pointer: its format, else a digit finer than its step. */
	function writer(spec: AxisSpec | undefined, axis: PlotScale) {
		if (spec?.format) {
			return formatter(spec.format);
		}
		const step = Math.abs((axis.ticks[1] ?? axis.hi) - (axis.ticks[0] ?? axis.lo)) || 1;
		const digits = Math.min(6, Math.max(0, 1 - Math.floor(Math.log10(step))));
		const intl = new Intl.NumberFormat(lang(), {
			maximumFractionDigits: digits,
			useGrouping: "min2",
		});
		return (v: number) => intl.format(v);
	}

	/** A series' y at x: its point there, or on a line, the straight piece through x; undefined where it has none. */
	function valueAt(s: PlotSeries, x: number) {
		const points = s.data.filter(finite);
		const exact = points.find((p) => p[0] === x);
		if (exact || s.type === "stem") {
			return exact?.[1];
		}
		for (let k = 1; k < points.length; k++) {
			const [a, b] = [points[k - 1] as Point, points[k] as Point];
			if ((a[0] - x) * (b[0] - x) < 0) {
				return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
			}
		}
		return undefined;
	}

	/** The ys of labels `gap` apart at least, each as near its wanted y as that allows, inside [top, bottom]. */
	function spread(ys: number[], gap: number, top: number, bottom: number) {
		const out = [...ys];
		for (let k = 1; k < out.length; k++) {
			out[k] = Math.max(out[k] as number, (out[k - 1] as number) + gap);
		}
		const over = (out.at(-1) ?? 0) - bottom;
		for (let k = out.length - 1; over > 0 && k >= 0; k--) {
			out[k] = Math.min(
				(out[k] as number) - over,
				k < out.length - 1 ? (out[k + 1] as number) - gap : bottom,
			);
		}
		return out.map((y) => Math.max(top, y));
	}

	function markup(
		option: PlotOption,
		frame: NonNullable<ReturnType<ReturnType<typeof PlotDraw>["points"]>>,
		shown: boolean[],
		at: number,
		textWidth: (s: unknown) => number,
		size: number,
	) {
		const { L, R, T, B, xa, ya } = frame;
		const series = (option.series ?? []).filter((s, i) => shown[i] && s.type !== "bar");
		const xs = series.flatMap((s) => s.data.filter(finite).map((p) => p[0]));
		if (at < L - 8 || at > R + 8 || !xs.length) {
			return "";
		}
		const x = xs.reduce((a, b) => (Math.abs(xa.at(b) - at) < Math.abs(xa.at(a) - at) ? b : a));
		const X = px(xa.at(x));
		const writeY = writer(option.y, ya);
		// A value is written by the series' label format, else the axis's; a stem that prints its values shows none again.
		const hits = (option.series ?? []).flatMap((s, i) => {
			const y = shown[i] && s.type !== "bar" ? valueAt(s, x) : undefined;
			const own =
				typeof s.label === "object" &&
				!Array.isArray(s.label) &&
				formatter(s.label as NumberFormat);
			const text = s.type === "stem" && s.label ? "" : (own || writeY)(y ?? 0);
			return y === undefined
				? []
				: [{ y: ya.at(y), text, colour: s.color ?? `var(--c${(i % 6) + 1})` }];
		});
		hits.sort((a, b) => a.y - b.y);
		const texted = hits.filter((h) => h.text);
		const widest = Math.max(0, ...texted.map((h) => textWidth(h.text)));
		const right = X + 10 + widest <= R + 12;
		const ys = spread(
			texted.map((h) => h.y),
			size + 3,
			T,
			B - size / 2,
		);
		const dots = hits.map(
			(h) => `<circle class="hover-dot" cx="${X}" cy="${px(h.y)}" r="5" style="--c:${h.colour}"/>`,
		);
		const values = texted.map(
			(h, k) =>
				`<text class="hover-value" x="${right ? X + 10 : X - 10}" y="${px(ys[k] ?? h.y)}" dy="0.35em" text-anchor="${right ? "start" : "end"}">${esc(h.text)}</text>`,
		);
		return `<line class="hover-rule" x1="${X}" x2="${X}" y1="${T}" y2="${B}"/>${dots.join("")}${values.join("")}${xTag(option, xa, x, X, B, textWidth, size)}`;
	}

	/** The x under the pointer on the axis, in ink, over the tick labels; none where the axis writes texts of its own or none. */
	function xTag(
		option: PlotOption,
		xa: PlotScale,
		x: number,
		X: number,
		B: number,
		textWidth: (s: unknown) => number,
		size: number,
	) {
		if (Array.isArray(option.x?.labels) || option.x?.labels === false) {
			return "";
		}
		const text = writer(option.x, xa)(x);
		const w = textWidth(text) + 12;
		const y = B + 8 + size / 2;
		return `<rect class="hover-tag" x="${px(X - w / 2)}" y="${px(y - size / 2 - 4)}" width="${px(w)}" height="${size + 8}" rx="3"/><text class="hover-x" x="${X}" y="${px(y)}" dy="0.35em" text-anchor="middle">${esc(text)}</text>`;
	}

	return { markup };
};
