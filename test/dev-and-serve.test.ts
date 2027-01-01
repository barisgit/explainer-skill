import { afterAll, expect, spyOn, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { startHubServer } from "@fig/core";
import { startDevServer } from "../apps/cli/src/dev.ts";
import { CLI, packedMdx, runCli, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

const HERE = { host: "127.0.0.1", port: 0 };

const until = async (condition: () => boolean | Promise<boolean>) => {
	for (const end = Date.now() + 10_000; Date.now() < end; await Bun.sleep(20)) {
		if (await condition()) {
			return;
		}
	}
	throw new Error("timed out");
};

/** The server-sent events of a dev server, read one at a time. */
async function events(url: string) {
	const response = await fetch(`${url}__fig_dev`);
	expect(response.headers.get("content-type")).toBe("text/event-stream");
	const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
	let text = "";
	return async (): Promise<{ name: string; data: string } | undefined> => {
		while (!text.includes("\n\n")) {
			const read = await reader?.read();
			if (!read || read.done) {
				return undefined;
			}
			text += read.value;
		}
		const end = text.indexOf("\n\n");
		const lines = text.slice(0, end).split("\n");
		text = text.slice(end + 2);
		const field = (name: string) =>
			lines.filter((l) => l.startsWith(`${name}: `)).map((l) => l.slice(name.length + 2));
		return { name: field("event").join(""), data: field("data").join("\n") };
	};
}

const get = async (url: string) => (await fetch(url)).text();

test("dev serves the packed page, reloads it on a change, and shows a pack error until it is fixed", async () => {
	const log = spyOn(console, "error").mockImplementation(() => {});
	const file = dir.write("dev/page.mdx", "# First\n\nText.\n");
	const dev = await startDevServer(file, HERE);
	try {
		const first = await get(dev.url);
		expect(first).toContain("First</h1>");
		expect(first).toContain('new EventSource("/__fig_dev")');
		expect(first).toMatch(/\}\)\(\);<\/script><\/body>\s*<\/html>\s*$/);
		const next = await events(dev.url);
		const greeting = await next();
		expect(greeting?.name).toBe("build");
		// The page knows the build it was served as, so a tab that is up to date does not reload.
		expect(first).toContain(`e.data !== "${greeting?.data}"`);

		dir.write("dev/page.mdx", "# Second\n\nText.\n");
		expect((await next())?.name).toBe("reload");
		expect(await get(dev.url)).toContain("Second</h1>");
		expect(log.mock.calls.flat().join("\n")).toMatch(/packed \S+page\.mdx in \d+ ms/);

		dir.write("dev/page.mdx", "# Broken\n\n<Nope>\n");
		const failed = await next();
		expect(failed?.name).toBe("error");
		expect(failed?.data).toContain("page.mdx");
		// The last page that packed stays, and a tab opened now hears of the error at once.
		expect(await get(dev.url)).toContain("Second</h1>");
		const late = await events(dev.url);
		await late();
		expect(await late()).toEqual({ name: "error", data: failed?.data ?? "" });

		// Going back to the very page that is served still clears the error.
		dir.write("dev/page.mdx", "# Second\n\nText.\n");
		expect((await next())?.name).toBe("reload");
		expect(await get(dev.url)).toContain("Second</h1>");
		expect(readdirSync(dir.path("dev"))).toEqual(["page.mdx"]);
		// Closing ends the open streams.
		await dev.close();
		expect(await next()).toBeUndefined();
	} finally {
		await dev.close();
		log.mockRestore();
	}
});

test("dev starts on a page that does not pack, and follows the files it imports in other directories", async () => {
	const log = spyOn(console, "error").mockImplementation(() => {});
	dir.write("imports/lib/data.ts", "export const word = ;\n");
	const file = dir.write(
		"imports/page/page.mdx",
		'import { word } from "../lib/data.ts";\n\n# Word {word}\n',
	);
	const dev = await startDevServer(file, HERE);
	try {
		const failed = await get(dev.url);
		expect(failed).toContain("page.mdx did not pack");
		expect(failed).toContain('new EventSource("/__fig_dev")');
		const next = await events(dev.url);
		expect((await next())?.name).toBe("build");
		expect((await next())?.name).toBe("error");
		for (const word of ["one", "two"]) {
			dir.write("imports/lib/data.ts", `export const word = "${word}";\n`);
			expect((await next())?.name).toBe("reload");
			expect(await get(dev.url)).toContain(`Word ${word}</h1>`);
		}
	} finally {
		await dev.close();
		log.mockRestore();
	}
});

