import { expect, test } from "bun:test";
import { join } from "node:path";
import { liveCss } from "../build/live-css.ts";
import { inlineCss } from "../packages/core/src/inline-css.ts";
import { readKitText } from "../packages/core/src/kit.ts";
import { KIT_DIR } from "../packages/core/src/paths.ts";
import { withTestPage } from "./browser.ts";

const theme = readKitText(join(KIT_DIR, "theme.css")).replaceAll(
	/url\("fonts\/.*?"\)/g,
	'local("Arial")',
);

test("internal properties are private; authored names, sources, literal text and viewport units survive", () => {
	const css = inlineCss(`${theme}
 @font-face { font-family: 'Proof'; src: local('Proof'), url("data:font/woff2;base64,ABCD") }
 @keyframes move { to { opacity: 1 } }
 .move { font-family: Proof; animation: move 1s; height: 20vh; content: 'move :root' }
 `);
	expect(css).toContain('font-family: "Geist"');
	expect(css).toContain('--font: "Geist"');
	expect(css).toContain("font-family: Proof; animation: move 1s");
	expect(css).toContain(`local('Proof'), url("data:font/woff2;base64,ABCD")`);
	expect(css).toContain("@property --fig-inline-_pad");
	expect(css).toContain("var(--fig-inline-_pad");
	expect(css).toContain("@keyframes move");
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

test("layered and unlayered preflight and live.css leave lesson defaults and SVG intact", async () => {
	const reset = `*,::before,::after { margin:0; border-width:0 } ul { list-style:none }`;
	const live = liveCss().replaceAll(/url\("\.\.\/fonts\/.*?"\)/g, 'local("Arial")');
	const css = inlineCss(
		`${theme}\n:root { --ink: blue } body p { color:blue } .note { color:red }`,
	);
	await withTestPage(async (cdp) => {
		await cdp.send("Page.enable");
		const html = `<!doctype html><style id="host"></style><style>${css}</style><div id="app"><div class="fig-scope" data-fig-inline><main class="page"><p>First</p><p class="note">Second</p><ul><li>Third</li></ul><details><summary>More</summary></details><svg><path fill="lime"/></svg></main></div></div>`;
		await cdp.load(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
		const inspect = (host: string) =>
			cdp.evaluate<
				string[]
			>(`(()=>{document.querySelector('#host').textContent=${JSON.stringify(host)};
 const s=(q,pseudo)=>getComputedStyle(document.querySelector(q),pseudo);
 return [s('ul').listStyleType, s('p.note').marginBottom, s('summary','::before').borderRightWidth,s('main').color,s('path').fill,s('p.note').color];})()`);
		const baseline = await inspect("");
		expect([
			await inspect(`@layer base {${reset}}`),
			await inspect(reset),
			await inspect(live),
		]).toEqual([baseline, baseline, baseline]);
		expect(baseline).toEqual([
			"disc",
			expect.not.stringMatching(/^0px$/),
			expect.not.stringMatching(/^0px$/),
			"rgb(0, 0, 255)",
			"rgb(0, 255, 0)",
			"rgb(255, 0, 0)",
		]);
		expect(await inspect("#app p {color:lime}")).toEqual([
			...baseline.slice(0, -1),
			"rgb(0, 255, 0)",
		]);
	});
}, 30000);

test("authored font and animation names work in shorthand, variables and inline styles; media conditions survive", async () => {
	const css = inlineCss(`@font-face { font-family: Proof; src:local(Arial) }
 @keyframes turn { to { opacity:.2 } } @media print { @keyframes paper { to { opacity:0 } } }
 .note { font:600 20px/1.2 Proof, serif; --go:turn 30s; animation:var(--go) }
 .paper {animation:paper 30s}`);
	await withTestPage(async (cdp) => {
		await cdp.send("Page.enable");
		await cdp.load(
			`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><style>${css}</style><div class="fig-scope" data-fig-inline><p class="note">First</p><p style="font-family:Proof;animation:turn 30s">Second</p><p class="paper">Third</p></div>`)}`,
		);
		expect(
			await cdp.evaluate(
				`Array.from(document.querySelectorAll('p'),p=>[p.getAnimations().length,[...document.fonts].some(f=>getComputedStyle(p).fontFamily.includes(f.family))])`,
			),
		).toEqual([
			[1, true],
			[1, true],
			[0, false],
		]);
	});
}, 30000);
