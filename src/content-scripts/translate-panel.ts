/*

Snapopup Search - inline translation panel.

Rendered inside a closed shadow root on the current page so the visited site's CSS cannot
leak in. Styles are injected through CSSOM from an extension stylesheet so strict page CSPs
(style-src without unsafe-inline) keep working.

*/

namespace TranslatePanel
{
	const VIEWPORT_MARGIN = 8;

	function tr(text: string): string
	{
		return typeof I18n !== "undefined" ? I18n.t(text) : text;
	}

	const PANEL_CSS = `
		:host {
			all: initial !important;
		}

		.tp-root {
			color-scheme: light;
			--tp-surface-solid: #f7f8ff;
			--tp-surface: rgba(247, 248, 255, 0.78);
			--tp-border: rgba(255, 255, 255, 0.55);
			--tp-on-surface: #1b1b1f;
			--tp-on-surface-variant: #52555f;
			--tp-outline: rgba(27, 27, 31, 0.12);
			--tp-primary: #4457a5;
			--tp-primary-container: rgba(68, 87, 165, 0.12);
			--tp-card: rgba(255, 255, 255, 0.52);
			--tp-shadow: 0 12px 32px rgba(15, 18, 30, 0.24), 0 2px 8px rgba(15, 18, 30, 0.14);
			position: fixed;
			z-index: 2147483647;
			box-sizing: border-box;
			width: min(440px, calc(100vw - 16px));
			max-height: min(74vh, 620px);
			display: flex;
			flex-direction: column;
			overflow: hidden;
			font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif;
			font-size: 13px;
			line-height: 18px;
			color: var(--tp-on-surface);
			background: var(--tp-surface-solid);
			border-radius: 24px;
			border: 1px solid var(--tp-border);
			box-shadow: var(--tp-shadow);
			text-align: left;
			direction: ltr;
		}

		@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
			.tp-root {
				background: var(--tp-surface);
				-webkit-backdrop-filter: blur(24px) saturate(1.7);
				backdrop-filter: blur(24px) saturate(1.7);
			}
		}

		.tp-root * {
			box-sizing: border-box;
		}

		.tp-header {
			display: flex;
			align-items: center;
			gap: 8px;
			padding: 14px 14px 4px 18px;
		}

		.tp-brand {
			flex: 1;
			display: flex;
			align-items: center;
			gap: 8px;
			min-width: 0;
			font-weight: 600;
			font-size: 14px;
			letter-spacing: 0.1px;
		}

		.tp-mark {
			width: 22px;
			height: 22px;
			border-radius: 8px;
			background: linear-gradient(135deg, #4457a5, #7c6ff0);
			color: #fff;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			font-size: 13px;
			font-weight: 700;
			flex: none;
		}

		.tp-engine {
			font-weight: 500;
			font-size: 12px;
			color: var(--tp-primary);
			background: var(--tp-primary-container);
			border-radius: 999px;
			padding: 2px 8px;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
			max-width: 210px;
		}

		.tp-close {
			flex: none;
			width: 32px;
			height: 32px;
			border: none;
			border-radius: 50%;
			background: transparent;
			color: var(--tp-on-surface-variant);
			font-size: 18px;
			line-height: 32px;
			cursor: pointer;
			padding: 0;
		}

		.tp-close:hover {
			background: var(--tp-outline);
		}

		.tp-body {
			flex: 1;
			min-height: 0;
			overflow-y: auto;
			padding: 6px 18px 10px;
			display: flex;
			flex-direction: column;
			gap: 8px;
		}

		.tp-section {
			display: flex;
			flex-direction: column;
			gap: 4px;
			min-width: 0;
		}

		.tp-section-head {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 8px;
		}

		.tp-label {
			font-size: 11px;
			font-weight: 700;
			letter-spacing: 0.4px;
			text-transform: uppercase;
			color: var(--tp-on-surface-variant);
		}

		.tp-meta {
			font-size: 11px;
			color: var(--tp-on-surface-variant);
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}

		.tp-source-card,
		.tp-result-card {
			border-radius: 16px;
			padding: 10px 12px;
			background: var(--tp-card);
			border: 1px solid var(--tp-outline);
		}

		.tp-source {
			font-size: 12px;
			line-height: 18px;
			color: var(--tp-on-surface-variant);
			white-space: pre-wrap;
			word-break: break-word;
			max-height: 86px;
			overflow-y: auto;
			user-select: text;
			-webkit-user-select: text;
		}

		.tp-divider {
			display: flex;
			align-items: center;
			justify-content: center;
			height: 14px;
			color: var(--tp-on-surface-variant);
			opacity: 0.7;
		}

		.tp-divider::before,
		.tp-divider::after {
			content: "";
			flex: 1;
			height: 1px;
			background: var(--tp-outline);
		}

		.tp-divider span {
			padding: 0 8px;
			font-size: 12px;
			line-height: 14px;
		}

		.tp-result-card {
			min-height: 64px;
			max-height: 260px;
			overflow-y: auto;
		}

		.tp-result {
			font-size: 14px;
			line-height: 21px;
			color: var(--tp-on-surface);
			white-space: pre-wrap;
			word-break: break-word;
			user-select: text;
			-webkit-user-select: text;
		}

		.tp-state {
			padding: 12px 4px;
			text-align: center;
			color: var(--tp-on-surface-variant);
			font-size: 12px;
			line-height: 18px;
		}

		.tp-state strong {
			display: block;
			color: var(--tp-on-surface);
			font-size: 13px;
			margin-bottom: 4px;
		}

		.tp-skeleton {
			display: flex;
			flex-direction: column;
			gap: 8px;
			padding: 4px 0 2px;
		}

		.tp-skel-line {
			height: 11px;
			border-radius: 999px;
			background: var(--tp-outline);
			animation: tp-pulse 1.2s ease-in-out infinite;
		}

		.tp-skel-line.short {
			width: 58%;
			animation-delay: 120ms;
		}

		.tp-loading-label {
			font-size: 12px;
			color: var(--tp-on-surface-variant);
			padding-top: 2px;
		}

		@keyframes tp-pulse {
			0%, 100% { opacity: 0.45; }
			50% { opacity: 0.95; }
		}

		.tp-footer {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 10px;
			padding: 10px 16px 12px 18px;
			border-top: 1px solid var(--tp-outline);
			font-size: 11px;
		}

		.tp-actions {
			display: flex;
			align-items: center;
			gap: 8px;
			min-width: 0;
		}

		.tp-copy,
		.tp-open {
			border: none;
			border-radius: 999px;
			padding: 6px 11px;
			font-family: inherit;
			font-size: 12px;
			font-weight: 600;
			line-height: 16px;
			cursor: pointer;
			text-decoration: none;
			white-space: nowrap;
		}

		.tp-copy {
			background: var(--tp-primary-container);
			color: var(--tp-primary);
		}

		.tp-copy:hover {
			background: rgba(68, 87, 165, 0.2);
		}

		.tp-copy:disabled {
			opacity: 0.45;
			cursor: default;
		}

		.tp-open {
			background: transparent;
			color: var(--tp-primary);
			padding-left: 4px;
			padding-right: 4px;
		}

		.tp-open:hover {
			text-decoration: underline;
		}

		.tp-hint {
			color: var(--tp-on-surface-variant);
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}

		.tp-root.tp-force-light {
			--tp-surface-solid: #f7f8ff;
			--tp-surface: rgba(247, 248, 255, 0.78);
			--tp-border: rgba(255, 255, 255, 0.55);
			--tp-on-surface: #1b1b1f;
			--tp-on-surface-variant: #52555f;
			--tp-outline: rgba(27, 27, 31, 0.12);
			--tp-primary: #4457a5;
			--tp-primary-container: rgba(68, 87, 165, 0.12);
			--tp-card: rgba(255, 255, 255, 0.52);
			--tp-shadow: 0 12px 32px rgba(15, 18, 30, 0.24), 0 2px 8px rgba(15, 18, 30, 0.14);
			color-scheme: light;
		}

		/* Open/close animation: expands from the selection with a fast-out curve (easings.net easeOutQuint). */
		.tp-root {
			transform-origin: top left;
			opacity: 0;
			transform: translateY(-6px) scale(0.94);
			transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
		}

		.tp-root.tp-shown {
			opacity: 1;
			transform: translateY(0) scale(1);
		}

		.tp-root.tp-closing {
			opacity: 0;
			transform: translateY(-4px) scale(0.96);
			pointer-events: none;
			transition-duration: 130ms;
		}

		@media (prefers-reduced-motion: reduce) {
			.tp-skel-line { animation: none; }
			.tp-root, .tp-root.tp-shown, .tp-root.tp-closing {
				transition: none;
				transform: none;
			}
			.tp-root, .tp-root.tp-shown { opacity: 1; }
			.tp-root.tp-closing { opacity: 0; }
		}

		@media (prefers-color-scheme: dark) {
			.tp-root:not(.tp-force-light) {
				color-scheme: dark;
				--tp-surface-solid: #1f2128;
				--tp-surface: rgba(31, 33, 40, 0.78);
				--tp-border: rgba(255, 255, 255, 0.12);
				--tp-on-surface: #e6e8f0;
				--tp-on-surface-variant: #b4b8c6;
				--tp-outline: rgba(230, 232, 240, 0.12);
				--tp-primary: #b8c4ff;
				--tp-primary-container: rgba(184, 196, 255, 0.16);
				--tp-card: rgba(255, 255, 255, 0.05);
				--tp-shadow: 0 14px 36px rgba(0, 0, 0, 0.5), 0 2px 8px rgba(0, 0, 0, 0.35);
			}
		}

		.tp-root.tp-force-dark {
			color-scheme: dark;
			--tp-surface-solid: #1f2128;
			--tp-surface: rgba(31, 33, 40, 0.78);
			--tp-border: rgba(255, 255, 255, 0.12);
			--tp-on-surface: #e6e8f0;
			--tp-on-surface-variant: #b4b8c6;
			--tp-outline: rgba(230, 232, 240, 0.12);
			--tp-primary: #b8c4ff;
			--tp-primary-container: rgba(184, 196, 255, 0.16);
			--tp-card: rgba(255, 255, 255, 0.05);
			--tp-shadow: 0 14px 36px rgba(0, 0, 0, 0.5), 0 2px 8px rgba(0, 0, 0, 0.35);
		}
	`;