test("dev watches directory-index imports even when the initial pack fails", async () => {
	const log = spyOn(console, "error").mockImplementation(() => {});
	dir.write("dirindex/lib/index.ts", "export const word = ;\n");
	const file = dir.write(
		"dirindex/page/page.mdx",
		'import { word } from "../lib";\n\n# Dir {word}\n',
	);
	const dev = await startDevServer(file, HERE);
	try {
		expect(await get(dev.url)).toContain("page.mdx did not pack");
		const next = await events(dev.url);
		expect((await next())?.name).toBe("build");
		expect((await next())?.name).toBe("error");
		dir.write("dirindex/lib/index.ts", 'export const word = "ready";\n');
		expect((await next())?.name).toBe("reload");
		expect(await get(dev.url)).toContain("Dir ready</h1>");
	} finally {
		await dev.close();
		log.mockRestore();
	}
});

test("dev follows an image that was missing, a directory made again, and an edit during a pack", async () => {
	const log = spyOn(console, "error").mockImplementation(() => {});
	const data = (word: string) => dir.write("moves/lib/data.ts", `export const word = "${word}";\n`);
	const has = async (text: string) => until(async () => (await get(dev.url)).includes(text));
	data("one");
	mkdirSync(dir.path("moves/art"), { recursive: true });
	const file = dir.write(
		"moves/page/page.mdx",
		'import { word } from "../lib/data.ts";\n\n# Word {word}\n\n<img src="../art/dot.svg" alt="" />\n',
	);
	const dev = await startDevServer(file, HERE);
	try {
		expect(await get(dev.url)).toContain("missing file: ../art/dot.svg");
		dir.write("moves/art/dot.svg", '<svg xmlns="http://www.w3.org/2000/svg"/>');
		await has("Word one</h1>");
		rmSync(dir.path("moves/lib"), { recursive: true });
		await has("Word one</h1>");
		data("two");
		await has("Word two</h1>");
		data("three");
		await has("Word three</h1>");
	} finally {
		await dev.close();
	}
	const starting = startDevServer(file, HERE);
	data("four");
	const again = await starting;
	try {
		await until(async () => (await get(again.url)).includes("Word four</h1>"));
	} finally {
		await again.close();
		log.mockRestore();
	}
});

test("dev runs from the command line, stops on a signal and refuses what it cannot serve", async () => {
	const file = dir.write("cli/page.mdx", "# Page\n");
	const proc = Bun.spawn([process.execPath, CLI, "dev", file, "--port", "0"], {
		stdout: "ignore",
		stderr: "pipe",
	});
	let said = "";
	for await (const chunk of proc.stderr.pipeThrough(new TextDecoderStream())) {
		said += chunk;
		const url = /at (http:\/\/127\.0\.0\.1:\d+\/)/.exec(said)?.[1];
		if (url && !proc.killed) {
			expect(await get(url)).toContain("Page</h1>");
			await events(url);
			proc.kill("SIGINT");
		}
	}
	expect(await proc.exited).toBe(130);
	expect((await runCli(["dev", dir.path("cli/none.mdx")])).code).toBe(2);
	expect((await runCli(["dev", join(import.meta.dir, "../README.md")])).code).toBe(2);
	const port = await runCli(["dev", file, "--port", "70000"]);
	expect(port.code).toBe(2);
	expect(port.stderr).toContain("--port takes a port number");
});

const reply = (url: string, id: string) =>
	fetch(url, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({
			v: 1,
			id,
			reader: "Ana",
			reply: { markdown: `Reply ${id}\n`, notes: [], answers: [] },
		}),
	});

