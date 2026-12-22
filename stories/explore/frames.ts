/* Made-up frames for the Explore story: pack calls each for every control value and the page carries the results. */

const HOURS = Array.from({ length: 49 }, (_, i) => 6 + i / 2);
const sun = (t: number) => Math.max(0, 4.2 * Math.sin(((t - 6) / 14) * Math.PI));
const round = (v: number) => Math.round(v * 100) / 100;
const X = { min: 6, max: 30, step: 6, labels: ["06:00", "12:00", "18:00", "00:00", "06:00"] };

/** A slider: the panel's size scales the roof line; the house line stays. */
export function panels(kw: number) {
	const roof = HOURS.map((t) => [t, round((sun(t) * kw) / 6)]);
	const peak = Math.max(...roof.map(([, v]) => v ?? 0));
	return {
		plot: {
			series: [
				{ name: "Roof", type: "line", color: "var(--accent)", data: roof },
				{
					name: "House",
					type: "line",
					data: HOURS.map((t) => [t, round(0.8 + Math.exp(-(((t - 19) / 2) ** 2)))]),
				},
			],
			x: X,
			y: { min: 0, max: 7, name: "kW", format: { digits: 1 } },
		},
		readout: `Peak ${peak.toFixed(1)} kW at 13:00`,
	};
}

const PLANS = {
	basic: [40, 25, 20, 15],
	plus: [30, 30, 25, 15],
	pro: [20, 30, 30, 20],
};
/** A choice: bars that change and stats in a row. */
export function plan(name: string) {
	const data = PLANS[name as keyof typeof PLANS] ?? PLANS.basic;
	return {
		plot: {
			categories: ["Storage", "Compute", "Network", "Support"],
			series: [{ name: "Share", type: "bar", data, label: { unit: "%" } }],
			y: { min: 0, max: 50 },
		},
		stats: { Storage: `${data[0]}%`, Compute: `${data[1]}%`, Total: "100%" },
	};
}

/** A toggle: a second line switched on. */
export function forecast(on: boolean) {
	const actual = HOURS.map((t) => [t, round(sun(t))]);
	return {
		plot: {
			series: on
				? [
						{ name: "Measured", type: "line", color: "var(--accent)", data: actual },
						{
							name: "Forecast",
							type: "line",
							data: HOURS.map((t) => [t, round(sun(t - 0.8) * 1.1)]),
						},
					]
				: [{ name: "Measured", type: "line", color: "var(--accent)", data: actual }],
			x: X,
			y: { min: 0, max: 5, name: "kW" },
		},
	};
}

/** Twelve, so a phone's columns are narrower than the names under them. */
export const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const MADE = [2, 4, 7, 10, 12, 13, 13, 11, 8, 5, 2, 1];
const USED = [11, 9, 8, 6, 5, 5, 6, 5, 6, 8, 10, 12];
/** An axis choice: the picked column framed, the legend its key. */
export function month(m: string) {
	return {
		plot: {
			categories: MONTHS,
			pick: MONTHS.indexOf(m),
			series: [
				{ name: "Made", type: "bar", color: "var(--accent)", data: MADE },
				{ name: "Used", type: "bar", data: USED },
			],
			y: { min: 0, name: "MWh" },
		},
	};
}

/** Two controls that apply to one kind of carrier: disabled for the other, whose power they do not change. */
export const carrier = (scheme: string) => (kind: string, envelope: boolean, index: number) => {
	const sidebands = kind === "sent" ? round(50 * index ** 2) : 50;
	return {
		plot: {
			categories: ["Carrier", "Sidebands"],
			series: [{ name: "Power", type: "bar", data: [kind === "sent" ? 100 : 0, sidebands] }],
			y: { min: 0, max: 120, name: "W" },
		},
		readout:
			kind === "sent" && envelope
				? `Envelope from ${round(1 - index)} to ${round(1 + index)}`
				: "No envelope to follow",
		disabled: kind === "sent" ? [] : [`index-${scheme}`, `env-${scheme}`],
	};
};

/** The month picks a column only while one month is looked at. */
export const year = (scheme: string) => (look: string, name: string) => {
	const at = MONTHS.indexOf(name);
	const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
	return look === "One month"
		? { ...month(name), readout: `${MADE[at]} MWh made, ${USED[at]} MWh used` }
		: {
				...month(name),
				readout: `${sum(MADE)} MWh made, ${sum(USED)} MWh used in the year`,
				disabled: [`mon-${scheme}`],
			};
};
