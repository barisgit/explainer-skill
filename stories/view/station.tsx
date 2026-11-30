"use client";
/* A filled view's record: one weather station of a made-up network. */
import { stations } from "./stations.ts";

export function Station({ record }: { record: { id: string } }) {
	const s = stations.find((x) => x.id === record.id);
	if (!s) {
		return <h1>Unknown station</h1>;
	}
	return (
		<>
			<h1>{s.name}</h1>
			<p>
				{s.name} stands at {s.height} m and has logged {s.days} days of readings.
			</p>
			<section>
				<h2>Last week</h2>
				<p>
					Rain on {s.rainy} of seven days; the wind peaked at {s.gust} km/h.
				</p>
			</section>
		</>
	);
}
