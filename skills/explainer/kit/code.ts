/* code: reader controls for packed fences. The heading and code stay in their original pre, including inside islands. */
(() => {
	const LABELS = {
		codeWrap: "Wrap",
		codeCopy: "Copy",
		codeCopied: "Copied",
		codeSelected: "Selected",
		codeFailed: "Copy failed",
	};
	const text = (key: keyof typeof LABELS) => window.kitLabels?.[key] || LABELS[key];
	const narrow = matchMedia("(max-width: 40rem)");
	const selector = "pre > .code-head";

	async function copy(code: HTMLElement) {
		try {
			await navigator.clipboard.writeText(code.textContent ?? "");
			return text("codeCopied");
		} catch {
			// A local file may not have clipboard access. Leave just the listing selected for manual copy.
			const selection = getSelection();
			if (!selection || !code.isConnected) {
				return text("codeFailed");
			}
			selection.selectAllChildren(code);
			return text(selection.isCollapsed ? "codeFailed" : "codeSelected");
		}
	}

	function enhance(head: Element) {
		const pre = head.parentElement;
		const code = head.nextElementSibling;
		if (
			!pre ||
			!(code instanceof HTMLElement) ||
			!code.matches("code") ||
			head.querySelector("button")
		) {
			return;
		}
		pre.tabIndex = 0;
		const wrap = document.createElement("button");
		wrap.type = "button";
		wrap.textContent = text("codeWrap");
		wrap.setAttribute("aria-pressed", String(narrow.matches));
		wrap.onclick = () => {
			pre.dataset.codeWrap = String(wrap.getAttribute("aria-pressed") !== "true");
			wrap.setAttribute("aria-pressed", pre.dataset.codeWrap);
		};
		const button = document.createElement("button");
		button.type = "button";
		button.textContent = text("codeCopy");
		button.setAttribute("aria-live", "polite");
		let timer: number | undefined;
		button.onclick = async () => {
			clearTimeout(timer);
			button.textContent = await copy(code);
			timer = window.setTimeout(() => {
				button.textContent = text("codeCopy");
			}, 2000);
		};
		head.append(wrap, button);
	}

	narrow.onchange = () => {
		for (const wrap of document.querySelectorAll(
			"pre:not([data-code-wrap]) > .code-head > [aria-pressed]",
		)) {
			wrap.setAttribute("aria-pressed", String(narrow.matches));
		}
	};
	document.querySelectorAll(selector).forEach(enhance);
	// An island can reveal an MDX fragment or mount a different filled record after load.
	new MutationObserver((changes) => {
		for (const change of changes) {
			for (const node of change.addedNodes) {
				if (!(node instanceof HTMLElement)) {
					continue;
				}
				if (node.matches(selector)) {
					enhance(node);
				}
				node.querySelectorAll(selector).forEach(enhance);
			}
		}
	}).observe(document.body, { childList: true, subtree: true });
})();
