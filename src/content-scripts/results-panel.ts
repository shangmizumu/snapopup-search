/*
Snapopup Search - inline search results panel.

Rendered inside a closed shadow root on the current page so the visited site's CSS cannot
leak in. Styles are injected through CSSOM from an extension stylesheet so strict page CSPs
(style-src without unsafe-inline) keep working.
*/

namespace ResultsPanel
{
	const VIEWPORT_MARGIN = 8;

	function tr(text: string): string
	{
		return typeof I18n !== "undefined" ? I18n.t(text) : text;
	}

	function zh(): boolean
	{
		return typeof I18n !== "undefined" && I18n.isZh();
	}

	function localizeError(error: any): string
	{
		const text = String(error || "");
		if (!zh()) return text;
		if (text === "Search request timed out") return "搜索请求超时";
		if (text.startsWith("Search provider answered HTTP ")) return "搜索服务商返回 " + text.slice("Search provider answered HTTP ".length);
		if (text === "Search result parsing failed") return "搜索结果解析失败";
		if (text === "No HTML parser available in this browser context") return "当前浏览器环境不支持解析搜索结果";
		return tr(text);
	}

	const PANEL_CSS = `
		:host {
			all: initial !important;
		}

		.sp-root {
			color-scheme: light;
			--sp-surface-solid: #f7f8ff;
			--sp-surface: rgba(247, 248, 255, 0.72);
			--sp-border: rgba(255, 255, 255, 0.55);
			--sp-on-surface: #1b1b1f;
			--sp-on-surface-variant: #52555f;
			--sp-outline: rgba(27, 27, 31, 0.12);
			--sp-primary: #4457a5;
			--sp-primary-container: rgba(68, 87, 165, 0.12);
			--sp-card: rgba(255, 255, 255, 0.5);
			--sp-card-hover: rgba(255, 255, 255, 0.85);
			--sp-card-active: rgba(68, 87, 165, 0.16);
			--sp-shadow: 0 12px 32px rgba(15, 18, 30, 0.24), 0 2px 8px rgba(15, 18, 30, 0.14);
			position: fixed;
			z-index: 2147483646;
			box-sizing: border-box;
			width: min(420px, calc(100vw - 16px));
			max-height: min(72vh, 580px);
			display: flex;
			flex-direction: column;
			overflow: hidden;
			font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif;
			font-size: 13px;
			line-height: 18px;
			color: var(--sp-on-surface);
			background: var(--sp-surface-solid);
			border-radius: 24px;
			border: 1px solid var(--sp-border);
			box-shadow: var(--sp-shadow);
			text-align: left;
			direction: ltr;
		}

		@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
			.sp-root {
				background: var(--sp-surface);
				-webkit-backdrop-filter: blur(24px) saturate(1.7);
				backdrop-filter: blur(24px) saturate(1.7);
			}
		}

		.sp-root * {
			box-sizing: border-box;
		}

		.sp-header {
			display: flex;
			align-items: center;
			gap: 8px;
			padding: 14px 14px 4px 18px;
		}

		.sp-brand {
			flex: 1;
			display: flex;
			align-items: center;
			gap: 8px;
			min-width: 0;
			font-weight: 600;
			font-size: 14px;
			letter-spacing: 0.1px;
		}

		.sp-mark {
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

		.sp-engine {
			font-weight: 500;
			font-size: 12px;
			color: var(--sp-primary);
			background: var(--sp-primary-container);
			border-radius: 999px;
			padding: 2px 8px;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
			max-width: 180px;
		}

		.sp-close {
			flex: none;
			width: 32px;
			height: 32px;
			border: none;
			border-radius: 50%;
			background: transparent;
			color: var(--sp-on-surface-variant);
			font-size: 18px;
			line-height: 32px;
			cursor: pointer;
			padding: 0;
		}

		.sp-close:hover {
			background: var(--sp-outline);
		}

		.sp-query {
			padding: 0 18px 10px;
			font-size: 12px;
			color: var(--sp-on-surface-variant);
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}

		.sp-body {
			flex: 1;
			min-height: 0;
			overflow-y: auto;
			padding: 2px 10px 8px;
		}

		.sp-results {
			list-style: none;
			margin: 0;
			padding: 0;
		}

		.sp-results li {
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.sp-card {
			display: flex;
			gap: 10px;
			align-items: flex-start;
			padding: 10px 10px;
			border-radius: 16px;
			text-decoration: none;
			color: inherit;
			background: transparent;
			transition: background-color 120ms ease;
		}

		.sp-card:hover,
		.sp-card.sp-active {
			background: var(--sp-card-hover);
		}

		.sp-card:active {
			background: var(--sp-card-active);
		}

		.sp-card:focus-visible {
			outline: 2px solid var(--sp-primary);
			outline-offset: -2px;
		}

		.sp-index {
			flex: none;
			width: 22px;
			height: 22px;
			margin-top: 1px;
			border-radius: 8px;
			background: var(--sp-primary-container);
			color: var(--sp-primary);
			font-size: 11px;
			font-weight: 700;
			display: flex;
			align-items: center;
			justify-content: center;
		}

		.sp-card-text {
			min-width: 0;
			display: flex;
			flex-direction: column;
			gap: 1px;
		}

		.sp-title {
			font-size: 13px;
			font-weight: 600;
			color: var(--sp-on-surface);
			overflow: hidden;
			display: -webkit-box;
			-webkit-line-clamp: 2;
			-webkit-box-orient: vertical;
			word-break: break-word;
		}

		.sp-host {
			font-size: 11px;
			color: #3a6ea5;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}

		.sp-snippet {
			font-size: 12px;
			line-height: 17px;
			color: var(--sp-on-surface-variant);
			overflow: hidden;
			display: -webkit-box;
			-webkit-line-clamp: 2;
			-webkit-box-orient: vertical;
			word-break: break-word;
		}

		.sp-state {
			padding: 18px 10px 20px;
			text-align: center;
			color: var(--sp-on-surface-variant);
			font-size: 12px;
			line-height: 18px;
		}

		.sp-state strong {
			display: block;
			color: var(--sp-on-surface);
			font-size: 13px;
			margin-bottom: 4px;
		}

		.sp-skeleton {
			padding: 4px 10px 8px;
		}

		.sp-skel-row {
			display: flex;
			gap: 10px;
			align-items: center;
			padding: 10px 0;
		}

		.sp-skel-badge {
			flex: none;
			width: 22px;
			height: 22px;
			border-radius: 8px;
			background: var(--sp-outline);
		}

		.sp-skel-lines {
			flex: 1;
			display: flex;
			flex-direction: column;
			gap: 6px;
		}

		.sp-skel-line {
			height: 9px;
			border-radius: 999px;
			background: var(--sp-outline);
			animation: sp-pulse 1.2s ease-in-out infinite;
		}

		.sp-skel-line.short {
			width: 55%;
			animation-delay: 120ms;
		}

		@keyframes sp-pulse {
			0%, 100% { opacity: 0.45; }
			50% { opacity: 0.95; }
		}

		@media (prefers-reduced-motion: reduce) {
			.sp-skel-line { animation: none; }
			.sp-card { transition: none; }
		}

		.sp-footer {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 10px;
			padding: 10px 16px 12px 18px;
			border-top: 1px solid var(--sp-outline);
			font-size: 11px;
		}

		.sp-full {
			color: var(--sp-primary);
			font-weight: 600;
			font-size: 12px;
			text-decoration: none;
			white-space: nowrap;
		}

		.sp-full:hover {
			text-decoration: underline;
		}

		.sp-hint {
			color: var(--sp-on-surface-variant);
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}

		@media (prefers-color-scheme: dark) {
			.sp-root:not(.sp-light) {
				--sp-surface-solid: #1f2128;
				--sp-surface: rgba(31, 33, 40, 0.74);
				--sp-border: rgba(255, 255, 255, 0.12);
				--sp-on-surface: #e6e8f0;
				--sp-on-surface-variant: #b4b8c6;
				--sp-outline: rgba(230, 232, 240, 0.12);
				--sp-primary: #b8c4ff;
				--sp-primary-container: rgba(184, 196, 255, 0.16);
				--sp-card: rgba(255, 255, 255, 0.05);
				--sp-card-hover: rgba(255, 255, 255, 0.1);
				--sp-card-active: rgba(184, 196, 255, 0.2);
				--sp-shadow: 0 14px 36px rgba(0, 0, 0, 0.5), 0 2px 8px rgba(0, 0, 0, 0.35);
			}
		}

		.sp-root.sp-dark {
			color-scheme: dark;
			--sp-surface-solid: #1f2128;
			--sp-surface: rgba(31, 33, 40, 0.74);
			--sp-border: rgba(255, 255, 255, 0.12);
			--sp-on-surface: #e6e8f0;
			--sp-on-surface-variant: #b4b8c6;
			--sp-outline: rgba(230, 232, 240, 0.12);
			--sp-primary: #b8c4ff;
			--sp-primary-container: rgba(184, 196, 255, 0.16);
			--sp-card: rgba(255, 255, 255, 0.05);
			--sp-card-hover: rgba(255, 255, 255, 0.1);
			--sp-card-active: rgba(184, 196, 255, 0.2);
			--sp-shadow: 0 14px 36px rgba(0, 0, 0, 0.5), 0 2px 8px rgba(0, 0, 0, 0.35);
		}

		/* Open/close animation: expands from the anchor point with a fast-out curve (easings.net easeOutQuint). */
		.sp-root {
			transform-origin: top left;
			opacity: 0;
			transform: translateY(-6px) scale(0.94);
			transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
		}

		.sp-root.sp-open {
			opacity: 1;
			transform: translateY(0) scale(1);
		}

		.sp-root.sp-closing {
			opacity: 0;
			transform: translateY(-4px) scale(0.96);
			pointer-events: none;
			transition-duration: 130ms;
		}

		@media (prefers-reduced-motion: reduce) {
			.sp-root, .sp-root.sp-open, .sp-root.sp-closing {
				transition: none;
				transform: none;
			}
			.sp-root, .sp-root.sp-open { opacity: 1; }
			.sp-root.sp-closing { opacity: 0; }
		}
	`;