const endpointOf = (html: string) =>
	/name="explainer-reply-to" content="([^"]*)"/.exec(html)?.[1] ?? "";

test("a hub serves a directory's pages behind an index, keeps their replies and follows the directory", async () => {
	const out = spyOn(console, "log").mockImplementation(() => {});
	const err = spyOn(console, "error").mockImplementation(() => {});
	const site = dir.path("site");
	mkdirSync(site);
	for (const [name, title] of [
		["alpha", "Alpha & more"],
		["Beta Plan", "Beta"],
	] as const) {
		renameSync(await packedMdx(dir, name, `# ${title}\n`), join(site, `${name}.html`));
	}
	dir.write("site/other.html", "<!doctype html><title>Other</title>");
	const options = { ...HERE, data: dir.path("hub-data") };
	const alpha = readFileSync(join(site, "alpha.html"), "utf8");
	let hub = await startHubServer([site], options);
	try {
		expect(hub.pages().map(({ id, version, title }) => ({ id, version, title }))).toEqual([
			{ id: "alpha", version: 1, title: "Alpha & more" },
			{ id: "beta-plan", version: 1, title: "Beta" },
		]);
		expect(err.mock.calls.flat().join("\n")).toContain("other.html: the page cannot send replies");
		const index = await get(`${hub.origin}/`);
		expect(index).toContain('<a href="/pages/alpha">Alpha &amp; more</a>');
		expect(index).toContain('<a href="/pages/beta-plan">Beta</a>');
		for (const id of ["alpha", "beta-plan"]) {
			const page = await fetch(`${hub.origin}/pages/${id}`);
			expect(page.status).toBe(200);
			expect(endpointOf(await page.text())).toBe(`/api/pages/${id}/replies?version=1`);
		}
		const endpoint = `${hub.origin}/api/pages/alpha/replies?version=1`;
		expect((await reply(endpoint, "aaaaaaaaaaaaaaaa")).status).toBe(201);
		expect(out.mock.calls.flat().join("\n")).toMatch(
			/^reply a{16} on alpha version 1 from Ana at \S+: .+\.md\n\n {2}Reply a{16}\n$/,
		);

		// Packed again, added, broken and removed while it runs.
		dir.write("site/alpha.html", alpha.replaceAll("Alpha", "Omega"));
		dir.write("site/gamma.html", alpha);
		await until(() => hub.pages().length === 3 && hub.pages()[0]?.version === 2);
		expect(await get(`${hub.origin}/`)).toContain("Omega &amp; more</a>");
		expect((await fetch(`${hub.origin}/pages/gamma`)).status).toBe(200);
		dir.write("site/alpha.html", "<!doctype html>");
		// A second file for one id is refused, and does not take the first one's page.
		dir.write("site/GAMMA!.html", alpha.replaceAll("Alpha", "Impostor"));
		await until(() => /already page "gamma"/.test(err.mock.calls.flat().join("\n")));
		expect(err.mock.calls.flat().join("\n")).toContain("still serving the last version");
		expect(hub.pages().map(({ id, version }) => `${id} ${version}`)).toEqual([
			"alpha 2",
			"beta-plan 1",
			"gamma 1",
		]);
		rmSync(join(site, "gamma.html"));
		rmSync(join(site, "GAMMA!.html"));
		await until(async () => (await fetch(`${hub.origin}/pages/gamma`)).status === 404);
	} finally {
		await hub.close();
	}

	// A restart on the same data goes on from the versions and replies it kept.
	dir.write("site/alpha.html", alpha.replaceAll("Alpha", "Omega"));
	hub = await startHubServer([join(site, "alpha.html"), site], options);
	try {
		expect(hub.pages().map(({ id, version }) => `${id} ${version}`)).toEqual([
			"alpha 2",
			"beta-plan 1",
		]);
		const kept = readdirSync(join(options.data, "alpha")).filter((f) => f.includes("a".repeat(16)));
		expect(kept).toHaveLength(2);
		const again = `${hub.origin}/api/pages/alpha/replies?version=2`;
		expect((await reply(again, "aaaaaaaaaaaaaaaa")).status).toBe(200);
		// A page the data directory keeps but the hub does not list is not served.
		expect(existsSync(join(options.data, "gamma"))).toBe(true);
		expect((await fetch(`${hub.origin}/pages/gamma`)).status).toBe(404);
	} finally {
		await hub.close();
		out.mockRestore();
		err.mockRestore();
	}
});