	interface TranslatePanelState
	{
		host: HTMLDivElement;
		shadow: ShadowRoot;
		root: HTMLDivElement;
		engineBadge: HTMLSpanElement;
		sourceText: HTMLDivElement;
		translationMeta: HTMLSpanElement;
		resultCard: HTMLDivElement;
		copyButton: HTMLButtonElement;
		openLink: HTMLAnchorElement;
		styleLink: HTMLLinkElement;
		stylesApplied: boolean;
		appliedSheet: CSSStyleSheet | null;
		visible: boolean;
		translation: string;
		copyResetTimer: number | null;
		closeTimer: number | null;
	}

	let state: TranslatePanelState = null;
	let listenersInstalled = false;

	function createPanel(): TranslatePanelState
	{
		const host = document.createElement("div");
		host.setAttribute("data-snapopup-translate-panel", "true");
		host.style.setProperty("all", "initial", "important");
		host.style.setProperty("position", "fixed", "important");
		host.style.setProperty("top", "0", "important");
		host.style.setProperty("left", "0", "important");
		host.style.setProperty("width", "0", "important");
		host.style.setProperty("height", "0", "important");
		host.style.setProperty("z-index", "2147483647", "important");

		const shadow = host.attachShadow({ mode: "closed" });

		const styleLink = document.createElement("link");
		styleLink.rel = "stylesheet";
		styleLink.href = browser.runtime.getURL("/content-scripts/translate-panel.css");
		shadow.appendChild(styleLink);

		const root = document.createElement("div");
		root.className = "tp-root";
		root.setAttribute("role", "dialog");
		root.setAttribute("aria-label", "Snapopup Translate");
		shadow.appendChild(root);

		const header = document.createElement("div");
		header.className = "tp-header";
		root.appendChild(header);

		const brand = document.createElement("div");
		brand.className = "tp-brand";
		header.appendChild(brand);

		const mark = document.createElement("span");
		mark.className = "tp-mark";
		mark.textContent = "S";
		brand.appendChild(mark);

		const brandName = document.createElement("span");
		brandName.textContent = "Snapopup";
		brand.appendChild(brandName);

		const engineBadge = document.createElement("span");
		engineBadge.className = "tp-engine";
		brand.appendChild(engineBadge);

		const closeButton = document.createElement("button");
		closeButton.type = "button";
		closeButton.className = "tp-close";
		closeButton.title = "Close (Esc)";
		closeButton.setAttribute("aria-label", "Close");
		closeButton.textContent = "×";
		closeButton.addEventListener("click", closeByUser);
		header.appendChild(closeButton);

		const body = document.createElement("div");
		body.className = "tp-body";
		root.appendChild(body);

		const sourceSection = document.createElement("div");
		sourceSection.className = "tp-section";
		body.appendChild(sourceSection);

		const sourceHead = document.createElement("div");
		sourceHead.className = "tp-section-head";
		sourceSection.appendChild(sourceHead);

		const sourceLabel = document.createElement("span");
		sourceLabel.className = "tp-label";
		sourceLabel.textContent = "Original";
		sourceHead.appendChild(sourceLabel);

		const sourceMeta = document.createElement("span");
		sourceMeta.className = "tp-meta";
		sourceMeta.textContent = "auto";
		sourceHead.appendChild(sourceMeta);

		const sourceCard = document.createElement("div");
		sourceCard.className = "tp-source-card";
		sourceSection.appendChild(sourceCard);

		const sourceText = document.createElement("div");
		sourceText.className = "tp-source";
		sourceCard.appendChild(sourceText);

		const divider = document.createElement("div");
		divider.className = "tp-divider";
		const dividerGlyph = document.createElement("span");
		dividerGlyph.textContent = "↓";
		divider.appendChild(dividerGlyph);
		body.appendChild(divider);

		const resultSection = document.createElement("div");
		resultSection.className = "tp-section";
		body.appendChild(resultSection);

		const resultHead = document.createElement("div");
		resultHead.className = "tp-section-head";
		resultSection.appendChild(resultHead);

		const resultLabel = document.createElement("span");
		resultLabel.className = "tp-label";
		resultLabel.textContent = "Translation";
		resultHead.appendChild(resultLabel);

		const translationMeta = document.createElement("span");
		translationMeta.className = "tp-meta";
		resultHead.appendChild(translationMeta);

		const resultCard = document.createElement("div");
		resultCard.className = "tp-result-card";
		resultCard.setAttribute("aria-live", "polite");
		resultSection.appendChild(resultCard);

		const footer = document.createElement("div");
		footer.className = "tp-footer";
		root.appendChild(footer);

		const actions = document.createElement("div");
		actions.className = "tp-actions";
		footer.appendChild(actions);

		const copyButton = document.createElement("button");
		copyButton.type = "button";
		copyButton.className = "tp-copy";
		copyButton.textContent = "Copy";
		copyButton.disabled = true;
		actions.appendChild(copyButton);

		const openLink = document.createElement("a");
		openLink.className = "tp-open";
		openLink.target = "_blank";
		openLink.rel = "noopener noreferrer";
		openLink.textContent = "Open in provider ↗";
		actions.appendChild(openLink);

		const hint = document.createElement("span");
		hint.className = "tp-hint";
		hint.textContent = "Esc close";
		footer.appendChild(hint);

		const panelState: TranslatePanelState = {
			host, shadow, root, engineBadge, sourceText, translationMeta, resultCard,
			copyButton, openLink, styleLink, stylesApplied: false, appliedSheet: null,
			visible: false, translation: "", copyResetTimer: null, closeTimer: null
		};

		copyButton.addEventListener("click", () => copyTranslation(panelState));

		if (typeof I18n !== "undefined") I18n.translateDocument(root);

		// The browser can recreate the <link>'s CSSStyleSheet when its host moves between documents or
		// the stylesheet is re-fetched, so reset the flag and re-inject our CSSOM rules on every load.
		styleLink.addEventListener("load", () => {
			panelState.stylesApplied = false;
			panelState.appliedSheet = null;
			applyStyles(panelState);
		});
		styleLink.addEventListener("error", () => console.warn("Snapopup Search: could not load translate panel stylesheet"));

		return panelState;
	}

