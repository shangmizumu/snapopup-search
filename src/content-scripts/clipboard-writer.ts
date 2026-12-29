/*
Snapopup Search - clipboard writer shared by the copy button and the restricted-site copy unlock.

Copying never goes through the page's own "copy" event pipeline when the async Clipboard API
is available, so page handlers cannot strip rich text or replace the selected text. The
selected fragment is serialized by us (with a small whitelist of computed styles inlined),
which keeps structure when pasting into rich text editors.
*/

namespace ClipboardWriter
{
	export interface SerializedSelection
	{
		html: string;
		text: string;
		hasRichContent: boolean;
	}

	export interface CopyOptions
	{
		html?: boolean;
	}

	const STYLE_PROPERTIES: string[] = [
		"color",
		"background-color",
		"font-family",
		"font-size",
		"font-weight",
		"font-style",
		"line-height",
		"letter-spacing",
		"text-decoration-line",
		"text-decoration-style",
		"text-decoration-color",
		"text-align",
		"white-space",
	];

	const DROP_TAGS: { [tag: string]: boolean } = {
		SCRIPT: true, STYLE: true, NOSCRIPT: true, TEMPLATE: true, IFRAME: true, FRAME: true,
		OBJECT: true, EMBED: true, LINK: true, META: true, BASE: true, TITLE: true,
		CANVAS: true, VIDEO: true, AUDIO: true, SOURCE: true, TRACK: true,
	};

	const BLOCK_TAGS: { [tag: string]: boolean } = {
		ADDRESS: true, ARTICLE: true, ASIDE: true, BLOCKQUOTE: true, DD: true, DIV: true, DL: true,
		DT: true, FIELDSET: true, FIGCAPTION: true, FIGURE: true, FOOTER: true, FORM: true,
		H1: true, H2: true, H3: true, H4: true, H5: true, H6: true, HEADER: true, HR: true,
		LI: true, MAIN: true, NAV: true, OL: true, P: true, PRE: true, SECTION: true,
		TABLE: true, TR: true, UL: true,
	};

	function escapeHtml(text: string): string
	{
		return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
	}

	function normalizeText(raw: string): string
	{
		return raw
			.replace(/\r\n?/g, "\n")
			.replace(/[ \t]+\n/g, "\n")
			.replace(/\n{3,}/g, "\n\n")
			.replace(/^\n+|\n+$/g, "");
	}

	function extractText(node: Node, out: string[]): void
	{
		if (node.nodeType === 3) {	// text node
			out.push(node.nodeValue || "");
			return;
		}
		if (node.nodeType !== 1) return;	// element nodes only from here on
		const element = node as Element;
		if (element.tagName === "BR") {
			out.push("\n");
			return;
		}
		const isBlock = BLOCK_TAGS[element.tagName] === true;
		if (isBlock) out.push("\n");
		for (let child = element.firstChild; child; child = child.nextSibling) {
			extractText(child, out);
		}
		if (isBlock) out.push("\n");
	}

