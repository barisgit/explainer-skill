/* A component drawn in a state a reader reaches by hand (a self-check answered, a fold open, a row lit): the component's own
   markup, expanded at pack time with the props of the elements `patch` picks changed, so the story shows the real output. */
import { type ComponentChildren, cloneElement, isValidElement, type VNode } from "preact";

/** Props to add to an element, or undefined to leave it as drawn. */
export type Patch = (
	type: string,
	props: Record<string, unknown>,
) => Record<string, unknown> | undefined;

/** Expands the function components in `node` (static ones without hooks, as the kit's markup components are) and patches elements. */
export function patched(node: ComponentChildren, patch: Patch): ComponentChildren {
	if (Array.isArray(node)) {
		return node.map((child) => patched(child, patch));
	}
	if (!isValidElement(node)) {
		return node;
	}
	const vnode = node as VNode<Record<string, unknown>>;
	if (typeof vnode.type === "function") {
		const render = vnode.type as (props: Record<string, unknown>) => ComponentChildren;
		return patched(render(vnode.props), patch);
	}
	const props = vnode.props;
	const extra = typeof vnode.type === "string" ? patch(vnode.type, props) : undefined;
	return cloneElement(vnode, extra, patched(props.children as ComponentChildren, patch));
}

/** Patches the elements whose props match every entry of `where` (true matches any value present; undefined matches nothing). */
export const when =
	(where: Record<string, unknown>, add: Record<string, unknown>): Patch =>
	(type, props) =>
		Object.entries(where).every(([key, value]) =>
			value === undefined
				? false
				: key === "tag"
					? type === value
					: value === true
						? props[key] !== undefined
						: props[key] === value,
		)
			? add
			: undefined;

/** Applies several patches, later ones adding to earlier ones. */
export const all =
	(...patches: Patch[]): Patch =>
	(type, props) => {
		const merged = Object.assign({}, ...patches.map((p) => p(type, props) ?? {}));
		return Object.keys(merged).length ? merged : undefined;
	};