test("a hub follows a named file of any name and a directory made again, and publishes nothing when it cannot start", async () => {
	const err = spyOn(console, "error").mockImplementation(() => {});
	const page = (title: string) =>
		`<!doctype html><html><head><meta name="explainer-reply-to" content=""><title>${title}</title></head></html>`;
	const plain = dir.write("moving/plain.htm", page("Plain"));
	dir.write("moving/dist/a.html", page("A"));
	const dist = dir.path("moving/dist");
	const data = dir.path("moving-data");
	const hub = await startHubServer([plain, dist], { ...HERE, data });
	const versions = () => hub.pages().map(({ id, version }) => `${id} ${version}`);
	try {
		expect(versions()).toEqual(["a 1", "plain 1"]);
		dir.write("moving/plain.htm", page("Plain two"));
		await until(() => versions().includes("plain 2"));
		rmSync(dist, { recursive: true });
		await until(() => !versions().includes("a 1"));
		dir.write("moving/dist/a.html", page("A two"));
		await until(() => versions().includes("a 2"));
		dir.write("moving/dist/a.html", page("A three"));
		await until(() => versions().includes("a 3"));
	} finally {
		await hub.close();
	}
	const bad = dir.write("moving/z.html", "<!doctype html>");
	dir.write("moving/plain.htm", page("Plain three"));
	await expect(startHubServer([plain, bad], { ...HERE, data })).rejects.toThrow("z.html");
	expect(JSON.parse(readFileSync(join(data, "plain/page.json"), "utf8")).version).toBe(2);
	err.mockRestore();
});

test("serve with several files or a directory takes no --wait or --id, and says what it cannot serve", async () => {
	const one = dir.write("bad/One.html", "<!doctype html>");
	const same = dir.write("bad/more/one.html", "<!doctype html>");
	const cases: [string[], string][] = [
		[[one, same, "--wait"], "--wait needs one packed file"],
		[[dir.path("bad"), "--id", "x"], "--id needs one packed file"],
		[[one, dir.path("bad/none.html")], "none.html"],
		[[one, same, "--port", "0"], "One.html: the page cannot send replies"],
	];
	for (const [args, message] of cases) {
		const { code, stderr } = await runCli(["serve", ...args]);
		expect(stderr).toContain(message);
		expect(code).toBe(2);
	}
	const page = '<html><head><meta name="explainer-reply-to" content=""></head></html>';
	dir.write("bad/One.html", `<!doctype html>${page}`);
	dir.write("bad/more/one.html", `<!doctype html>${page}`);
	const collision = await runCli(["serve", one, same, "--port", "0"]);
	expect(collision.stderr).toContain(`${one} is already page "one"`);
	expect(collision.code).toBe(2);
});

test("kit example lists the worked examples and prints one's source", async () => {
	const list = await runCli(["kit", "example"]);
	expect(list.code).toBe(0);
	expect(list.stdout).toMatch(/^decision .+$/m);
	expect(list.stdout).toMatch(/^tour .+$/m);
	expect(list.stdout).toContain("kit example decision");
	for (const [name, file] of [
		["decision", "page.mdx"],
		["tour", "tour/page.mdx"],
	] as const) {
		const { code, stdout } = await runCli(["kit", "example", name]);
		expect(code).toBe(0);
		expect(stdout.split("\n")[0]).toContain("not a template to copy");
		expect(stdout).toContain(
			readFileSync(join(import.meta.dir, "../apps/cli/example", file), "utf8").trimEnd(),
		);
	}
	const unknown = await runCli(["kit", "example", "poster"]);
	expect(unknown.code).toBe(2);
	expect(unknown.stderr).toContain('no example "poster"');
	expect((await runCli(["kit", "Plot", "Chart"])).code).toBe(2);
});
