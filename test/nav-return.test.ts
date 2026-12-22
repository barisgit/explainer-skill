import { afterAll, expect, test } from "bun:test";
import { act, inPage, packedMdx, packHtml, scratch, until } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

/** Shared navigation with a reused view whose handler can author its own Back destination. */
async function page() {
	const output = dir.path("nav-return.html");
	const input = dir.write(
		"nav-source.html",
		`<!doctype html><html><head><link rel="stylesheet" href="kit:theme.css"></head><body><main class="page" data-contents><div data-overview><h1>Plan</h1><section id="cost"><h2>Cost</h2><a href="#item/a">A</a><a href="#item/b">B</a></section></div><section class="view" data-view="item"><a class="back" href="#">Plan</a><h1>Item</h1></section></main><script src="kit:views.js"></script><script>Views.on("item", (el, param) => { if (param === "b") el.querySelector(".back").setAttribute("href", "#authored-section"); });</script></body></html>`,
	);
	expect((await packHtml(input, output)).error).toBe("");
	return output;
}

test("a handler's new explicit Back destination wins over the kit's previous return URL", async () => {
	await inPage(`${await page()}#cost`, async (cdp) => {
		await act(cdp, `location.hash = "item/a"`, "location.hash");
		expect(
			await cdp.evaluate(`document.querySelector(".view.active .back").getAttribute("href")`),
		).toBe("#cost");
		await act(cdp, `location.hash = "item/b"`, "location.hash");
		expect(
			await cdp.evaluate(`document.querySelector(".view.active .back").getAttribute("href")`),
		).toBe("#authored-section");
	});
});

test("the contents Overview link still leads to the top after following a section", async () => {
	await inPage(await page(), async (cdp) => {
		await act(cdp, `location.hash = "cost"`, "location.hash");
		expect(
			await cdp.evaluate(
				`document.querySelector(".toc > ol > li:first-child a").getAttribute("href")`,
			),
		).toBe("#");
	});
});

test("Back returns to each entry's own place, though the reader left the same page elsewhere later", async () => {
	const words = "Words in the reading column. ".repeat(200);
	const output = await packedMdx(
		dir,
		"entries",
		`import { View } from "kit";\n\n# Plan\n\n${words}\n\n[Item](#item)\n\n## Cost\n\n${words}\n\n${words}\n\n<View name="item">\n\n# Item\n\n[The cost](#cost)\n\n</View>\n`,
	);
	await inPage(output, async (cdp) => {
		const click = (href: string) => `document.querySelector('a[href="${href}"]').click()`;
		await act(cdp, "scrollTo(0, 700)", "0");
		await act(cdp, click("#item"), "0");
		await act(cdp, click("#cost"), "0");
		expect(await until(cdp, "scrollY > 900")).toBe(true);
		for (const hash of ["#item", ""]) {
			await act(cdp, "history.back()", "0");
			expect(await until(cdp, `location.hash === "${hash}"`)).toBe(true);
		}
		expect(await until(cdp, "scrollY === 700")).toBe(true);
	});
}, 30_000);

test("at the top of the page the rail marks the overview, not a first section already in sight (#300)", async () => {
	const words = "Words in the reading column. ".repeat(200);
	const output = await packedMdx(
		dir,
		"rail-top",
		`---\nnavigation: sidebar\n---\n\n# Plan\n\nThe lede.\n\n## Cause\n\n${words}\n\n## Cost\n\n${words}\n\n## Risks\n\n${words}\n`,
	);
	await inPage(output, async (cdp) => {
		const current = `[...document.querySelectorAll('.toc [aria-current="location"]')].map((a) => a.textContent).join()`;
		const first = `document.querySelector("#cause").getBoundingClientRect().top`;
		expect(await cdp.evaluate<number>(first)).toBeLessThan(900 / 3);
		expect(await cdp.evaluate(current)).toBe("Overview");
		// A nudge does not reach the section; its heading near the top of the window does.
		await cdp.evaluate("scrollTo(0, 20)");
		await act(cdp, "", "0");
		expect(await cdp.evaluate(current)).toBe("Overview");
		await cdp.evaluate(`scrollBy(0, ${first} - 60)`);
		expect(await until(cdp, `${current} === "Cause"`)).toBe(true);
		// A link to it marks it, and the top is the overview again although the address still names the section.
		await cdp.evaluate(`document.querySelector('.toc a[href="#cost"]').click()`);
		expect(await until(cdp, `${current} === "Cost"`)).toBe(true);
		await cdp.evaluate(`document.querySelector('.toc a[href="#cause"]').click()`);
		expect(await until(cdp, `${current} === "Cause"`)).toBe(true);
		await cdp.evaluate("scrollTo(0, 0)");
		expect(await until(cdp, `${current} === "Overview"`)).toBe(true);
	});
}, 30_000);
