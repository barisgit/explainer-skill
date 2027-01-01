import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { type CheckResult, check as checkFile } from "../packages/core/src/check.ts";
import { CheckedPage } from "../packages/core/src/checked-page.ts";
import { filmStep } from "../packages/core/src/step-film.ts";
import { withTestPage } from "./browser.ts";
import { runCli, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

function fixture(kind: string): string {
	const contents =
		kind === "svg"
			? '<svg width="120" height="80"><rect width="120" height="80" fill="black" /></svg>'
			: kind === "canvas"
				? '<canvas width="120" height="80"></canvas>'
				: "";
	return `<!doctype html><meta name="viewport" content="width=device-width"><title>Film</title>
	<style>#lab { width:120px; height:80px; background:black; transition:background-color 250ms linear } #verify { background:black; color:white }</style>
	<h1>Film</h1>${kind === "range" ? '<div style="height:1200px"></div><input type="range" id="slider">' : ""}<div id="lab">${contents}</div><button id="after">Start</button><button id="verify">Verify</button><button id="disabled" disabled>Off</button>
	<script>
	const lab = document.querySelector('#lab');
	const slider = document.querySelector('#slider');
	if (slider) slider.oninput = () => { lab.style.backgroundColor = 'red'; };
	document.querySelector('#after').onclick = event => {
		if (!event.isTrusted) throw Error('film action was not trusted');
		if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) throw Error('film action needs motion');
		const kind = ${JSON.stringify(kind)};
		if (kind === 'waapi') lab.animate([{backgroundColor:'black'}, {backgroundColor:'red'}], {duration:250,fill:'forwards'});
		if (kind === 'transition') lab.style.backgroundColor = 'rgb(255,0,0)';
		if (kind === 'svg' || kind === 'canvas') {
			const start = performance.now();
			function draw(now) {
				const red = Math.round(Math.min(1, (now - start) / 250) * 255);
				if (kind === 'svg') lab.querySelector('rect').setAttribute('fill', 'rgb(' + red + ',0,0)');
				else { const ctx = lab.querySelector('canvas').getContext('2d'); ctx.fillStyle = 'rgb(' + red + ',0,0)'; ctx.fillRect(0, 0, 120, 80); }
				if (now - start < 250) requestAnimationFrame(draw);
			}
			requestAnimationFrame(draw);
		}
	};
	document.querySelector('#verify').onclick = () => {
		if (!matchMedia('(prefers-reduced-motion: reduce)').matches) throw Error('later step lost reduced motion');
		document.querySelector('#verify').style.background = 'rgb(0,255,0)';
	};</script>`;
}

/** Read actual PNG pixels, not the capture's metadata. */
async function colours(file: string): Promise<string[]> {
	const data = readFileSync(file).toString("base64");
	return withTestPage((cdp) =>
		cdp.evaluate<string[]>(
			`(async () => {
		const image = new Image(); image.src = 'data:image/png;base64,${data}'; await image.decode();
		const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
		const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
		const pixels = ctx.getImageData(0, 0, image.width, image.height).data, counts = {};
		for (let i = 0; i < pixels.length; i += 4) {
			const key = [pixels[i], pixels[i+1], pixels[i+2]].join(','); counts[key] = (counts[key] || 0) + 1;
		}
		return Object.keys(counts).filter(key => counts[key] >= 100);
	})()`,
			true,
		),
	);
}

const check = (kind: string, ...steps: string[]) =>
	runCli([
		"check",
		dir.write(`${kind}.html`, fixture(kind)),
		"--quick",
		"--view",
		"none",
		"--out",
		dir.path(`${kind}-out`),
		"--json",
		...steps.flatMap((step) => ["--do", step]),
	]);

test.each(["svg", "transition", "canvas", "waapi", "range"])(
	"film captures the middle of a %s change and restores reduced motion",
	async (kind) => {
		const action = kind === "range" ? "set:#slider=90" : "click:#after";
		const result = await check(kind, "film:#lab", action, "click:#verify");
		expect(result.code).toBe(0);
		const { shots } = JSON.parse(result.stdout) as CheckResult;
		expect(shots).toHaveLength(2);
		for (const shot of shots) {
			expect(shot.problems).toEqual([]);
			expect(shot.elements.map((e) => e.step)).toEqual(["film:#lab"]);
			const file = shot.elements[0]?.png ?? "";
			expect(file).toContain(`film1-lab-${shot.viewport.split(" ")[0]}.png`);
			const reds = (await colours(file))
				.map((colour) => /^(\d+),0,0$/.exec(colour))
				.filter((match) => match && Number(match[1]) > 25 && Number(match[1]) < 230);
			expect(reds.length).toBeGreaterThan(0);
		}
	},
	60_000,
);

test("film reports no motion and writes no PNG for a still target", async () => {
	const result = await check("still", "film:#lab", "click:#after", "click:#verify", "shot:#verify");
	expect(result.code).toBe(0);
	const { shots, stepNotes } = JSON.parse(result.stdout) as CheckResult;
	expect(stepNotes.filter((note) => note.includes("film:#lab: no motion"))).toHaveLength(2);
	for (const shot of shots) {
		expect(shot.elements.map((e) => e.step)).toEqual(["shot:#verify"]);
		expect(await colours(shot.elements[0]?.png ?? "")).toContain("0,255,0");
	}
}, 60_000);

test("a disabled filmed click fails without losing the next reduced-motion action", async () => {
	const result = await check(
		"disabled",
		"film:#lab",
		"click:#disabled",
		"click:#verify",
		"shot:#verify",
	);
	expect(result.code).toBe(1);
	const { shots } = JSON.parse(result.stdout) as CheckResult;
	for (const shot of shots) {
		expect(shot.problems).toHaveLength(1);
		expect(shot.problems[0]).toContain("is disabled");
		expect(await colours(shot.elements[0]?.png ?? "")).toContain("0,255,0");
	}
}, 60_000);

test.each(["", "shot:#lab", "reply", "reload", "film:#lab", "click:button@all"])(
	"film followed by %s is an invalid pair naming film",
	async (next) => {
		const result = await check("errors", "film:#lab", ...(next ? [next] : []));
		expect(result.code).toBe(2);
		expect(result.stderr.trim()).toMatch(/^error: .*film:.*following action.*$/);
	},
	60_000,
);

test.each(["film:", "film:10,20", "film:[", "film:#missing"])(
	"film error names invalid target %s",
	async (step) => {
		const result = await check("invalid", step, "click:#after");
		expect(result.code).not.toBe(0);
		expect((result.stderr + result.stdout).toLowerCase()).toContain("film");
	},
	60_000,
);

/** A single desktop pass, with access to the actual DevTools messages. */
async function desktop(extra: string, run: (page: CheckedPage, png: string) => Promise<void>) {
	await withTestPage(async (cdp) => {
		const file = dir.write("desktop.html", fixture("still") + extra);
		const page = new CheckedPage(cdp, Bun.pathToFileURL(file).href);
		await page.start();
		await page.screen({ name: "desktop", theme: "light", vp: { width: 1440, height: 900 } });
		await page.open();
		await run(page, dir.path("desktop.png"));
		expect(page.problems).toEqual([]);
	});
}

test("film never sends a whole movie of noisy viewport PNGs in one command", async () => {
	await desktop(
		`<canvas width="1400" height="700"></canvas><script>
	const ctx=document.querySelector('canvas').getContext('2d'), pixels=ctx.createImageData(1400,700);
	for(let i=0;i<pixels.data.length;i+=4){ pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=230+Math.random()*24; pixels.data[i+3]=255; }
	ctx.putImageData(pixels,0,0);
	after.onclick=()=>lab.animate([{background:'black'},{background:'red'}],1000);
	</script>`,
		async (page, png) => {
			const send = page.cdp.send.bind(page.cdp);
			page.cdp.send = (method, params, deadline) => {
				// Fail at the transport boundary rather than crashing the shared test browser.
				if (method.startsWith("Runtime.") && JSON.stringify(params ?? {}).length > 16_000_000) {
					throw Error("oversize film command");
				}
				return send(method, params, deadline);
			};
			const result = await filmStep(page, "light", "film:#lab", "click:#after", png);
			expect(result.pngs).toEqual([png]);
		},
	);
}, 30000);

test("film lets media-query entrances finish before the action without waiting on infinite effects", async () => {
	await desktop(
		`<style>@keyframes appear {from{opacity:0}to{opacity:1}}
	@media(prefers-reduced-motion:no-preference){#lab{animation:appear .8s} h1{animation:appear 1s infinite}}</style>
	<script>after.onclick=()=>{if(lab.getAnimations().some(a=>a.playState==='running')) throw Error('clicked during entrance')};</script>`,
		async (page, png) => {
			const result = await filmStep(page, "light", "film:#lab", "click:#after", png);
			expect(result.note).toContain("no motion");
			expect(result.pngs).toBeUndefined();
		},
	);
}, 10000);

test.each(["fixed", "sticky"])(
	"scrolling under a still %s region is not motion inside it",
	async (position) => {
		await desktop(
			`<style>body{height:2500px;background:repeating-linear-gradient(red,blue 25px)}#lab{position:${position};top:100px;left:8px}#after{position:fixed;top:10px;right:10px}</style>
	<script>after.onclick=()=>scrollTo({top:60,behavior:'smooth'})</script>`,
			async (page, png) => {
				const result = await filmStep(page, "light", "film:#lab", "click:#after", png);
				expect(await page.cdp.evaluate("scrollY")).toBe(60);
				expect(result.note).toContain("no motion");
			},
		);
	},
	10000,
);

test("film labels follow paint timestamps even if frames arrive out of order", async () => {
	await desktop(
		`<script>
	const labels=[],proto=OffscreenCanvasRenderingContext2D.prototype, drawLabel=proto.fillText;
	proto.fillText=function(text,...rest){labels.push(parseInt(text)); return drawLabel.call(this,text,...rest)};
	after.onclick=()=>lab.animate([{background:'black'},{background:'red'}],600);</script>`,
		async (page, png) => {
			let first = 0,
				n = 0;
			page.cdp.on("Page.screencastFrame", ({ metadata }) => {
				first ||= metadata.timestamp;
				if (n++) {
					metadata.timestamp = first + ([0.2, 0.6, 0.4, 0.8, 1][n - 7] ?? 2);
				}
			});
			await filmStep(page, "light", "film:#lab", "click:#after", png);
			const labels = await page.cdp.evaluate<number[]>("labels");
			expect(labels.length).toBeGreaterThan(2);
			expect(labels).toEqual([...labels].sort((a, b) => a - b));
		},
	);
}, 10000);

test("a missing film region does not swallow the action", async () => {
	await desktop(`<script>let clicks=0; after.onclick=()=>clicks++</script>`, async (page, png) => {
		const result = await filmStep(page, "light", "film:#absent", "click:#after", png);
		expect(result.problem).toContain("#absent");
		expect(await page.cdp.evaluate("clicks")).toBe(1);
	});
});

test("film finds a region that only normal motion shows", async () => {
	await desktop(
		`<style>@media (prefers-reduced-motion: reduce) { #lab { display:none } }</style>
		<script>after.onclick=()=>lab.animate([{backgroundColor:'black'},{backgroundColor:'red'}],{duration:250,fill:'forwards'})</script>`,
		async (page, png) => {
			const result = await filmStep(page, "light", "film:#lab", "click:#after", png);
			expect(result.problem).toBeUndefined();
			expect(result.pngs).toEqual([png]);
		},
	);
});

test("check refuses a film without an action when a program calls it", async () => {
	const file = dir.write("sdk.html", fixture("still"));
	const opts = {
		views: [],
		tag: "",
		quick: true,
		shots: false,
		timeoutSeconds: 60,
		viewports: [],
		sweepBudgetMs: undefined,
	};
	await expect(checkFile(file, dir.path("sdk"), { ...opts, steps: ["film:#lab"] })).rejects.toThrow(
		"following action",
	);
});
