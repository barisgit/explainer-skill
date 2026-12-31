import { expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { inPage } from "./support.ts";

// GitHub Pages serves the committed HTML without rebuilding it.
test("the gallery names each example in Contents, links to its full page and keeps the preview live", async () => {
	const gallery = join(import.meta.dir, "../examples");
	const pages = readdirSync(gallery).filter(
		(name) => name !== "docs" && existsSync(join(gallery, name, "page.mdx")),
	);
	const destinations = pages.map((name) => `${name}/index.html`).sort();
	for (const path of [...destinations, "docs/index.html"]) {
		expect(existsSync(join(gallery, path))).toBe(true);
	}
	await inPage(join(gallery, "index.html"), async (c) => {
		expect(
			await c.evaluate(
				`Boolean(document.querySelector('.introduction a[href="docs/index.html"]'))`,
			),
		).toBe(true);
		const links = await c.evaluate<string[]>(`
			Array.from(document.querySelectorAll('#toc-list > li > a')).slice(1).map(item => {
				const section = document.getElementById(item.hash.slice(1));
				const link = section?.querySelector('h2 a');
				if (!link?.innerText.includes('Open example') || !link.innerText.includes(item.innerText)) return item.innerText;
				return link.getAttribute('href');
			})`);
		expect(links.sort()).toEqual(destinations);
		expect(
			await c.evaluate(`(() => {
				const section = document.querySelector('#how-it-works');
				section.querySelector('[data-go="1"]').click();
				section.querySelector('summary').click();
				return [section.querySelector('.player output').textContent, section.querySelector('details').open];
			})()`),
		).toEqual(["2 / 4", true]);
	});
}, 30000);
