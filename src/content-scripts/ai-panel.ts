/*

Snapopup Search - inline one-shot AI panel.

Rendered inside a closed shadow root on the current page. Every request is independent: the panel
sends only the current selection and the configured prompt, keeps no conversation history, and has
no memory of earlier questions.

*/

namespace AiPanel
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

		.ai-root {
			color-scheme: light;
			--ai-surface-solid: #f6f7ff;
			--ai-surface: rgba(246, 247, 255, 0.8);
			--ai-border: rgba(255, 255, 255, 0.58);
			--ai-on-surface: #1b1b1f;
			--ai-on-surface-variant: #52555f;
			--ai-outline: rgba(27, 27, 31, 0.12);
			--ai-primary: #3b55c9;
			--ai-primary-container: rgba(59, 85, 201, 0.12);
			--ai-accent: #7c5cff;
			--ai-card: rgba(255, 255, 255, 0.55);
			--ai-code: rgba(27, 27, 31, 0.06);
			--ai-shadow: 0 12px 32px rgba(15, 18, 30, 0.24), 0 2px 8px rgba(15, 18, 30, 0.14);
			position: fixed;
			z-index: 2147483647;
			box-sizing: border-box;
			width: min(460px, calc(100vw - 16px));
			max-height: min(78vh, 660px);
			display: flex;
			flex-direction: column;
			overflow: hidden;
			font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, Roboto, "Microsoft YaHei", sans-serif;
			font-size: 13px;
			line-height: 18px;
			color: var(--ai-on-surface);
			background: var(--ai-surface-solid);
			border-radius: 24px;
			border: 1px solid var(--ai-border);
			box-shadow: var(--ai-shadow);
			text-align: left;
			direction: ltr;
		}

		@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
			.ai-root {
				background: var(--ai-surface);
				-webkit-backdrop-filter: blur(24px) saturate(1.7);
				backdrop-filter: blur(24px) saturate(1.7);
			}
		}

		.ai-root * {
			box-sizing: border-box;
		}

		.ai-header {
			display: flex;
			align-items: center;
			gap: 8px;
			padding: 14px 14px 4px 18px;
		}

		.ai-brand {
			flex: 1;
			display: flex;
			align-items: center;
			gap: 8px;
			min-width: 0;
			font-weight: 600;
			font-size: 14px;
			letter-spacing: 0.1px;
		}

		.ai-mark {
			width: 22px;
			height: 22px;
			border-radius: 8px;
			background: linear-gradient(135deg, #3b55c9, #7c5cff);
			color: #fff;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			font-size: 11px;
			font-weight: 700;
			letter-spacing: 0.2px;
			flex: none;
		}

		.ai-mode,
		.ai-engine {
			font-weight: 500;
			font-size: 12px;
			border-radius: 999px;
			padding: 2px 8px;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
			max-width: 150px;
		}

		.ai-mode {
			color: #fff;
			background: linear-gradient(135deg, #3b55c9, #6b58e8);
		}

		.ai-engine {
			color: var(--ai-primary);
			background: var(--ai-primary-container);
			max-width: 160px;
		}

		.ai-close {
			flex: none;
			width: 32px;
			height: 32px;
			border: none;
			border-radius: 50%;
			background: transparent;
			color: var(--ai-on-surface-variant);
			font-size: 18px;
			line-height: 32px;
			cursor: pointer;
			padding: 0;
		}

		.ai-close:hover {
			background: var(--ai-outline);
		}

		.ai-body {
			flex: 1;
			min-height: 0;
			overflow-y: auto;
			padding: 6px 18px 10px;
			display: flex;
			flex-direction: column;
			gap: 8px;
		}

		.ai-section {
			display: flex;
			flex-direction: column;
			gap: 4px;
			min-width: 0;
		}

		.ai-section-head {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 8px;
		}

		.ai-label {
			font-size: 11px;
			font-weight: 700;
			letter-spacing: 0.4px;
			text-transform: uppercase;
			color: var(--ai-on-surface-variant);
		}

		.ai-meta {
			font-size: 11px;
			color: var(--ai-on-surface-variant);
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}

		.ai-source-card,
		.ai-result-card {
			border-radius: 16px;
			padding: 10px 12px;
			background: var(--ai-card);
			border: 1px solid var(--ai-outline);
		}

		.ai-source {
			font-size: 12px;
			line-height: 18px;
			color: var(--ai-on-surface-variant);
			white-space: pre-wrap;
			word-break: break-word;
			max-height: 86px;
			overflow-y: auto;
			user-select: text;
			-webkit-user-select: text;
		}

		.ai-divider {
			display: flex;
			align-items: center;
			justify-content: center;
			height: 14px;
			color: var(--ai-on-surface-variant);
			opacity: 0.7;
		}

		.ai-divider::before,
		.ai-divider::after {
			content: "";
			flex: 1;
			height: 1px;
			background: var(--ai-outline);
		}

		.ai-divider span {
			padding: 0 8px;
			font-size: 12px;
			line-height: 14px;
		}

		.ai-result-card {
			min-height: 84px;
			max-height: 330px;
			overflow-y: auto;
		}

		.ai-multi-results {
			display: flex;
			flex-direction: column;
			gap: 10px;
		}

		.ai-multi-results[hidden] {
			display: none;
		}

		.ai-multi-item {
			display: flex;
			flex-direction: column;
			gap: 4px;
		}

		.ai-multi-item .ai-result-card {
			min-height: 44px;
			max-height: none;
		}

		.ai-answer {
			font-size: 13.5px;
			line-height: 21px;
			color: var(--ai-on-surface);
			word-break: break-word;
			user-select: text;
			-webkit-user-select: text;
		}

		.ai-answer .ai-p {
			margin: 0 0 8px;
			white-space: pre-wrap;
		}

		.ai-answer .ai-p:last-child {
			margin-bottom: 0;
		}

		.ai-answer .ai-h {
			font-weight: 700;
			margin: 4px 0 6px;
		}

		.ai-answer .ai-li {
			position: relative;
			padding-left: 16px;
			margin: 0 0 4px;
			white-space: pre-wrap;
		}

		.ai-answer .ai-li::before {
			content: "•";
			position: absolute;
			left: 4px;
			color: var(--ai-primary);
		}

		.ai-answer code {
			font-family: ui-monospace, SFMono-Regular, Consolas, "Courier New", monospace;
			font-size: 12px;
			background: var(--ai-code);
			border-radius: 5px;
			padding: 1px 4px;
		}

		.ai-answer pre {
			margin: 4px 0 8px;
			padding: 8px 10px;
			border-radius: 10px;
			background: var(--ai-code);
			overflow-x: auto;
			white-space: pre;
		}

		.ai-answer pre code {
			background: transparent;
			padding: 0;
		}

		.ai-state {
			padding: 12px 4px;
			text-align: center;
			color: var(--ai-on-surface-variant);
			font-size: 12px;
			line-height: 18px;
		}

		.ai-state strong {
			display: block;
			color: var(--ai-on-surface);
			font-size: 13px;
			margin-bottom: 4px;
		}

		.ai-skeleton {
			display: flex;
			flex-direction: column;
			gap: 8px;
			padding: 4px 0 2px;
		}

		.ai-skel-line {
			height: 11px;
			border-radius: 999px;
			background: var(--ai-outline);
			animation: ai-pulse 1.2s ease-in-out infinite;
		}

		.ai-skel-line.short {
			width: 58%;
			animation-delay: 120ms;
		}

		.ai-loading-label {
			font-size: 12px;
			color: var(--ai-on-surface-variant);
			padding-top: 2px;
		}

		@keyframes ai-pulse {
			0%, 100% { opacity: 0.45; }
			50% { opacity: 0.95; }
		}

		.ai-footer {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 10px;
			padding: 10px 16px 12px 18px;
			border-top: 1px solid var(--ai-outline);
			font-size: 11px;
		}

		.ai-actions {
			display: flex;
			align-items: center;
			gap: 8px;
			min-width: 0;
		}

		.ai-copy {
			border: none;
			border-radius: 999px;
			padding: 6px 12px;
			font-family: inherit;
			font-size: 12px;
			font-weight: 600;
			line-height: 16px;
			cursor: pointer;
			white-space: nowrap;
			background: var(--ai-primary-container);
			color: var(--ai-primary);
		}

		.ai-copy:hover {
			background: rgba(59, 85, 201, 0.2);
		}

		.ai-copy:disabled {
			opacity: 0.45;
			cursor: default;
		}

		.ai-hint {
			color: var(--ai-on-surface-variant);
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}

		.ai-root.ai-force-light {
			color-scheme: light;
			--ai-surface-solid: #f6f7ff;
			--ai-surface: rgba(246, 247, 255, 0.8);
			--ai-border: rgba(255, 255, 255, 0.58);
			--ai-on-surface: #1b1b1f;
			--ai-on-surface-variant: #52555f;
			--ai-outline: rgba(27, 27, 31, 0.12);
			--ai-primary: #3b55c9;
			--ai-primary-container: rgba(59, 85, 201, 0.12);
			--ai-card: rgba(255, 255, 255, 0.55);
			--ai-code: rgba(27, 27, 31, 0.06);
			--ai-shadow: 0 12px 32px rgba(15, 18, 30, 0.24), 0 2px 8px rgba(15, 18, 30, 0.14);
		}

		.ai-root {
			transform-origin: top left;
			opacity: 0;
			transform: translateY(-6px) scale(0.94);
			transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
		}

		.ai-root.ai-shown {
			opacity: 1;
			transform: translateY(0) scale(1);
		}

		.ai-root.ai-closing {
			opacity: 0;
			transform: translateY(-4px) scale(0.96);
			pointer-events: none;
			transition-duration: 130ms;
		}

		@media (prefers-reduced-motion: reduce) {
			.ai-skel-line { animation: none; }
			.ai-root, .ai-root.ai-shown, .ai-root.ai-closing {
				transition: none;
				transform: none;
			}
			.ai-root, .ai-root.ai-shown { opacity: 1; }
			.ai-root.ai-closing { opacity: 0; }
		}

		@media (prefers-color-scheme: dark) {
			.ai-root:not(.ai-force-light) {
				color-scheme: dark;
				--ai-surface-solid: #1f2128;
				--ai-surface: rgba(31, 33, 40, 0.8);
				--ai-border: rgba(255, 255, 255, 0.12);
				--ai-on-surface: #e6e8f0;
				--ai-on-surface-variant: #b4b8c6;
				--ai-outline: rgba(230, 232, 240, 0.12);
				--ai-primary: #b8c4ff;
				--ai-primary-container: rgba(184, 196, 255, 0.16);
				--ai-card: rgba(255, 255, 255, 0.05);
				--ai-code: rgba(255, 255, 255, 0.08);
				--ai-shadow: 0 14px 36px rgba(0, 0, 0, 0.5), 0 2px 8px rgba(0, 0, 0, 0.35);
			}
			.ai-copy:hover {
				background: rgba(184, 196, 255, 0.24);
			}
		}

		.ai-root.ai-force-dark {
			color-scheme: dark;
			--ai-surface-solid: #1f2128;
			--ai-surface: rgba(31, 33, 40, 0.8);
			--ai-border: rgba(255, 255, 255, 0.12);
			--ai-on-surface: #e6e8f0;
			--ai-on-surface-variant: #b4b8c6;
			--ai-outline: rgba(230, 232, 240, 0.12);
			--ai-primary: #b8c4ff;
			--ai-primary-container: rgba(184, 196, 255, 0.16);
			--ai-card: rgba(255, 255, 255, 0.05);
			--ai-code: rgba(255, 255, 255, 0.08);
			--ai-shadow: 0 14px 36px rgba(0, 0, 0, 0.5), 0 2px 8px rgba(0, 0, 0, 0.35);
		}

		.ai-root.ai-force-dark .ai-copy:hover {
			background: rgba(184, 196, 255, 0.24);
		}
	`;

	interface AiPanelState
	{
		host: HTMLDivElement;
		shadow: ShadowRoot;
		root: HTMLDivElement;
		modeBadge: HTMLSpanElement;
		engineBadge: HTMLSpanElement;
		sourceText: HTMLDivElement;
		answerMeta: HTMLSpanElement;
		resultLabel: HTMLSpanElement;
		resultCard: HTMLDivElement;
		multiResults: HTMLDivElement;
		copyButton: HTMLButtonElement;
		hint: HTMLSpanElement;
		styleLink: HTMLLinkElement;
		stylesApplied: boolean;
		appliedSheet: CSSStyleSheet | null;
		visible: boolean;
		answer: string;
		copyResetTimer: number | null;
		closeTimer: number | null;
	}

	let state: AiPanelState = null;
	let listenersInstalled = false;

	function createPanel(): AiPanelState
	{
		const host = document.createElement("div");
		host.setAttribute("data-snapopup-ai-panel", "true");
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
		styleLink.href = browser.runtime.getURL("/content-scripts/ai-panel.css");
		shadow.appendChild(styleLink);

		const root = document.createElement("div");
		root.className = "ai-root";
		root.setAttribute("role", "dialog");
		root.setAttribute("aria-label", "Snapopup AI");
		shadow.appendChild(root);

		const header = document.createElement("div");
		header.className = "ai-header";
		root.appendChild(header);

		const brand = document.createElement("div");
		brand.className = "ai-brand";
		header.appendChild(brand);

		const mark = document.createElement("span");
		mark.className = "ai-mark";
		mark.textContent = "AI";
		brand.appendChild(mark);

		const brandName = document.createElement("span");
		brandName.textContent = "Snapopup";
		brand.appendChild(brandName);

		const modeBadge = document.createElement("span");
		modeBadge.className = "ai-mode";
		brand.appendChild(modeBadge);

		const engineBadge = document.createElement("span");
		engineBadge.className = "ai-engine";
		brand.appendChild(engineBadge);

		const closeButton = document.createElement("button");
		closeButton.type = "button";
		closeButton.className = "ai-close";
		closeButton.title = "Close (Esc)";
		closeButton.setAttribute("aria-label", "Close");
		closeButton.textContent = "×";
		closeButton.addEventListener("click", closeByUser);
		header.appendChild(closeButton);

		const body = document.createElement("div");
		body.className = "ai-body";
		root.appendChild(body);

		const sourceSection = document.createElement("div");
		sourceSection.className = "ai-section";
		body.appendChild(sourceSection);

		const sourceHead = document.createElement("div");
		sourceHead.className = "ai-section-head";
		sourceSection.appendChild(sourceHead);

		const sourceLabel = document.createElement("span");
		sourceLabel.className = "ai-label";
		sourceLabel.textContent = "Selected text";
		sourceHead.appendChild(sourceLabel);

		const sourceMeta = document.createElement("span");
		sourceMeta.className = "ai-meta";
		sourceMeta.textContent = "";
		sourceHead.appendChild(sourceMeta);

		const sourceCard = document.createElement("div");
		sourceCard.className = "ai-source-card";
		sourceSection.appendChild(sourceCard);

		const sourceText = document.createElement("div");
		sourceText.className = "ai-source";
		sourceCard.appendChild(sourceText);

		const divider = document.createElement("div");
		divider.className = "ai-divider";
		const dividerGlyph = document.createElement("span");
		dividerGlyph.textContent = "↓";
		divider.appendChild(dividerGlyph);
		body.appendChild(divider);

		const resultSection = document.createElement("div");
		resultSection.className = "ai-section";
		body.appendChild(resultSection);

		const resultHead = document.createElement("div");
		resultHead.className = "ai-section-head";
		resultSection.appendChild(resultHead);

		const resultLabel = document.createElement("span");
		resultLabel.className = "ai-label";
		resultLabel.textContent = "Answer";
		resultHead.appendChild(resultLabel);

		const answerMeta = document.createElement("span");
		answerMeta.className = "ai-meta";
		answerMeta.hidden = true;
		resultHead.appendChild(answerMeta);

		const resultCard = document.createElement("div");
		resultCard.className = "ai-result-card";
		resultCard.setAttribute("aria-live", "polite");
		resultSection.appendChild(resultCard);

		const multiResults = document.createElement("div");
		multiResults.className = "ai-multi-results";
		multiResults.hidden = true;
		resultSection.appendChild(multiResults);

		const footer = document.createElement("div");
		footer.className = "ai-footer";
		root.appendChild(footer);

		const actions = document.createElement("div");
		actions.className = "ai-actions";
		footer.appendChild(actions);

		const copyButton = document.createElement("button");
		copyButton.type = "button";
		copyButton.className = "ai-copy";
		copyButton.textContent = "Copy";
		copyButton.disabled = true;
		actions.appendChild(copyButton);

		const hint = document.createElement("span");
		hint.className = "ai-hint";
		hint.textContent = "Esc close";
		footer.appendChild(hint);

		const panelState: AiPanelState = {
			host, shadow, root, modeBadge, engineBadge, sourceText, answerMeta, resultLabel, resultCard, multiResults,
			copyButton, hint, styleLink, stylesApplied: false, appliedSheet: null,
			visible: false, answer: "", copyResetTimer: null, closeTimer: null
		};

		copyButton.addEventListener("click", () => copyAnswer(panelState));

		if (typeof I18n !== "undefined") I18n.translateDocument(root);

		// Same stylesheet reload guard used by the other panels: re-inject CSSOM rules whenever the
		// browser re-creates the <link>'s sheet.
		styleLink.addEventListener("load", () => {
			panelState.stylesApplied = false;
			panelState.appliedSheet = null;
			applyStyles(panelState);
		});
		styleLink.addEventListener("error", () => console.warn("Snapopup Search: could not load AI panel stylesheet"));

		return panelState;
	}

	function applyStyles(panelState: AiPanelState): void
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
			console.warn("Snapopup Search: could not apply AI panel styles", error);
		}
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

	function positionPanel(panelState: AiPanelState): void
	{
		if (!panelState.visible) return;
		const vw = document.documentElement.clientWidth || window.innerWidth;
		const vh = window.innerHeight;
		const width = panelState.root.offsetWidth || Math.min(460, vw - 16);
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

	function escapeHtml(value: string): string
	{
		return value
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;")
			.replace(/'/g, "&#39;");
	}

	function formatInline(text: string): string
	{
		// Input is already HTML-escaped; only allow a tiny, safe subset of inline markdown.
		return text
			.replace(/`([^`\n]+)`/g, "<code>$1</code>")
			.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
			.replace(/__([^_\n]+)__/g, "<strong>$1</strong>")
			.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
	}

	function renderMarkdown(container: HTMLElement, markdown: string): void
	{
		container.textContent = "";
		const source = (markdown || "").replace(/\r\n?/g, "\n");
		const lines = source.split("\n");
		let paragraph: string[] = [];
		let inCode = false;
		let codeLines: string[] = [];

		const flushParagraph = () => {
			if (!paragraph.length) return;
			const p = document.createElement("div");
			p.className = "ai-p";
			p.innerHTML = formatInline(paragraph.map(escapeHtml).join("\n"));
			container.appendChild(p);
			paragraph = [];
		};

		for (const rawLine of lines) {
			const line = rawLine;
			if (/^\s*```/.test(line)) {
				if (inCode) {
					const pre = document.createElement("pre");
					const code = document.createElement("code");
					code.textContent = codeLines.join("\n");
					pre.appendChild(code);
					container.appendChild(pre);
					inCode = false;
					codeLines = [];
				} else {
					flushParagraph();
					inCode = true;
					codeLines = [];
				}
				continue;
			}
			if (inCode) {
				codeLines.push(line);
				continue;
			}
			if (!line.trim()) {
				flushParagraph();
				continue;
			}
			const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
			if (heading) {
				flushParagraph();
				const h = document.createElement("div");
				h.className = "ai-h";
				h.innerHTML = formatInline(escapeHtml(heading[1]));
				container.appendChild(h);
				continue;
			}
			const list = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
			if (list) {
				flushParagraph();
				const li = document.createElement("div");
				li.className = "ai-li";
				li.innerHTML = formatInline(escapeHtml(list[1]));
				container.appendChild(li);
				continue;
			}
			paragraph.push(line);
		}
		if (inCode) {
			const pre = document.createElement("pre");
			const code = document.createElement("code");
			code.textContent = codeLines.join("\n");
			pre.appendChild(code);
			container.appendChild(pre);
		}
		flushParagraph();
	}

	function setCopyEnabled(panelState: AiPanelState, enabled: boolean): void
	{
		panelState.copyButton.disabled = !enabled;
		if (!enabled) {
			panelState.answer = "";
			panelState.copyButton.textContent = tr("Copy");
		}
	}

	function buildLoadingNode(providerName: string, model: string, modeLabel: string): HTMLDivElement
	{
		const wrapper = document.createElement("div");
		wrapper.className = "ai-skeleton";
		for (let i = 0; i < 3; i++) {
			const line = document.createElement("div");
			line.className = "ai-skel-line" + (i === 2 ? " short" : "");
			wrapper.appendChild(line);
		}
		const label = document.createElement("div");
		label.className = "ai-loading-label";
		const zh = typeof I18n !== "undefined" && I18n.isZh();
		label.textContent = (zh ? "正在询问 " : "Asking ") + (providerName || (zh ? "AI 服务商" : "the AI provider")) + (model ? " (" + model + ")" : "") + " · " + modeLabel + "…";
		wrapper.appendChild(label);
		return wrapper;
	}

	function buildMessageNode(title: string, detail: string): HTMLDivElement
	{
		const stateBox = document.createElement("div");
		stateBox.className = "ai-state";
		const heading = document.createElement("strong");
		heading.textContent = title;
		stateBox.appendChild(heading);
		if (detail) {
			const detailNode = document.createElement("span");
			detailNode.textContent = detail;
			stateBox.appendChild(detailNode);
		}
		return stateBox;
	}

	function renderLoading(panelState: AiPanelState, providerName: string, model: string, modeLabel: string): void
	{
		panelState.resultCard.textContent = "";
		panelState.resultCard.appendChild(buildLoadingNode(providerName, model, modeLabel));
	}

	function renderMessage(panelState: AiPanelState, title: string, detail: string): void
	{
		panelState.resultCard.textContent = "";
		panelState.resultCard.appendChild(buildMessageNode(title, detail));
	}

	async function copyAnswer(panelState: AiPanelState): Promise<void>
	{
		if (!panelState.answer) return;
		let copied = false;
		try {
			if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
				await navigator.clipboard.writeText(panelState.answer);
				copied = true;
			}
		} catch (e) { /* fall through to execCommand */ }
		if (!copied) {
			try {
				const textarea = document.createElement("textarea");
				textarea.value = panelState.answer;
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
			window.dispatchEvent(new CustomEvent("sss-panel-closed", { detail: { panel: "ai" } }));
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

	function clearPanelContent(panelState: AiPanelState): void
	{
		panelState.modeBadge.textContent = "";
		panelState.modeBadge.title = "";
		panelState.engineBadge.textContent = "";
		panelState.engineBadge.title = "";
		panelState.sourceText.textContent = "";
		panelState.answerMeta.textContent = "";
		panelState.answerMeta.hidden = true;
		panelState.resultLabel.textContent = "";
		panelState.resultCard.textContent = "";
		panelState.multiResults.textContent = "";
		panelState.multiResults.hidden = true;
		panelState.answer = "";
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

	export function show(payload: AIAPI.AiPayload & { darkMode?: string }): void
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
		state.root.classList.remove("ai-closing", "ai-force-light", "ai-force-dark");
		if (payload.darkMode === "off") state.root.classList.add("ai-force-light");
		else if (payload.darkMode === "on") state.root.classList.add("ai-force-dark");
		state.root.style.removeProperty("display");

		applyStyles(state);

		const provider = payload.provider || { id: "free-qwen", name: "Free Qwen gateway", model: "", kind: "free", requiresKey: false };
		const providerName = tr(provider.name || "AI provider");
		const model = provider.model || "";
		const modeLabel = tr(payload.modeLabel || "Explain");
		state.modeBadge.textContent = modeLabel;
		state.modeBadge.title = modeLabel + (typeof I18n !== "undefined" && I18n.isZh() ? " Prompt" : " prompt");
		state.engineBadge.textContent = providerName;
		state.engineBadge.title = providerName + (model ? " · " + model : "");
		state.sourceText.textContent = payload.text;
		state.answerMeta.textContent = "";
		state.answerMeta.hidden = true;
		const variantPayload = payload as any;
		const variants = variantPayload.multi === true && Array.isArray(variantPayload.variants) ? variantPayload.variants : null;

		if (variants) {
			state.resultLabel.textContent = tr("All prompts");
			state.resultCard.style.display = "none";
			state.resultCard.textContent = "";
			state.multiResults.hidden = false;
			state.multiResults.textContent = "";
			let hasAnswer = false;
			for (const variant of variants) {
				const item = document.createElement("div");
				item.className = "ai-multi-item";
				const head = document.createElement("div");
				head.className = "ai-section-head";
				const label = document.createElement("span");
				label.className = "ai-label";
				label.textContent = tr(variant.modeLabel || "Prompt");
				head.appendChild(label);
				const meta = document.createElement("span");
				meta.className = "ai-meta";
				meta.textContent = !payload.loading && variant.tookMs ? variant.tookMs + " ms" : "";
				head.appendChild(meta);
				item.appendChild(head);
				const card = document.createElement("div");
				card.className = "ai-result-card";
				card.setAttribute("aria-live", "polite");
				if (payload.loading || variant.loading) {
					card.appendChild(buildLoadingNode(providerName, model, label.textContent));
				} else if (variant.error) {
					card.appendChild(buildMessageNode(tr("Couldn’t get an answer"), variant.error));
				} else if (!variant.answer) {
					card.appendChild(buildMessageNode(tr("No answer returned"), tr("The AI provider returned an empty result. Try another provider or model in settings.")));
				} else {
					hasAnswer = true;
					renderMarkdown(card, variant.answer);
				}
				item.appendChild(card);
				state.multiResults.appendChild(item);
			}
			state.answer = !payload.loading && hasAnswer ? (payload.answer || "") : "";
			state.copyButton.disabled = !state.answer;
			state.copyButton.textContent = tr("Copy");
		} else {
			state.resultLabel.textContent = tr("Answer");
			state.multiResults.hidden = true;
			state.multiResults.textContent = "";
			state.resultCard.style.removeProperty("display");
			if (payload.loading) {
				setCopyEnabled(state, false);
				renderLoading(state, providerName, model, modeLabel);
			} else if (payload.error) {
				setCopyEnabled(state, false);
				renderMessage(state, tr("Couldn’t get an answer"), payload.error);
			} else if (!payload.answer) {
				setCopyEnabled(state, false);
				renderMessage(state, tr("No answer returned"), tr("The AI provider returned an empty result. Try another provider or model in settings."));
			} else {
				state.answer = payload.answer;
				state.copyButton.disabled = false;
				state.copyButton.textContent = tr("Copy");
				renderMarkdown(state.resultCard, payload.answer);
			}
		}

		positionPanel(state);
		if (opening) {
			state.root.classList.remove("ai-shown");
			void state.root.offsetWidth;
			window.requestAnimationFrame(() => {
				if (!state || !state.visible) return;
				state.root.classList.add("ai-shown");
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
		state.root.classList.remove("ai-shown");
		state.root.classList.add("ai-closing");
		removeListeners();

		const finalize = () => {
			if (!state || state.visible) return;
			state.closeTimer = null;
			state.root.classList.remove("ai-closing");
			// Keep the host and stylesheet attached; hide only the panel to avoid stylesheet reload crashes.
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