	interface PanelState
	{
		host: HTMLDivElement;
		shadow: ShadowRoot;
		root: HTMLDivElement;
		engineBadge: HTMLSpanElement;
		queryField: HTMLDivElement;
		body: HTMLDivElement;
		fullLink: HTMLAnchorElement;
		styleLink: HTMLLinkElement;
		stylesApplied: boolean;
		appliedSheet: CSSStyleSheet | null;
		visible: boolean;
		activeIndex: number;
		anchors: HTMLAnchorElement[];
		closeTimer: number | null;
	}

	let state: PanelState = null;
	const PREWARM_MAX_AGE_MS = 30000;
	let prewarmTimer: number | null = null;

	function createPanel(): PanelState
	{
		const host = document.createElement("div");
		host.setAttribute("data-snapopup-results-panel", "true");
		host.style.setProperty("all", "initial", "important");
		host.style.setProperty("position", "fixed", "important");
		host.style.setProperty("top", "0", "important");
		host.style.setProperty("left", "0", "important");
		host.style.setProperty("width", "0", "important");
		host.style.setProperty("height", "0", "important");
		host.style.setProperty("z-index", "2147483646", "important");

		const shadow = host.attachShadow({ mode: "closed" });

		const styleLink = document.createElement("link");
		styleLink.rel = "stylesheet";
		styleLink.href = browser.runtime.getURL("/content-scripts/results-panel.css");
		shadow.appendChild(styleLink);

		const root = document.createElement("div");
		root.className = "sp-root";
		root.setAttribute("role", "dialog");
		root.setAttribute("aria-label", tr("Snapopup Search results"));
		shadow.appendChild(root);

		const header = document.createElement("div");
		header.className = "sp-header";
		root.appendChild(header);

		const brand = document.createElement("div");
		brand.className = "sp-brand";
		header.appendChild(brand);

		const mark = document.createElement("span");
		mark.className = "sp-mark";
		mark.textContent = "S";
		brand.appendChild(mark);

		const brandName = document.createElement("span");
		brandName.textContent = "Snapopup";
		brand.appendChild(brandName);

		const engineBadge = document.createElement("span");
		engineBadge.className = "sp-engine";
		brand.appendChild(engineBadge);

		const closeButton = document.createElement("button");
		closeButton.type = "button";
		closeButton.className = "sp-close";
		closeButton.title = tr("Close (Esc)");
		closeButton.setAttribute("aria-label", tr("Close"));
		closeButton.textContent = "×";
		closeButton.addEventListener("click", closeByUser);
		header.appendChild(closeButton);

		const queryField = document.createElement("div");
		queryField.className = "sp-query";
		root.appendChild(queryField);

		const body = document.createElement("div");
		body.className = "sp-body";
		root.appendChild(body);

		const footer = document.createElement("div");
		footer.className = "sp-footer";
		root.appendChild(footer);

		const fullLink = document.createElement("a");
		fullLink.className = "sp-full";
		fullLink.target = "_blank";
		fullLink.rel = "noopener noreferrer";
		fullLink.textContent = tr("Open full results ↗");
		footer.appendChild(fullLink);

		const hint = document.createElement("span");
		hint.className = "sp-hint";
		hint.textContent = tr("↑↓ select · Enter open · Esc close");
		footer.appendChild(hint);

		const panelState: PanelState = {
			host, shadow, root, engineBadge, queryField, body, fullLink, styleLink,
			stylesApplied: false, appliedSheet: null, visible: false, activeIndex: -1, anchors: [], closeTimer: null
		};

		// The browser can recreate the <link>'s CSSStyleSheet when its host moves between documents or
		// the stylesheet is re-fetched, so reset the flag and re-inject our CSSOM rules on every load.
		styleLink.addEventListener("load", () => {
			panelState.stylesApplied = false;
			panelState.appliedSheet = null;
			applyStyles(panelState);
		});
		styleLink.addEventListener("error", () => console.warn("Snapopup Search: could not load results panel stylesheet"));

		return panelState;
	}

