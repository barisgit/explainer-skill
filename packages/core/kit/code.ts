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
	const inline = window.__figInline;
	const root = inline?.root ?? document.body;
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
		const status = document.createElement("span");
		status.className = "code-copy-status";
		status.setAttribute("role", "status");
		const button = document.createElement("button");
		button.type = "button";
		button.className = "code-copy";
		button.title = text("codeCopy");
		button.setAttribute("aria-label", button.title);
		let timer: number | undefined;
		let attempt = 0;
		button.onclick = async () => {
			const current = ++attempt;
			clearTimeout(timer);
			status.textContent = "";
			const outcome = await copy(code);
			if (current !== attempt || inline?.signal.aborted) {
				return;
			}
			status.textContent = outcome;
			timer = window.setTimeout(() => {
				status.textContent = "";
			}, 2000);
		};
		inline?.signal.addEventListener("abort", () => clearTimeout(timer));
		head.append(wrap, status, button);
	}

	narrow.onchange = () => {
		for (const wrap of root.querySelectorAll(
			"pre:not([data-code-wrap]) > .code-head > [aria-pressed]",
		)) {
			wrap.setAttribute("aria-pressed", String(narrow.matches));
		}
	};
	root.querySelectorAll(selector).forEach(enhance);
	// An island can reveal an MDX fragment or mount a different filled record after load.
	const observer = new MutationObserver((changes) => {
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
	});
	observer.observe(root, { childList: true, subtree: true });
	inline?.signal.addEventListener("abort", () => {
		narrow.onchange = null;
		observer.disconnect();
	});
})();
