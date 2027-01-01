import { expect, test } from "bun:test";
import { join } from "node:path";
import { inlineCss } from "../packages/core/src/inline-css.ts";
import { readKitText } from "../packages/core/src/kit.ts";
import { KIT_DIR } from "../packages/core/src/paths.ts";
import { withTestPage } from "./browser.ts";

const theme = readKitText(join(KIT_DIR, "theme.css")).replaceAll(
	/url\("fonts\/.*?"\)/g,
	'local("Arial")',
);

test("document-wide names are private, but sources, literal text and viewport units survive", () => {
	const css = inlineCss(`${theme}
 @font-face { font-family: 'Proof'; src: local('Proof'), url("data:font/woff2;base64,ABCD") }
 @keyframes move { to { opacity: 1 } }
 .move { font-family: Proof; animation: move 1s; height: 20vh; content: 'move :root' }
 `);
	expect(css).toContain('font-family: "FigInline Geist"');
	expect(css).toContain('--font: "FigInline Geist"');
	expect(css).toContain('font-family: "FigInline Proof"; animation: fig-inline-move 1s');
	expect(css).toContain(`local('Proof'), url("data:font/woff2;base64,ABCD")`);
	expect(css).toContain("@property --fig-inline-_pad");
	expect(css).toContain("var(--fig-inline-_pad");
	expect(css).toContain("@keyframes fig-inline-move");
	expect(css).toContain(`.move {`);
	expect(css).toContain(`height: 20vh; content: 'move :root'`);
});

test("inline lessons keep the packed cascade and fit the host column without restyling it", async () => {
	const css = inlineCss(`${theme}
 @layer kit, look;
 @layer look { :root { --ink: blue } .page .btn { padding: 21px } }
 @media screen { html[lang=en] > body > main .band { color: lime } }
 body .btn { padding: 11px }
 [title="body"]::before { content: "html { :root }" }
 `);
	const html = `<!doctype html><style>body {margin:7px; text-transform: uppercase} body .btn {padding: 39px} main {width:50px}</style>
 <style>${css}</style><button class="btn">Outside</button>
 <div style="width:340px"><div class="fig-scope" data-fig-inline lang="en" data-scheme="dark"><main class="page"><section class="band wide"><button title="body" class="btn">Inside</button></section></main></div></div>`;
	await withTestPage(async (cdp) => {
		await cdp.send("Page.enable");
		await cdp.load(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
		expect(
			await cdp.evaluate(`(() => {
 const s = (q, pseudo) => getComputedStyle(document.querySelector(q), pseudo);
 return {
  host: [s('body').margin, s('body > button').padding],
  root: s('.fig-scope').position,
  page: [s('main').width, s('main').paddingTop, s('main').colorScheme, s('main').color, s('main').textTransform],
  band: [s('section').color, s('section').width, s('section').marginTop],
  button: [s('main button').padding, s('main button', '::before').content]
 };
 })()`),
		).toEqual({
			host: ["7px", "39px"],
			root: "relative",
			page: ["340px", "0px", "dark", "rgb(0, 0, 255)", "none"],
			band: ["rgb(0, 255, 0)", "340px", "0px"],
			button: ["11px", '"html { :root }"'],
		});
	});
}, 30_000);