	function applyStyles(panelState: PanelState): void
	{
		const sheet = panelState.styleLink.sheet as CSSStyleSheet | null;
		if (!sheet) {
			// Stylesheet is not loaded yet; the load listener will call us again.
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
			console.warn("Snapopup Search: could not apply results panel styles", error);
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

	function hostnameOf(url: string): string
	{
		try {
			return new URL(url).hostname.replace(/^www\./i, "");
		} catch (e) {
			return "";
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

	function positionPanel(panelState: PanelState): void
	{
		if (!panelState.visible) return;
		// offsetWidth/offsetHeight ignore CSS transforms, so the entrance animation does not skew positioning.
		const vw = document.documentElement.clientWidth || window.innerWidth;
		const vh = window.innerHeight;
		const width = panelState.root.offsetWidth || Math.min(420, vw - 16);
		const height = panelState.root.offsetHeight || 240;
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

	function setActiveIndex(panelState: PanelState, index: number): void
	{
		panelState.activeIndex = index;
		for (let i = 0; i < panelState.anchors.length; i++) {
			panelState.anchors[i].classList.toggle("sp-active", i === index);
		}
		const active = panelState.anchors[index];
		if (active && typeof active.scrollIntoView === "function") {
			try { active.scrollIntoView({ block: "nearest" }); } catch (e) { /* ignore */ }
		}
	}

	function renderLoading(panelState: PanelState, query: string, engineName: string, multi: boolean = false): void
	{
		panelState.body.textContent = "";
		const wrapper = document.createElement("div");
		wrapper.className = "sp-skeleton";
		for (let i = 0; i < 3; i++) {
			const row = document.createElement("div");
			row.className = "sp-skel-row";
			const badge = document.createElement("div");
			badge.className = "sp-skel-badge";
			row.appendChild(badge);
			const lines = document.createElement("div");
			lines.className = "sp-skel-lines";
			const line1 = document.createElement("div");
			line1.className = "sp-skel-line";
			const line2 = document.createElement("div");
			line2.className = "sp-skel-line short";
			lines.appendChild(line1);
			lines.appendChild(line2);
			row.appendChild(lines);
			wrapper.appendChild(row);
		}
		const label = document.createElement("div");
		label.className = "sp-state";
		label.textContent = multi
			? (zh() ? "正在同时搜索多个搜索引擎…" : "Searching multiple engines…")
			: (zh() ? "正在搜索 " : "Searching ") + (engineName || (zh() ? "网络" : "the web")) + "…";
		wrapper.appendChild(label);
		panelState.body.appendChild(wrapper);
		panelState.anchors = [];
		panelState.activeIndex = -1;
	}

	function renderMessage(panelState: PanelState, title: string, detail: string): void
	{
		panelState.body.textContent = "";
		const stateBox = document.createElement("div");
		stateBox.className = "sp-state";
		const heading = document.createElement("strong");
		heading.textContent = title;
		stateBox.appendChild(heading);
		if (detail) {
			const detailNode = document.createElement("span");
			detailNode.textContent = detail;
			stateBox.appendChild(detailNode);
		}
		panelState.body.appendChild(stateBox);
		panelState.anchors = [];
		panelState.activeIndex = -1;
	}

	function renderResults(panelState: PanelState, results: SearchResults.ResultItem[]): void
	{
		panelState.body.textContent = "";
		const list = document.createElement("ol");
		list.className = "sp-results";
		const anchors: HTMLAnchorElement[] = [];

		results.forEach((item, index) => {
			const url = safeHttpUrl(item.url);
			if (!url) return;
			const listItem = document.createElement("li");
			const anchor = document.createElement("a");
			anchor.className = "sp-card";
			anchor.href = url;
			anchor.target = "_blank";
			anchor.rel = "noopener noreferrer";
			anchor.title = item.title;
			anchor.addEventListener("mousedown", ev => ev.stopPropagation());

			const badge = document.createElement("span");
			badge.className = "sp-index";
			badge.textContent = String(anchors.length + 1);
			anchor.appendChild(badge);

			const textBox = document.createElement("div");
			textBox.className = "sp-card-text";
			anchor.appendChild(textBox);

			const title = document.createElement("div");
			title.className = "sp-title";
			title.textContent = item.title;
			textBox.appendChild(title);

			const host = document.createElement("div");
			host.className = "sp-host";
			host.textContent = hostnameOf(url) + (item.source ? " · " + item.source : "");
			textBox.appendChild(host);

			if (item.snippet) {
				const snippet = document.createElement("div");
				snippet.className = "sp-snippet";
				snippet.textContent = item.snippet;
				textBox.appendChild(snippet);
			}

			listItem.appendChild(anchor);
			list.appendChild(listItem);
			anchors.push(anchor);
		});

		panelState.body.appendChild(list);
		panelState.anchors = anchors;
		panelState.activeIndex = anchors.length > 0 ? 0 : -1;
		if (panelState.activeIndex === 0) anchors[0].classList.add("sp-active");
	}

	function closeByUser(): void
	{
		if (!state || !state.visible) return;
		hide();
		try {
			window.dispatchEvent(new CustomEvent("sss-panel-closed", { detail: { panel: "results" } }));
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
			return;
		}
		if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
			if (state.anchors.length === 0) return;
			ev.preventDefault();
			ev.stopPropagation();
			let next = state.activeIndex + (ev.key === "ArrowDown" ? 1 : -1);
			if (next < 0) next = state.anchors.length - 1;
			if (next >= state.anchors.length) next = 0;
			setActiveIndex(state, next);
			return;
		}
		if (ev.key === "Enter") {
			if (state.anchors.length === 0) return;
			const path = typeof (ev as any).composedPath === "function" ? (ev as any).composedPath() : [];
			if (path.indexOf(state.host) >= 0) return;	// let focused controls inside the panel work normally
			ev.preventDefault();
			ev.stopPropagation();
			const index = state.activeIndex >= 0 ? state.activeIndex : 0;
			const anchor = state.anchors[index];
			if (anchor) anchor.click();
		}
	}

	function handleResize(): void
	{
		if (state && state.visible) positionPanel(state);
	}

	function ensureListener(): void
	{
		if (ensureListenerInstalled) return;
		ensureListenerInstalled = true;
		document.addEventListener("mousedown", handleOutsidePointer, true);
		document.addEventListener("keydown", handleKeyDown, true);
		window.addEventListener("resize", handleResize);
	}

	function removeListener(): void
	{
		if (!ensureListenerInstalled) return;
		ensureListenerInstalled = false;
		document.removeEventListener("mousedown", handleOutsidePointer, true);
		document.removeEventListener("keydown", handleKeyDown, true);
		window.removeEventListener("resize", handleResize);
	}

	function clearPanelContent(): void
	{
		if (!state) return;
		state.body.textContent = "";
		state.queryField.textContent = "";
		state.engineBadge.textContent = "";
		state.engineBadge.title = "";
		state.fullLink.removeAttribute("href");
		state.fullLink.style.display = "none";
		state.anchors = [];
		state.activeIndex = -1;
	}

	let ensureListenerInstalled = false;

	function clearPrewarmTimer(): void
	{
		if (prewarmTimer !== null) {
			clearTimeout(prewarmTimer);
			prewarmTimer = null;
		}
	}

	// Create the hidden panel and start loading its stylesheet while the page is idle, so the
	// first real open does not have to pay for shadow DOM creation and stylesheet application.
	export function prewarm(): void
	{
		if (state) return;
		if (!document.documentElement || document.documentElement.nodeName !== "HTML") return;
		state = createPanel();
		state.host.setAttribute("data-open", "false");
		state.root.style.setProperty("display", "none");
		document.documentElement.appendChild(state.host);
		applyStyles(state);
		// Do not keep the pre-warmed DOM and stylesheet around forever if the panel is never used.
		clearPrewarmTimer();
		prewarmTimer = window.setTimeout(() => {
			prewarmTimer = null;
			if (state && !state.visible) dispose();
		}, PREWARM_MAX_AGE_MS);
	}

	// Remove a panel when the feature is switched off, the site is blocked or the script deactivates.
	export function dispose(): void
	{
		clearPrewarmTimer();
		removeListener();
		if (!state) return;
		if (state.closeTimer !== null) {
			clearTimeout(state.closeTimer);
			state.closeTimer = null;
		}
		clearPanelContent();
		if (state.host.parentNode) state.host.parentNode.removeChild(state.host);
		state = null;
	}

	export function show(payload: SearchResults.SearchPayload): void
	{
		if (!payload || typeof payload.query !== "string") return;
		clearPrewarmTimer();
		if (!state) {
			state = createPanel();
		}
		if (!state.host.parentNode) {
			document.documentElement.appendChild(state.host);
			// Re-attaching the host may force the browser to reload the shadow stylesheet.
			state.stylesApplied = false;
			state.appliedSheet = null;
		}
		ensureListener();

		const opening = !state.visible;
		state.visible = true;
		state.host.setAttribute("data-open", "true");

		// Cancel a still-running close animation before re-opening.
		if (state.closeTimer !== null) {
			clearTimeout(state.closeTimer);
			state.closeTimer = null;
		}
		state.root.classList.remove("sp-closing", "sp-light", "sp-dark");
		if ((payload as any).darkMode === "off") state.root.classList.add("sp-light");
		else if ((payload as any).darkMode === "on") state.root.classList.add("sp-dark");
		state.root.style.removeProperty("display");

		// Make sure our CSSOM rules exist (no-op when already applied to the current stylesheet).
		applyStyles(state);

		const multi = payload.multi === true;
		const engineName = payload.engine && payload.engine.name ? payload.engine.name : "";
		if (multi) {
			state.engineBadge.textContent = zh() ? "多引擎搜索" : "Multi-search";
			const providerNames = Array.isArray(payload.providers)
				? payload.providers.map(provider => provider && provider.name).filter(Boolean).join(" · ")
				: "";
			state.engineBadge.title = providerNames || (zh() ? "同时搜索多个搜索引擎" : "Search across multiple engines");
		} else {
			state.engineBadge.textContent = engineName;
			state.engineBadge.title = engineName;
		}
		state.queryField.textContent = "\u201C" + payload.query + "\u201D";

		const fullUrl = payload.engine && payload.engine.searchUrl ? safeHttpUrl(payload.engine.searchUrl) : "";
		if (fullUrl) {
			state.fullLink.href = fullUrl;
			state.fullLink.style.display = "";
		} else {
			state.fullLink.removeAttribute("href");
			state.fullLink.style.display = "none";
		}

		if (payload.loading) {
			renderLoading(state, payload.query, engineName, multi);
		} else if (payload.error) {
			const detail = localizeError(payload.error);
			renderMessage(state, tr("Couldn’t load results"), zh() ? detail + "。你仍然可以打开完整结果页面。" : detail + ". You can still open the full results page.");
		} else if (!payload.results || payload.results.length === 0) {
			renderMessage(state, tr("No results found"), tr("The search engine returned nothing this time. Try opening the full results page."));
		} else {
			renderResults(state, payload.results);
		}

		// Position after the content has been added so the measured height is meaningful.
		positionPanel(state);
		if (opening) {
			// Start from the collapsed state and transition to the open state on the next frame.
			state.root.classList.remove("sp-open");
			void state.root.offsetWidth;	// force a style flush so the transition actually runs
			window.requestAnimationFrame(() => {
				if (!state || !state.visible) return;
				state.root.classList.add("sp-open");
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
		state.activeIndex = -1;
		state.host.setAttribute("data-open", "false");

		if (state.closeTimer !== null) {
			clearTimeout(state.closeTimer);
			state.closeTimer = null;
		}
		state.root.classList.remove("sp-open");
		state.root.classList.add("sp-closing");

		removeListener();
		const finalize = () => {
			if (!state || state.visible) return;
			state.closeTimer = null;
			state.root.classList.remove("sp-closing");
			// Keep the host and its stylesheet attached; only hide the panel itself. Removing and
			// re-appending the host made the browser reload the shadow stylesheet while our
			// "stylesApplied" flag still claimed the rules were present, which caused the unstyled
			// render crash after a few open/close cycles.
			state.root.style.setProperty("display", "none");
			state.host.setAttribute("data-open", "false");
			clearPanelContent();
		};

		const reduceMotion = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (reduceMotion) {
			finalize();
		} else {
			state.closeTimer = window.setTimeout(finalize, 140);
		}
	}
}