	function collectLiveElements(range: Range, root: Node): Element[]
	{
		const elements: Element[] = [];
		if (!root || (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11)) return elements;
		const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
			acceptNode(node: Node): number {
				try {
					return range.intersectsNode(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
				} catch (e) {
					return NodeFilter.FILTER_REJECT;
				}
			}
		} as any);
		let node = walker.nextNode();
		while (node) {
			if (node !== root) elements.push(node as Element);
			node = walker.nextNode();
		}
		return elements;
	}

	function applyInlineStyle(live: Element, clone: Element): void
	{
		let computed: CSSStyleDeclaration;
		try {
			computed = window.getComputedStyle(live);
		} catch (e) {
			return;
		}
		if (!computed) return;
		const style = (clone as HTMLElement).style;
		for (const property of STYLE_PROPERTIES) {
			let value = computed.getPropertyValue(property);
			if (!value) continue;
			if (property === "background-color" && (value === "rgba(0, 0, 0, 0)" || value === "transparent")) continue;
			if (property === "text-decoration-line" && value === "none") continue;
			if (property === "font-family" && value.length > 300) value = value.slice(0, 300);
			// Strip characters that could break out of the declaration list.
			value = value.replace(/[;{}<>]/g, "");
			// Use CSSOM so strict page CSPs (style-src without unsafe-inline) do not reject the attribute.
			try { style.setProperty(property, value); } catch (e) { /* ignore unsupported property */ }
		}
		clone.setAttribute("data-sp-styled", "1");
	}

	function sanitizeCloneElement(clone: Element): void
	{
		const tag = clone.tagName;
		const keep: { [name: string]: boolean } = {};
		if (tag === "A") { keep.href = true; keep.title = true; }
		else if (tag === "IMG") { keep.src = true; keep.alt = true; keep.width = true; keep.height = true; }
		else if (tag === "TD" || tag === "TH") { keep.colspan = true; keep.rowspan = true; }

		// Keep the style attribute only when applyInlineStyle produced it from our whitelist.
		const hasGeneratedStyle = clone.hasAttribute("data-sp-styled");
		if (hasGeneratedStyle) keep.style = true;

		const attributeNames: string[] = [];
		for (let i = 0; i < clone.attributes.length; i++) attributeNames.push(clone.attributes[i].name);
		for (const attributeName of attributeNames) {
			if (attributeName === "data-sp-styled") { clone.removeAttribute(attributeName); continue; }
			if (!keep[attributeName.toLowerCase()]) clone.removeAttribute(attributeName);
		}

		if (clone.hasAttribute("href")) {
			const href = clone.getAttribute("href") || "";
			if (href.charAt(0) === "#") {
				// keep in-page anchors as-is
			} else {
				try {
					const absolute = new URL(href, document.baseURI).href;
					if (/^(https?:|mailto:)/i.test(absolute)) clone.setAttribute("href", absolute);
					else clone.removeAttribute("href");
				} catch (e) {
					clone.removeAttribute("href");
				}
			}
		}

		if (clone.hasAttribute("src")) {
			const src = clone.getAttribute("src") || "";
			if (/^data:image\//i.test(src)) {
				// keep embedded images
			} else {
				try {
					const absolute = new URL(src, document.baseURI).href;
					if (/^https?:/i.test(absolute)) clone.setAttribute("src", absolute);
					else clone.removeAttribute("src");
				} catch (e) {
					clone.removeAttribute("src");
				}
			}
		}
	}

	function serializeRange(range: Range): { html: string; text: string } | null
	{
		const fragment = range.cloneContents();
		const container = document.createElement("div");
		container.appendChild(fragment);

		const liveRoot = range.commonAncestorContainer.nodeType === 1
			? range.commonAncestorContainer
			: (range.commonAncestorContainer.parentElement || document.body || document.documentElement);
		const liveElements = collectLiveElements(range, liveRoot);
		const cloneElements = Array.from(container.querySelectorAll("*")) as Element[];

		// Style elements by pairing live and cloned elements in document order.
		const pairCount = Math.min(liveElements.length, cloneElements.length);
		if (liveElements.length === cloneElements.length) {
			for (let i = 0; i < pairCount; i++) {
				if (liveElements[i].tagName !== cloneElements[i].tagName) continue;
				applyInlineStyle(liveElements[i], cloneElements[i]);
			}
		} else {
			// Boundary elements can disagree when a range starts/ends in the middle of text.
			// Fall back to styling only pairs whose tag names match, in order.
			let liveIndex = 0;
			for (const cloneElement of cloneElements) {
				while (liveIndex < liveElements.length && liveElements[liveIndex].tagName !== cloneElement.tagName) liveIndex++;
				if (liveIndex >= liveElements.length) break;
				applyInlineStyle(liveElements[liveIndex], cloneElement);
				liveIndex++;
			}
		}

		for (const cloneElement of cloneElements) {
			if (DROP_TAGS[cloneElement.tagName]) {
				if (cloneElement.parentNode) cloneElement.parentNode.removeChild(cloneElement);
				continue;
			}
			sanitizeCloneElement(cloneElement);
		}

		const textParts: string[] = [];
		extractText(container, textParts);
		const text = normalizeText(textParts.join(""));
		if (!text) return null;

		const html = container.innerHTML;
		return { html, text };
	}

	function getSelectedEditableText(): string
	{
		const active = document.activeElement;
		if (active instanceof HTMLTextAreaElement) {
			return active.value.substring(active.selectionStart, active.selectionEnd);
		}
		if (active instanceof HTMLInputElement && active.type !== "password") {
			return active.value.substring(active.selectionStart ?? 0, active.selectionEnd ?? 0);
		}
		return "";
	}

	export function serializeSelection(): SerializedSelection
	{
		const htmlParts: string[] = [];
		const textParts: string[] = [];
		const selection = window.getSelection();

		if (selection && selection.rangeCount > 0) {
			for (let i = 0; i < selection.rangeCount; i++) {
				const range = selection.getRangeAt(i);
				if (range.collapsed) continue;
				const serializedRange = serializeRange(range);
				if (!serializedRange) continue;
				textParts.push(serializedRange.text);
				htmlParts.push(/<[a-z][\s\S]*>/i.test(serializedRange.html)
					? serializedRange.html
					: "<div>" + serializedRange.html + "</div>");
			}
		}

		let text = textParts.join("\n\n");
		let html = htmlParts.join("<br>");

		if (!text) {
			const editableText = getSelectedEditableText();
			if (editableText) {
				text = editableText;
				html = "<div style=\"white-space: pre-wrap;\">" + escapeHtml(editableText) + "</div>";
			}
		}

		return { html, text, hasRichContent: /<[a-z][\s\S]*>/i.test(html) };
	}

	function legacyCopy(serialized: SerializedSelection, wantHtml: boolean): boolean
	{
		if (wantHtml) {
			// Same legacy path SSS used before: lets the browser copy the current selection.
			try {
				if (document.execCommand("copy")) return true;
			} catch (e) { /* fall through to plain text */ }
		}
		const listener = (e: ClipboardEvent) => {
			if (e.clipboardData) {
				e.clipboardData.setData("text/plain", serialized.text);
				e.preventDefault();
			}
		};
		document.addEventListener("copy", listener);
		try {
			document.execCommand("copy");
		} catch (e) { /* ignore */ }
		document.removeEventListener("copy", listener);
		return true;
	}

	async function writeToClipboard(serialized: SerializedSelection, wantHtml: boolean): Promise<boolean>
	{
		const clipboard = navigator.clipboard as any;
		if (wantHtml && serialized.html) {
			const ClipboardItemCtor = (window as any).ClipboardItem;
			if (ClipboardItemCtor && clipboard && typeof clipboard.write === "function") {
				try {
					const item = new ClipboardItemCtor({
						"text/html": new Blob([serialized.html], { type: "text/html" }),
						"text/plain": new Blob([serialized.text], { type: "text/plain" })
					});
					await clipboard.write([item]);
					return true;
				} catch (error) {
					console.warn("Snapopup Search: rich clipboard write failed, trying fallbacks", error);
				}
			}
			// Preserve the old behavior as the first fallback for rich copy.
			try {
				if (document.execCommand("copy")) return true;
			} catch (e) { /* ignore */ }
		}
		if (clipboard && typeof clipboard.writeText === "function") {
			try {
				await clipboard.writeText(serialized.text);
				return true;
			} catch (error) {
				console.warn("Snapopup Search: clipboard writeText failed, trying legacy copy", error);
			}
		}
		return legacyCopy(serialized, false);
	}

	export function copySelection(options?: CopyOptions): Promise<boolean>
	{
		const wantHtml = !options || options.html !== false;
		const serialized = serializeSelection();
		if (!serialized.text) return Promise.resolve(false);
		return writeToClipboard(serialized, wantHtml);
	}

	/* ------------------------------------------------------------------ */
	/* Copy unlock for pages that disable text selection (developer option) */
	/* ------------------------------------------------------------------ */

	let unlockEnabled = false;
	let unlockSheet: any = null;
	let unlockStyleElement: HTMLStyleElement = null;

	function isEditableTarget(target: EventTarget): boolean
	{
		const element = (target instanceof Element ? target : document.activeElement) as Element;
		if (!element || !(element instanceof Element)) return false;
		if (element.tagName === "INPUT" || element.tagName === "TEXTAREA" || element.tagName === "SELECT") return true;
		if ((element as HTMLElement).isContentEditable) return true;
		return false;
	}

	function onUnlockKeyDown(ev: KeyboardEvent): void
	{
		if (!unlockEnabled || !ev.isTrusted) return;
		if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
		if ((ev.key || "").toLowerCase() !== "c") return;
		if (isEditableTarget(ev.target)) return;	// inputs keep their native behavior
		const selection = window.getSelection();
		if (!selection || selection.rangeCount === 0 || selection.isCollapsed || !selection.toString()) return;
		ev.preventDefault();
		ev.stopImmediatePropagation();
		copySelection({ html: true });
	}

	function onUnlockSelectStart(ev: Event): void
	{
		if (!unlockEnabled || !ev.isTrusted) return;
		// Don't let page-level listeners cancel the selection; do NOT prevent default ourselves.
		ev.stopPropagation();
	}

	const UNLOCK_CSS = "html, body, body *:not(script):not(style):not(noscript) {" +
		" -webkit-user-select: text !important;" +
		" -moz-user-select: text !important;" +
		" -ms-user-select: text !important;" +
		" user-select: text !important;" +
		" -webkit-touch-callout: default !important;" +
		" }";

	function injectUnlockStyles(): void
	{
		try {
			const sheetCtor = (window as any).CSSStyleSheet;
			const doc = document as any;
			if (sheetCtor && typeof sheetCtor.prototype.replaceSync === "function" && "adoptedStyleSheets" in doc) {
				const sheet = new sheetCtor();
				sheet.replaceSync(UNLOCK_CSS);
				unlockSheet = sheet;
				doc.adoptedStyleSheets = doc.adoptedStyleSheets.concat([sheet]);
				return;
			}
		} catch (e) { /* fall through to a style element */ }

		const styleElement = document.createElement("style");
		styleElement.textContent = UNLOCK_CSS;
		(document.head || document.documentElement).appendChild(styleElement);
		unlockStyleElement = styleElement;
	}

	export function enableSelectionUnlock(): void
	{
		if (unlockEnabled) return;
		unlockEnabled = true;
		injectUnlockStyles();
		// window capture listeners are registered late (document_idle), but still run before
		// listeners attached to document/body/elements, which is where most sites block selection.
		window.addEventListener("keydown", onUnlockKeyDown, true);
		window.addEventListener("selectstart", onUnlockSelectStart, true);
	}

	export function disableSelectionUnlock(): void
	{
		if (!unlockEnabled) return;
		unlockEnabled = false;
		window.removeEventListener("keydown", onUnlockKeyDown, true);
		window.removeEventListener("selectstart", onUnlockSelectStart, true);
		const doc = document as any;
		if (unlockSheet && "adoptedStyleSheets" in doc) {
			doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((sheet: any) => sheet !== unlockSheet);
			unlockSheet = null;
		}
		if (unlockStyleElement && unlockStyleElement.parentNode) {
			unlockStyleElement.parentNode.removeChild(unlockStyleElement);
			unlockStyleElement = null;
		}
	}

	export function isSelectionUnlockEnabled(): boolean
	{
		return unlockEnabled;
	}
}
