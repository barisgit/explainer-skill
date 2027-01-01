import { writeFileSync } from "node:fs";
import { type Cdp, within } from "./cdp.ts";
import type { CheckedPage } from "./checked-page.ts";
import { SETTLE_DEADLINE_MS } from "./page-js.ts";
import { filmRegion, runStep, type StepResult } from "./steps.ts";

const LIMIT_MS = 1100;
interface Frame {
	data: string;
	ms: number;
}

/** Let the media change paint and finish its entrance effects before the baseline, not after the click. */
const ENTRANCE_JS = `(async () => {
	const paint = () => new Promise(requestAnimationFrame);
	await paint();
	await paint();
	const end = performance.now() + ${SETTLE_DEADLINE_MS};
	while (document.getAnimations().some(a => a.playState === 'running' && a.playbackRate &&
		Number.isFinite(a.effect?.getComputedTiming().endTime))) {
		if (performance.now() > end) return false;
		await paint();
	}
	return true;
})()`;

/** Measure before decoding each paint. A fixed box, or a drawing inside a sticky ancestor, need not
 * move with the document. Only the visible crop goes back to the host, already at strip resolution. */
const CROP_JS = `async (el, data) => {
	const box = el?.getBoundingClientRect();
	if (!box) return null;
	const x = Math.max(0, Math.round(box.left)), y = Math.max(0, Math.round(box.top));
	const w = Math.min(innerWidth, Math.round(box.right)) - x, h = Math.min(innerHeight, Math.round(box.bottom)) - y;
	if (w <= 0 || h <= 0) return null;
	const wide = w > h * 1.4;
	const scale = Math.min(1, (wide ? 820 : 540) / w, (wide ? 420 : 720) / h);
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(w * scale));
	canvas.height = Math.max(1, Math.round(h * scale));
	const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(data) : Uint8Array.from(atob(data), c => c.charCodeAt(0));
	const bitmap = await createImageBitmap(new Blob([bytes], {type:'image/png'}));
	const sx = bitmap.width / innerWidth, sy = bitmap.height / innerHeight;
	canvas.getContext('2d').drawImage(bitmap,x*sx,y*sy,w*sx,h*sy,0,0,canvas.width,canvas.height);
	bitmap.close();
	return canvas.toDataURL();
}`;

/** Acknowledge only after cropping: Chrome limits unacknowledged paints, so a noisy viewport cannot
 * build up an unbounded queue of full-size PNGs. Drain pending crops before selecting the strip. */
async function record(
	cdp: Cdp,
	element: string,
	frames: Frame[],
	action: () => Promise<StepResult>,
) {
	const first = Promise.withResolvers<void>();
	let start = Infinity;
	const crops: Promise<void>[] = [];
	const remove = cdp.on("Page.screencastFrame", ({ sessionId, data, metadata }) => {
		const ms = Math.max(0, Math.round(metadata.timestamp * 1000 - start));
		const ack = () => cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => undefined);
		if (ms > LIMIT_MS || crops.length >= 90) {
			void ack();
			return;
		}
		const crop = cdp
			.evaluate<string | null>(`(${CROP_JS})(${element},"${data}")`, true)
			.then((image) => {
				if (image) {
					frames.push({ data: image, ms });
				}
				first.resolve();
			})
			.finally(ack);
		crop.catch(first.reject);
		crops.push(crop);
	});
	try {
		await cdp.send("Page.startScreencast", { format: "png", maxWidth: 1600, maxHeight: 1200 });
		await within(first.promise, 3000, "Chrome did not send the first film frame");
		start = Date.now();
		const result = await action();
		if (!result.problem) {
			await Bun.sleep(Math.max(0, LIMIT_MS - (Date.now() - start)));
		}
		return result;
	} finally {
		remove();
		await cdp.send("Page.stopScreencast");
		await Promise.all(crops);
	}
}

