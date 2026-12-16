import { afterAll, expect, test } from "bun:test";
import { packedMdx, runCli, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

test("check finds overflow in an inactive chapter and reports the route that shows it", async () => {
	const path = await packedMdx(
		dir,
		"chapters",
		`---
navigation: tabs
---
# Rainfall

## North

Monthly totals.

## South

<div style={{width: "2700px"}}>Outside the column</div>`,
	);
	const result = await runCli(["check", path, "--quick", "--json"]);
	const { views, shots } = JSON.parse(result.stdout);
	expect(views.captured).toEqual(["#south"]);
	expect(shots.filter((s: { view?: string }) => s.view === "#south")).toHaveLength(2);
	expect(
		shots
			.filter((s: { problems: string[] }) => s.problems.length)
			.map((s: { view: string }) => s.view),
	).toEqual(["#south", "#south"]);
	expect(result.code).toBe(1);
}, 30000);
