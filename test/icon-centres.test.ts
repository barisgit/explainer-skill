import { afterAll, expect, test } from "bun:test";
import type { Cdp } from "../skills/explainer/src/cdp.ts";
import { inPage, packedMdx, scratch } from "./support.ts";

const dir = scratch();
afterAll(dir.cleanup);

/** A CSS mask lives on ::before, which has no DOM rectangle in page JS. Measure its real box in Chrome. */
async function centre(cdp: Cdp, backendNodeId: number) {
	const {
		model: { border },
	} = await cdp.send<{ model: { border: number[] } }>("DOM.getBoxModel", { backendNodeId });
	return [(Number(border[0]) + Number(border[4])) / 2, (Number(border[1]) + Number(border[5])) / 2];
}

for (const look of ["neutral", "quiet", "instrument", "blueprint", "book"]) {
	test(`${look}: icon-only controls centre their masks with and without hidden labels`, async () => {
		const file = await packedMdx(
			dir,
			look,
			`${look === "neutral" ? "" : `---\nlook: ${look}\n---\n`}import { Transport } from "kit";

# Playback

<Transport play={{playing:false}} frame={{}} reset={{}} />
<Transport play={{playing:true}} reset={{}} />
<Transport compact play={{playing:false}} reset={{}} />
<button type="button" class="btn reply-copy">Copy reply</button>`,
		);
		await inPage(file, async (cdp) => {
			const { root } = await cdp.send<{ root: { nodeId: number } }>("DOM.getDocument");
			const { nodeIds } = await cdp.send<{ nodeIds: number[] }>("DOM.querySelectorAll", {
				nodeId: root.nodeId,
				selector: ".player button, .reply-copy",
			});
			expect(nodeIds).toHaveLength(8);
			const offsets: number[][] = [];
			for (const nodeId of nodeIds) {
				const { node } = await cdp.send<{
					node: {
						backendNodeId: number;
						pseudoElements: { backendNodeId: number; pseudoType: string }[];
					};
				}>("DOM.describeNode", { nodeId });
				const mask = node.pseudoElements.find((p) => p.pseudoType === "before");
				if (!mask) {
					throw new Error("missing icon");
				}
				const button = await centre(cdp, node.backendNodeId);
				const icon = await centre(cdp, mask.backendNodeId);
				offsets.push(icon.map((v, i) => v - Number(button[i])));
			}
			expect(offsets).toEqual(nodeIds.map(() => [0, 0]));
		});
	});
}