/** Compression and decoding can both reorder paints. Drop repeats only after sorting, then
 * take the nearest distinct paint to each of six evenly spaced instants. */
function samples(frames: Frame[]) {
	frames.sort((a, b) => a.ms - b.ms);
	const changes = frames
		.filter((frame, i) => frame.ms !== frames[i + 1]?.ms)
		.filter((frame, i, ordered) => frame.data !== ordered[i - 1]?.data);
	const end = changes.at(-1)?.ms ?? 0;
	// A single jump or just the mouse press and release is not an animation.
	if (changes.length < 3 || end - (changes[1]?.ms ?? 0) < 32) {
		return [];
	}
	if (changes.length <= 6) {
		return changes;
	}
	let next = 0;
	return Array.from({ length: 6 }, (_, i) => {
		const goal = (end * i) / 5;
		const distance = (n: number) => Math.abs((changes[n]?.ms ?? Infinity) - goal);
		while (next < changes.length - (6 - i) && distance(next + 1) < distance(next)) {
			next++;
		}
		return changes[next++];
	});
}

/** Only the six small selected crops cross DevTools together. */
const STRIP_JS = `async frames => {
	const images = await Promise.all(frames.map(async ({data}) => {
		const image = new Image(); image.src = data; await image.decode(); return image;
	}));
	const width = Math.max(...images.map(i=>i.width)), height = Math.max(...images.map(i=>i.height));
	const cols = Math.min(frames.length,width > height * 1.4 ? 2 : 3);
	const dx = Math.max(84,width) + 10, dy = height + 34;
	const strip = new OffscreenCanvas(cols * dx, Math.ceil(frames.length / cols) * dy);
	const ctx = strip.getContext('2d');
	ctx.fillStyle = '#e5e7eb'; ctx.fillRect(0,0,strip.width,strip.height);
	ctx.fillStyle = '#1f2937'; ctx.font = 'bold 15px monospace';
	images.forEach((image,i) => {
		const left = i % cols * dx + 5, top = Math.floor(i / cols) * dy;
		ctx.fillText(frames[i].ms+' ms',left,top+20);
		ctx.drawImage(image,left,top+29);
	});
	const reader = new FileReader();
	const encoded = new Promise((ok,fail) => {reader.onload = () => ok(reader.result.split(',')[1]); reader.onerror = fail;});
	reader.readAsDataURL(await strip.convertToBlob());
	return encoded;
}`;

export async function filmStep(
	page: CheckedPage,
	theme: string,
	film: string,
	step: string,
	png: string,
): Promise<StepResult> {
	const { cdp } = page;
	let missing = "";
	const frames: Frame[] = [];
	const result = await runStep(
		cdp,
		step,
		() => png,
		async (action) => {
			try {
				await page.media(theme, "no-preference");
				if (!(await cdp.evaluate<boolean>(ENTRANCE_JS, true))) {
					return {
						problem: `${film}: entrance animation still running after ${SETTLE_DEADLINE_MS / 1000} s`,
					};
				}
				// Motion may be what shows the region, so look for it only now.
				const region = await filmRegion(cdp, film);
				if ("problem" in region) {
					missing = region.problem;
					return await action();
				}
				return await record(cdp, region.element, frames, action);
			} finally {
				await page.media(theme, "reduce");
			}
		},
	);
	if (missing) {
		return { ...result, problem: [missing, result.problem].filter(Boolean).join("; ") };
	}
	if (result.problem) {
		return result;
	}
	const selected = samples(frames);
	if (!selected.length) {
		const why = frames.length ? "no motion captured" : "region scrolled out of view";
		return { ...result, note: [result.note, `${film}: ${why}`].filter(Boolean).join("; ") };
	}
	const data = await cdp.evaluate<string>(`(${STRIP_JS})(${JSON.stringify(selected)})`, true);
	writeFileSync(png, Buffer.from(data, "base64"));
	return { ...result, pngs: [png] };
}