	function applyStyles(panelState: TranslatePanelState): void
	{
		const sheet = panelState.styleLink.sheet as CSSStyleSheet | null;
		if (!sheet) {
			panelState.stylesApplied = false;
			panelState.appliedSheet = null;
			return;
		}
		if (panelState.stylesApplied && panelState.appliedSheet === sheet) return;
		try {
			sheet.insertRule(`@media all { ${PANEL_CSS} }`, sheet.cssRules.length);
			panelState.stylesApplied = true;
			panelState.appliedSheet = sheet;
		} catch (error) {
			console.warn("Snapopup Search: could not apply translate panel styles", error);
		}
	}

	function safeHttpUrl(value: string): string
	{
		try {
			const url = new URL(value);
			if (url.protocol === "http:" || url.protocol === "https:") return url.href;
		} catch (e) { /* ignore */ }
		return "";
	}

	function getAnchorRect(): { left: number; right: number; top: number; bottom: number }
	{
		try {
			const selection = window.getSelection();
			if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
				const rect = selection.getRangeAt(0).getBoundingClientRect();
				if (rect && (rect.width > 0 || rect.height > 0)) {
					return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
				}
			}
		} catch (e) { /* ignore */ }
		const vw = document.documentElement.clientWidth || window.innerWidth;
		return { left: vw * 0.5, right: vw * 0.5, top: 96, bottom: 96 };
	}

	function positionPanel(panelState: TranslatePanelState): void
	{
		if (!panelState.visible) return;
		const vw = document.documentElement.clientWidth || window.innerWidth;
		const vh = window.innerHeight;
		const width = panelState.root.offsetWidth || Math.min(440, vw - 16);
		const height = panelState.root.offsetHeight || 260;
		const anchor = getAnchorRect();

		let left = anchor.left;
		if (left + width + VIEWPORT_MARGIN > vw) left = vw - width - VIEWPORT_MARGIN;
		if (left < VIEWPORT_MARGIN) left = VIEWPORT_MARGIN;

		let top = anchor.bottom + 10;
		if (top + height + VIEWPORT_MARGIN > vh) top = anchor.top - height - 10;
		if (top < VIEWPORT_MARGIN) top = Math.max(VIEWPORT_MARGIN, Math.min(vh - height - VIEWPORT_MARGIN, anchor.bottom + 10));
		if (top + height + VIEWPORT_MARGIN > vh) top = Math.max(VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN);

		panelState.root.style.setProperty("left", Math.round(left) + "px");
		panelState.root.style.setProperty("top", Math.round(top) + "px");
	}

	function setCopyEnabled(panelState: TranslatePanelState, enabled: boolean): void
	{
		panelState.copyButton.disabled = !enabled;
		if (!enabled) {
			panelState.translation = "";
			panelState.copyButton.textContent = tr("Copy");
		}
	}

	function renderLoading(panelState: TranslatePanelState, providerName: string, targetLanguage: string): void
	{
		panelState.resultCard.textContent = "";
		const wrapper = document.createElement("div");
		wrapper.className = "tp-skeleton";
		for (let i = 0; i < 3; i++) {
			const line = document.createElement("div");
			line.className = "tp-skel-line" + (i === 2 ? " short" : "");
			wrapper.appendChild(line);
		}
		const label = document.createElement("div");
		label.className = "tp-loading-label";
		const zh = typeof I18n !== "undefined" && I18n.isZh();
		label.textContent = (zh ? "正在使用 " : "Translating with ") + (providerName || (zh ? "翻译引擎" : "the translation engine")) + " → " + (targetLanguage || "") + "…";
		wrapper.appendChild(label);
		panelState.resultCard.appendChild(wrapper);
	}

	function renderMessage(panelState: TranslatePanelState, title: string, detail: string): void
	{
		panelState.resultCard.textContent = "";
		const stateBox = document.createElement("div");
		stateBox.className = "tp-state";
		const heading = document.createElement("strong");
		heading.textContent = title;
		stateBox.appendChild(heading);
		if (detail) {
			const detailNode = document.createElement("span");
			detailNode.textContent = detail;
			stateBox.appendChild(detailNode);
		}
		panelState.resultCard.appendChild(stateBox);
	}

	function renderTranslation(panelState: TranslatePanelState, translation: string): void
	{
		panelState.resultCard.textContent = "";
		const text = document.createElement("div");
		text.className = "tp-result";
		text.textContent = translation;
		panelState.resultCard.appendChild(text);
		panelState.translation = translation;
	}

	async function copyTranslation(panelState: TranslatePanelState): Promise<void>
	{
		if (!panelState.translation) return;
		let copied = false;
		try {
			if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
				await navigator.clipboard.writeText(panelState.translation);
				copied = true;
			}
		} catch (e) { /* fall through to execCommand */ }
		if (!copied) {
			try {
				const textarea = document.createElement("textarea");
				textarea.value = panelState.translation;
				textarea.style.setProperty("position", "fixed", "important");
				textarea.style.setProperty("opacity", "0", "important");
				document.body.appendChild(textarea);
				textarea.select();
				copied = document.execCommand("copy");
				textarea.remove();
			} catch (e) { copied = false; }
		}
		if (!copied) return;
		panelState.copyButton.textContent = tr("Copied");
		if (panelState.copyResetTimer !== null) clearTimeout(panelState.copyResetTimer);
		panelState.copyResetTimer = window.setTimeout(() => {
			panelState.copyResetTimer = null;
			panelState.copyButton.textContent = tr("Copy");
		}, 1400);
	}

	function closeByUser(): void
	{
		if (!state || !state.visible) return;
		hide();
		try {
			window.dispatchEvent(new CustomEvent("sss-panel-closed", { detail: { panel: "translate" } }));
		} catch (error) { /* ignore */ }
	}

	function handleOutsidePointer(ev: Event): void
	{
		if (!state || !state.visible) return;
		const path = typeof (ev as any).composedPath === "function" ? (ev as any).composedPath() : [];
		if (path.indexOf(state.host) >= 0 || ev.target === state.host) return;
		closeByUser();
	}

	function handleKeyDown(ev: KeyboardEvent): void
	{
		if (!state || !state.visible || !ev.isTrusted) return;
		if (ev.key === "Escape") {
			ev.preventDefault();
			ev.stopPropagation();
			closeByUser();
		}
	}

	function handleResize(): void
	{
		if (state && state.visible) positionPanel(state);
	}

	function ensureListeners(): void
	{
		if (listenersInstalled) return;
		listenersInstalled = true;
		document.addEventListener("mousedown", handleOutsidePointer, true);
		document.addEventListener("keydown", handleKeyDown, true);
		window.addEventListener("resize", handleResize);
	}

	function removeListeners(): void
	{
		if (!listenersInstalled) return;
		listenersInstalled = false;
		document.removeEventListener("mousedown", handleOutsidePointer, true);
		document.removeEventListener("keydown", handleKeyDown, true);
		window.removeEventListener("resize", handleResize);
	}

	function clearPanelContent(panelState: TranslatePanelState): void
	{
		panelState.engineBadge.textContent = "";
		panelState.engineBadge.title = "";
		panelState.sourceText.textContent = "";
		panelState.translationMeta.textContent = "";
		panelState.resultCard.textContent = "";
		panelState.openLink.removeAttribute("href");
		panelState.openLink.style.display = "none";
		panelState.translation = "";
		panelState.copyButton.disabled = true;
	}

	export function dispose(): void
	{
		removeListeners();
		if (!state) return;
		if (state.closeTimer !== null) {
			clearTimeout(state.closeTimer);
			state.closeTimer = null;
		}
		if (state.copyResetTimer !== null) {
			clearTimeout(state.copyResetTimer);
			state.copyResetTimer = null;
		}
		clearPanelContent(state);
		if (state.host.parentNode) state.host.parentNode.removeChild(state.host);
		state = null;
	}

	export function show(payload: TranslateAPI.TranslatePayload & { darkMode?: string }): void
	{
		if (!payload || typeof payload.text !== "string") return;
		if (!state) {
			state = createPanel();
		}
		if (!state.host.parentNode) {
			document.documentElement.appendChild(state.host);
			state.stylesApplied = false;
			state.appliedSheet = null;
		}
		ensureListeners();

		const opening = !state.visible;
		state.visible = true;
		state.host.setAttribute("data-open", "true");

		if (state.closeTimer !== null) {
			clearTimeout(state.closeTimer);
			state.closeTimer = null;
		}
		state.root.classList.remove("tp-closing", "tp-force-light", "tp-force-dark");
		if (payload.darkMode === "off") state.root.classList.add("tp-force-light");
		else if (payload.darkMode === "on") state.root.classList.add("tp-force-dark");
		state.root.style.removeProperty("display");

		applyStyles(state);

		const provider = payload.provider || { id: "google", name: "Google Translate", targetLanguage: "zh-CN", openUrl: "" };
		const providerName = tr(provider.name || "Translation");
		const targetLanguage = tr(provider.targetLanguage || "");
		state.engineBadge.textContent = providerName;
		state.engineBadge.title = providerName + (targetLanguage ? " → " + targetLanguage : "");
		state.sourceText.textContent = payload.text;
		state.translationMeta.textContent = "→ " + targetLanguage;

		const openUrl = safeHttpUrl(provider.openUrl || "");
		if (openUrl) {
			state.openLink.href = openUrl;
			state.openLink.style.display = "";
		} else {
			state.openLink.removeAttribute("href");
			state.openLink.style.display = "none";
		}

		if (payload.loading) {
			setCopyEnabled(state, false);
			renderLoading(state, providerName, targetLanguage);
		} else if (payload.error) {
			setCopyEnabled(state, false);
			renderMessage(state, tr("Couldn’t translate"), payload.error);
		} else if (!payload.translation) {
			setCopyEnabled(state, false);
			renderMessage(state, tr("No translation returned"), tr("The translation engine returned an empty result. Try another provider in settings."));
		} else {
			state.translation = payload.translation;
			state.copyButton.disabled = false;
			state.copyButton.textContent = tr("Copy");
			renderTranslation(state, payload.translation);
		}

		positionPanel(state);
		if (opening) {
			state.root.classList.remove("tp-shown");
			void state.root.offsetWidth;
			window.requestAnimationFrame(() => {
				if (!state || !state.visible) return;
				state.root.classList.add("tp-shown");
				positionPanel(state);
			});
		} else {
			window.requestAnimationFrame(() => positionPanel(state));
		}
	}

	export function hide(): void
	{
		if (!state || !state.visible) return;
		state.visible = false;
		state.host.setAttribute("data-open", "false");

		if (state.closeTimer !== null) {
			clearTimeout(state.closeTimer);
			state.closeTimer = null;
		}
		if (state.copyResetTimer !== null) {
			clearTimeout(state.copyResetTimer);
			state.copyResetTimer = null;
		}
		state.root.classList.remove("tp-shown");
		state.root.classList.add("tp-closing");
		removeListeners();

		const finalize = () => {
			if (!state || state.visible) return;
			state.closeTimer = null;
			state.root.classList.remove("tp-closing");
			// Keep the host and its stylesheet attached; only hide the panel itself (mirrors the search panel
			// crash fix: detaching the host makes the browser reload the shadow stylesheet).
			state.root.style.setProperty("display", "none");
			state.host.setAttribute("data-open", "false");
			clearPanelContent(state);
		};

		const reduceMotion = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (reduceMotion) {
			finalize();
		} else {
			state.closeTimer = window.setTimeout(finalize, 140);
		}
	}
}
