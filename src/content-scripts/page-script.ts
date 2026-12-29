/*

Content script that gets injected into all webpages (actually all frames) for the SSS popup to work.
This script is initialized by the background script and, when needed, requests all the required info
to show the popup. It also listens for text selections and applies formatting to the popup, based
on the user's settings.

*/

var DEBUG_STATE: boolean;	// avoid TS compilation errors but still get working JS code

namespace ContentScript
{
	export class SelectionData
	{
		isInInputField: boolean;	// doesn't include "content editable" fields (use isInContentEditableField() for that)
		unprocessedText: string;
		text: string;
		element: HTMLElement;
		selection: Selection;
		imageUrl: string;	// first selected image URL, or a text URL that points to an image file
	}

	// TODO: move this enum to the background script and add all possible messages
	const enum MessageType {
		EngineClick = "engineClick",
		ImageSearchClick = "imageSearchClick",
		Log = "log",
		GetActivationSettings = "getActivationSettings",
		GetPopupSettings = "getPopupSettings",
	}

	abstract class Message
	{
		constructor(public type: MessageType) { this.type = type; }
	}

	class EngineClickMessage extends Message
	{
		selection: string;
		engineId: string;	// the background looks the engine up in its own settings
		href: string;
		openingBehaviour: SSS.OpenResultBehaviour;
		button: number;	// MouseEvent.button used to activate the icon: 0 left, 1 middle, 2 right
		multi: boolean;	// true when triggered by a long press: search with all enabled engines
		documentToken: string;	// identifies this document instance so stale panel messages can be dropped

		constructor() { super(MessageType.EngineClick); this.button = 0; this.multi = false; this.documentToken = DOCUMENT_ID; }
	}

	class ImageSearchClickMessage extends Message
	{
		engineId: string;
		imageUrl: string;
		href: string;
		openingBehaviour: SSS.OpenResultBehaviour;
		multi: boolean;	// true when triggered by a long press: search with all enabled image engines

		constructor() { super(MessageType.ImageSearchClick); this.multi = false; }
	}

	class LogMessage extends Message
	{
		constructor(public log: any) { super(MessageType.Log); }
	}

	class GetPopupSettingsMessage extends Message
	{
		constructor() { super(MessageType.GetPopupSettings); }
	}

	const DEBUG = typeof DEBUG_STATE !== "undefined" && DEBUG_STATE === true;

	if (DEBUG) {
		// To have all log messages in the same console, we always request the background script to log.
		// Otherwise content script messages will be in the Web Console instead of the Dev Tools Console.
		var log = msg => browser.runtime.sendMessage(new LogMessage(msg));
	}

	// Unique per injected content script instance. The background script echoes it back with panel
	// messages so a document never renders responses that were requested for a previous document.
	const DOCUMENT_ID: string = (typeof crypto !== "undefined" && typeof (crypto as any).randomUUID === "function")
		? (crypto as any).randomUUID()
		: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

	// Globals
	let popup: PopupCreator.SSSPopup = null;
	const selection: SelectionData = new SelectionData();
	let mousePositionX: number = 0;
	let mousePositionY: number = 0;
	let canMiddleClickEngine: boolean = true;
	let activationSettings: SSS.ActivationSettings = null;
	let isPageBlocked: boolean = false;	// "Website blocklist": no popup and no engine shortcuts here
	let settings: SSS.Settings = null;
	let sssIcons: { [id: string] : SSS.SSSIconDefinition; } = null;
	let popupShowTimeout: number = null;
	let resultsPanelPrewarmHandle: number = null;
	let resultsPanelPrewarmUsesIdle: boolean = false;
	let activationGeneration = 0;
	let pendingShortcutKey: string = null;
	let pendingShortcutTimer: number = null;
	let activePanelRequestId: number = 0;
	const DOUBLE_TAP_SHORTCUT_INTERVAL_MS = 350;

	setTimeout(() => {
		PopupCreator.onSearchEngineClick = onSearchEngineClick;
		PopupCreator.onSubmenuEngineClick = onSubmenuEngineClick;
		PopupCreator.onImageSearchClick = onImageSearchClick;
	}, 0);

	// be prepared for messages from background script
	browser.runtime.onMessage.addListener(onMessageReceived);

	if (DEBUG) { log("content script has started!"); }

	// act when the background script requests something from this script
	function onMessageReceived(msg, sender, callbackFunc)
	{
		switch (msg.type)
		{
			case "isAlive":
				callbackFunc(true);	// simply return true to say "I'm alive!"
				break;

			case "activate":
				// if this is not the first activation, reset everything first
				if (activationSettings !== null) {
					deactivate();
				}

				// refuse activation on non-HTML documents like XML
				if (document.documentElement.nodeName !== "HTML") {
					break;
				}

				activate(msg.activationSettings, msg.isPageBlocked);	// background script passes a few settings needed for setup
				break;

			case "showPopup":
				if (activationSettings !== null && !isPageBlocked && saveCurrentSelection()) {
					showPopupForSelection(null, true);
				}
				break;

			case "copyToClipboardAsHtml":
				copyToClipboardAsHtml();
				break;

			case "copyToClipboardAsPlainText":
				copyToClipboardAsPlainText();
				break;

			case "updatePopupSettings":
				if (activationSettings !== null && msg.popupSettings && msg.popupSettings.settings) {
					settings = msg.popupSettings.settings;
					sssIcons = msg.popupSettings.sssIcons;
				}
				break;

			case "showResultsPanel":
				if (!acceptPanelMessage(msg)) break;
				if (typeof TranslatePanel !== "undefined") TranslatePanel.hide();
				if (typeof AiPanel !== "undefined") AiPanel.hide();
				if (msg.payload) ResultsPanel.show(msg.payload);
				else activePanelRequestId = 0;
				break;

			case "showTranslatePanel":
				if (!acceptPanelMessage(msg)) break;
				ResultsPanel.hide();
				if (typeof AiPanel !== "undefined") AiPanel.hide();
				if (msg.payload && typeof TranslatePanel !== "undefined") TranslatePanel.show(msg.payload);
				else activePanelRequestId = 0;
				break;

			case "showAiPanel":
				if (!acceptPanelMessage(msg)) break;
				ResultsPanel.hide();
				if (typeof TranslatePanel !== "undefined") TranslatePanel.hide();
				if (msg.payload && typeof AiPanel !== "undefined") AiPanel.show(msg.payload);
				else activePanelRequestId = 0;
				break;

			default: break;
		}
	}

	function acceptPanelMessage(msg: any): boolean
	{
		if (typeof msg.documentToken === "string" && msg.documentToken && msg.documentToken !== DOCUMENT_ID) {
			return false;
		}
		if (typeof msg.requestId !== "number") return true;
		const isLoading = !!(msg.payload && msg.payload.loading === true);
		if (isLoading) {
			activePanelRequestId = msg.requestId;
			return true;
		}
		if (msg.requestId !== activePanelRequestId) return false;
		activePanelRequestId = 0;
		return true;
	}

	function onPanelClosed(): void
	{
		if (!activePanelRequestId) return;
		activePanelRequestId = 0;
		try {
			const result = browser.runtime.sendMessage({ type: "cancelPanelRequest", documentToken: DOCUMENT_ID });
			if (result && typeof result.catch === "function") result.catch(() => {});
		} catch (error) { /* ignore */ }
	}

	window.addEventListener("sss-panel-closed", onPanelClosed);

	function copyToClipboardAsHtml()
	{
		// Serialize the selection ourselves and write it with the async Clipboard API so page
		// handlers on the copy event cannot strip the HTML flavors.
		ClipboardWriter.copySelection({ html: true }).then(
			copied => { if (!copied && DEBUG) { log("nothing to copy"); } },
			error => { console.warn("Snapopup Search: copy failed", error); }
		);
	}

	function copyToClipboardAsPlainText()
	{
		ClipboardWriter.copySelection({ html: false }).then(
			copied => { if (!copied && DEBUG) { log("nothing to copy"); } },
			error => { console.warn("Snapopup Search: copy failed", error); }
		);
	}

	// default error handler for promises
	function getErrorHandler(text: string): (reason: any) => void
	{
		if (DEBUG) {
			return error => { log(`${text} (${error})`); };
		} else {
			return undefined;
		}
	}

	function activate(_activationSettings: SSS.ActivationSettings, _isPageBlocked: boolean)
	{
		activationSettings = _activationSettings;
		isPageBlocked = _isPageBlocked === true;

		// Developer option: restore text selection and copying on sites that disable it.
		if (activationSettings.enableRestrictedSelectionCopy && !isPageBlocked) {
			ClipboardWriter.enableSelectionUnlock();
		} else {
			ClipboardWriter.disableSelectionUnlock();
		}

		// now register with events based on user settings

		if (!isPageBlocked)
		{
			if (activationSettings.popupLocation === SSS.PopupLocation.Cursor) {
				document.addEventListener("mousemove", onMouseUpdate);
				document.addEventListener("mouseenter", onMouseUpdate);
			}

			if (activationSettings.useEngineShortcutWithoutPopup) {
				document.documentElement.addEventListener("keydown", onKeyDown);
			}

			if (activationSettings.popupOpenBehaviour === SSS.PopupOpenBehaviour.Auto || activationSettings.popupOpenBehaviour === SSS.PopupOpenBehaviour.HoldAlt) {
				selectionchange.start();
				document.addEventListener("customselectionchange", onSelectionChange);
			}
			else if (activationSettings.popupOpenBehaviour === SSS.PopupOpenBehaviour.MiddleMouse) {
				document.addEventListener("mousedown", onMouseDown);
				document.addEventListener("mouseup", onMouseUp);
			}
		}

		// Pre-warm only the top frame, during idle time, to keep page-load overhead small.
		if (!isPageBlocked && activationSettings.prewarmResultsPanel === true) {
			scheduleResultsPanelPrewarm();
		} else {
			cancelResultsPanelPrewarm();
			ResultsPanel.dispose();
		}

		if (DEBUG) { log("content script activated, url: " + window.location.href.substr(0, 40)); }
	}

	function scheduleResultsPanelPrewarm()
	{
		if (resultsPanelPrewarmHandle !== null) return;
		if (window !== window.top) return;

		const run = () => {
			resultsPanelPrewarmHandle = null;
			if (activationSettings && activationSettings.prewarmResultsPanel === true && !isPageBlocked) {
				ResultsPanel.prewarm();
			}
		};

		const idleApi = (window as any).requestIdleCallback;
		if (typeof idleApi === "function") {
			resultsPanelPrewarmUsesIdle = true;
			resultsPanelPrewarmHandle = idleApi(run, { timeout: 1500 });
		} else {
			resultsPanelPrewarmUsesIdle = false;
			resultsPanelPrewarmHandle = window.setTimeout(run, 150);
		}
	}

	function cancelResultsPanelPrewarm()
	{
		if (resultsPanelPrewarmHandle === null) return;
		const cancelIdle = (window as any).cancelIdleCallback;
		if (resultsPanelPrewarmUsesIdle && typeof cancelIdle === "function") {
			cancelIdle(resultsPanelPrewarmHandle);
		} else {
			clearTimeout(resultsPanelPrewarmHandle);
		}
		resultsPanelPrewarmHandle = null;
	}

	function deactivate()
	{
		activationGeneration++;
		clearPendingShortcut();
		clearPopupShowTimeout();
		activePanelRequestId = 0;
		// unregister with all events

		document.removeEventListener("mousemove", onMouseUpdate);
		document.removeEventListener("mouseenter", onMouseUpdate);
		document.removeEventListener("mousedown", onMouseDown);
		document.removeEventListener("mouseup", onMouseUp);

		document.removeEventListener("customselectionchange", onSelectionChange);
		selectionchange.stop();

		document.documentElement.removeEventListener("keydown", onKeyDown);
		document.documentElement.removeEventListener("mousedown", maybeHidePopup);

		window.removeEventListener("scroll", maybeHidePopup);

		// remove the popup from the page (other listeners in the popup are destroyed along with their objects)
		if (popup !== null) {
			popup.hide();	// clears the maximum lifetime timer and cancels running animations
			document.documentElement.removeChild(popup);
			popup = null;
		}

		cancelResultsPanelPrewarm();
		ClipboardWriter.disableSelectionUnlock();
		ResultsPanel.hide();
		ResultsPanel.dispose();
		if (typeof TranslatePanel !== "undefined") {
			TranslatePanel.hide();
			TranslatePanel.dispose();
		}
		if (typeof AiPanel !== "undefined") {
			AiPanel.hide();
			AiPanel.dispose();
		}

		// also clear any previously saved settings
		activationSettings = null;
		isPageBlocked = false;
		settings = null;

		if (DEBUG) { log("content script deactivated"); }
	}

	function onSelectionChange(ev: selectionchange.CustomSelectionChangeEvent)
	{
		// The notification is synthetic; only consume ones created from trusted input.
		if (!selectionchange.consumeUserSelectionChange(ev)) return;

		if (popup && popup.isReceiverOfEvent(ev.event)) return;

		if (activationSettings.popupOpenBehaviour === SSS.PopupOpenBehaviour.Auto && activationSettings.popupDelay > 0)
		{
			clearPopupShowTimeout();
			const generation = activationGeneration;

			if (saveCurrentSelection()) {
				popupShowTimeout = window.setTimeout(() => {
					popupShowTimeout = null;
					if (generation !== activationGeneration || activationSettings === null || isPageBlocked) return;
					showPopupForSelection(ev, false);
				}, activationSettings.popupDelay);	// use "window.setTimeout" to avoid problems with TS type definitions
			}
		}
		else
		{
			if (saveCurrentSelection()) {
				showPopupForSelection(ev, false);
			}
		}
	}

	// called whenever selection changes or when we want to force the popup to appear for the current selection
	function showPopupForSelection(ev: Event, isForced: boolean)
	{
		clearPopupShowTimeout();

		if (settings !== null) {
			// if we have settings already, use them...
			tryShowPopup(ev, isForced);
		} else {
			// ...otherwise ask the background script for all needed settings, store them, and THEN try to show the popup
			acquireSettings(() => tryShowPopup(ev, isForced));
		}
	}

	function acquireSettings(onSettingsAcquired: () => void)
	{
		const generation = activationGeneration;
		browser.runtime.sendMessage(new GetPopupSettingsMessage()).then(
			popupSettings => {
				if (generation !== activationGeneration || !document.defaultView || !popupSettings || !popupSettings.settings) return;
				settings = popupSettings.settings;
				sssIcons = popupSettings.sssIcons;
				onSettingsAcquired();
			},
			getErrorHandler("Error sending getPopupSettings message from content script.")
		);
	}

	function clearPopupShowTimeout()
	{
		if (popupShowTimeout !== null) {
			clearTimeout(popupShowTimeout);
			popupShowTimeout = null;
		}
	}

	const IMAGE_EXTENSION_REGEX = /\.(?:jpe?g|png|gif|webp|bmp|svg|avif|ico|jfif|tiff?)$/i;

	function isImageFileUrl(value: string): boolean
	{
		if (!value) return false;
		try {
			const url = new URL(value, document.baseURI);
			if (url.protocol !== "http:" && url.protocol !== "https:") return false;
			return IMAGE_EXTENSION_REGEX.test(url.pathname);
		} catch (e) {
			return false;
		}
	}

	function getImageElementUrl(img: HTMLImageElement): string | null
	{
		const candidates = [
			img.currentSrc,
			img.src,
			img.getAttribute("src"),
			img.getAttribute("data-src"),
			img.getAttribute("data-original"),
		];
		for (const candidate of candidates) {
			if (!candidate || !candidate.trim()) continue;
			try {
				const resolved = new URL(candidate.trim(), document.baseURI).href;
				if (/^https?:\/\//i.test(resolved)) return resolved;
			} catch (e) { /* try next candidate */ }
		}
		return null;
	}

	function findImageUrlInText(text: string): string | null
	{
		if (!text) return null;
		const matches = text.match(/(?:https?:\/\/|www\.)[^\s<>"'`]+/gi) || [];
		for (const raw of matches) {
			const candidate = raw.replace(/[)\]}>.,;!?，。；！？）】》]+$/g, "");
			const normalized = /^www\./i.test(candidate) ? "https://" + candidate : candidate;
			if (isImageFileUrl(normalized)) {
				try { return new URL(normalized, document.baseURI).href; } catch (e) { /* ignore invalid url */ }
			}
		}
		return null;
	}

	function findImageUrlForSelection(selectionData: SelectionData): string | null
	{
		if (selectionData.isInInputField) {
			return findImageUrlInText(selectionData.text || selectionData.unprocessedText || "");
		}
		const selectionObject = selectionData.selection;
		if (selectionObject && selectionObject.rangeCount > 0) {
			for (let i = 0; i < selectionObject.rangeCount; i++) {
				const range = selectionObject.getRangeAt(i);
				const ancestor = range.commonAncestorContainer;
				const ancestorElement = ancestor && ancestor.nodeType === 1 ? ancestor as Element : ancestor ? ancestor.parentElement : null;
				if (ancestorElement && ancestorElement.tagName === "IMG") {
					const src = getImageElementUrl(ancestorElement as HTMLImageElement);
					if (src) return src;
				}
				const linkedImageAnchor = ancestorElement ? ancestorElement.closest("a[href]") : null;
				if (linkedImageAnchor && isImageFileUrl(linkedImageAnchor.getAttribute("href"))) {
					try { return new URL(linkedImageAnchor.getAttribute("href"), document.baseURI).href; } catch (e) { /* ignore invalid url */ }
				}
				try {
					const fragment = range.cloneContents();
					const images = fragment.querySelectorAll("img");
					for (let j = 0; j < images.length; j++) {
						const src = getImageElementUrl(images[j] as HTMLImageElement);
						if (src) return src;
					}
					const anchors = fragment.querySelectorAll("a[href]");
					for (let j = 0; j < anchors.length; j++) {
						const href = (anchors[j] as HTMLAnchorElement).href;
						if (isImageFileUrl(href)) return href;
					}
				} catch (e) { /* ignore restricted ranges */ }
			}
		}
		return findImageUrlInText(selectionData.text || selectionData.unprocessedText || "");
	}

	function saveCurrentSelection()
	{
		selection.imageUrl = null;
		selection.selection = null;
		const elem: Element = document.activeElement;

		if (elem instanceof HTMLTextAreaElement || (elem instanceof HTMLInputElement && elem.type !== "password"))
		{
			selection.isInInputField = true;

			// for editable fields, getting the selected text is different
			selection.unprocessedText = (elem as HTMLTextAreaElement).value.substring(elem.selectionStart, elem.selectionEnd);
			selection.element = elem;
		}
		else
		{
			selection.isInInputField = false;

			// get selection, but exit if there's no text selected after all
			const selectionObject = window.getSelection();
			if (selectionObject === null) return false;

			let selectedText = selectionObject.toString();

			// if selection.toString() is empty, try to get string from the ranges instead (this can happen!)
			if (selectedText.length === 0)
			{
				selectedText = "";
				for (let i = 0; i < selectionObject.rangeCount; i++) {
					selectedText += selectionObject.getRangeAt(i).toString();
				}
			}

			selection.unprocessedText = selectedText;
			selection.selection = selectionObject;
		}

		selection.unprocessedText = selection.unprocessedText.trim();

		let text = selection.unprocessedText;
		text = text.replace(/[\r\n]+/g, " ");	// replace newlines with spaces
		text = text.replace(/\s\s+/g, " ");		// replace consecutive whitespaces
		selection.text = text;
		selection.imageUrl = findImageUrlForSelection(selection);

		return selection.text.length > 0 || !!selection.imageUrl;
	}

	// shows the popup if the conditions are proper, according to settings
	function tryShowPopup(ev: Event, isForced: boolean)
	{
		if (activationSettings === null || isPageBlocked || !settings) return;
		// [TypeScript]: Usually we would check for the altKey only if "ev instanceof selectionchange.CustomSelectionChangeEvent",
		// but ev has an undefined class type in pages outside the options page, so it doesn't match. We use ev["altKey"].
		if (settings.popupOpenBehaviour === SSS.PopupOpenBehaviour.HoldAlt && !ev["altKey"]) return;

		if (settings.popupOpenBehaviour === SSS.PopupOpenBehaviour.Auto && !selection.imageUrl)
		{
			if ((settings.minSelectedCharacters > 0 && selection.text.length < settings.minSelectedCharacters)
			 || (settings.maxSelectedCharacters > 0 && selection.text.length > settings.maxSelectedCharacters))
			{
				return;
			}
		}

		if (!isForced)
		{
			// If showing popup for editable fields is not allowed, check if selection is in an editable field.
			if (!settings.allowPopupOnEditableFields)
			{
				if (selection.isInInputField) return;
				// even if this is not an input field, don't show popup in contentEditable elements, such as Gmail's compose window
				if (isInContentEditableField(selection.selection.anchorNode)) return;
			}
			// If editable fields are allowed, they are still not allowed for keyboard selections
			else
			{
				if (!ev["isMouse"] && selection.selection && isInContentEditableField(selection.selection.anchorNode)) return;
			}
		}

		if (settings.autoCopyToClipboard === SSS.AutoCopyToClipboard.Always
		|| (settings.autoCopyToClipboard === SSS.AutoCopyToClipboard.NonEditableOnly
			&& !selection.isInInputField
			&& (!selection.selection || !isInContentEditableField(selection.selection.anchorNode))))
		{
			if (DEBUG) { log("auto copied to clipboard: " + selection.text); }
			ClipboardWriter.copySelection({ html: true });
		}

		if (DEBUG) { log("showing popup, previous value was: " + popup); }

		if (popup === null) {
			popup = createPopup(settings);
		}

		if (settings.showSelectionTextField === true)
		{
			popup.setInputFieldText(selection.text);

			if (isForced) {	// if forced by keyboard, focus the text field
				setTimeout(() => popup.setFocusOnInputFieldText(), 0);
			}
		}

		popup.setImageSearchUrl(settings.enableImageSearch === true ? selection.imageUrl : null);
		popup.show();	// call "show" first so that popup size calculations are correct in setPopupPosition
		popup.setPopupPosition(settings, selection, mousePositionX, mousePositionY);

		if (settings.popupAnimationDuration > 0) {
			popup.playAnimation(settings);
		}
	}

	// Reads the page's declared theme color so the popup highlight color can follow it when the user
	// enables "adaptHighlightColorToPageTheme". Returns null when the page declares no usable color.
	function getPageThemeColor(): string | null
	{
		try {
			const metas = document.querySelectorAll('meta[name="theme-color"]');
			for (let i = 0; i < metas.length; i++) {
				const meta = metas[i];
				const media = (meta.getAttribute("media") || "").trim();
				if (media && typeof window.matchMedia === "function" && !window.matchMedia(media).matches) continue;
				const content = (meta.getAttribute("content") || "").trim();
				if (content && typeof CSS !== "undefined" && CSS.supports("color", content)) {
					return content;
				}
			}
			const tile = document.querySelector('meta[name="msapplication-TileColor"]');
			const tileContent = tile ? (tile.getAttribute("content") || "").trim() : "";
			if (tileContent && typeof CSS !== "undefined" && CSS.supports("color", tileContent)) {
				return tileContent;
			}
		} catch (e) { /* ignore malformed metas */ }
		return null;
	}

	function applyPageThemeColors(settings: SSS.Settings): SSS.Settings
	{
		const adaptHighlight = settings.adaptHighlightColorToPageTheme === true;
		const adaptBorder = settings.popupBorderFollowThemeColor === true;
		if (!adaptHighlight && !adaptBorder) return settings;
		const themeColor = getPageThemeColor();
		if (!themeColor) return settings;	// fall back to the configured highlight/border colors
		const adapted = Object.assign({}, settings);
		if (adaptHighlight) adapted.popupHighlightColor = themeColor;
		if (adaptBorder) adapted.popupBorderColor = themeColor;
		return adapted;
	}

	function createPopup(settings: SSS.Settings): PopupCreator.SSSPopup
	{
		const popup = new PopupCreator.SSSPopup(applyPageThemeColors(settings), sssIcons);

		popup.onStylesLoaded = () => {
			if (!popup.isShown()) return;
			if (!selection.isInInputField && selection.selection.rangeCount === 0) {
				popup.hide();
				return;
			}
			popup.setPopupPosition(settings, selection, mousePositionX, mousePositionY);
		};
		document.documentElement.appendChild(popup);

		// register popup events
		if (!settings.useEngineShortcutWithoutPopup) {	// if we didn't register the keydown listener before, do it now
			document.documentElement.addEventListener("keydown", onKeyDown);
		}
		document.documentElement.addEventListener("mousedown", maybeHidePopup);	// hide popup from a press down anywhere...
		popup.addEventListener("mousedown", ev => ev.stopPropagation());	// ...except on the popup itself

		if (settings.hidePopupOnPageScroll) {
			window.addEventListener("scroll", maybeHidePopup);
		}

		return popup;
	}

	function getSettings(): SSS.Settings
	{
		return settings;
	}

	function getIcons(): { [id: string] : SSS.SSSIconDefinition; }
	{
		return sssIcons;
	}

	function isInContentEditableField(node): boolean
	{
		// to find if this element is editable, we go up the hierarchy until an element that specifies "isContentEditable" (or the root)
		for (let elem = node; elem !== document; elem = elem.parentNode)
		{
			const concreteElem = elem as HTMLElement;
			if (concreteElem.isContentEditable === undefined) {
				continue;		// check parent for value
			}
			return concreteElem.isContentEditable;
		}

		return false;
	}

	function isAnyEditableFieldFocused()
	{
		const elem: Element = document.activeElement;
		return elem instanceof HTMLTextAreaElement || (elem instanceof HTMLInputElement && elem.type !== "password") || isInContentEditableField(elem);
	}

	// Shortcut strings are one character for a single-press shortcut (e.g. "G") or the same
	// character twice for a double-tap shortcut (e.g. "GG"). Imported values are compared in uppercase.
	function normalizeShortcutKey(key: string): string
	{
		return typeof key === "string" ? key.toUpperCase() : "";
	}

	function isDoubleTapShortcut(shortcut: string): boolean
	{
		const normalized = normalizeShortcutKey(shortcut);
		return normalized.length === 2 && normalized[0] === normalized[1];
	}

	function clearPendingShortcut()
	{
		if (pendingShortcutTimer !== null) {
			clearTimeout(pendingShortcutTimer);
			pendingShortcutTimer = null;
		}
		pendingShortcutKey = null;
	}

	function hasShortcutStartingWith(key: string): boolean
	{
		if (settings === null) return false;
		const normalized = normalizeShortcutKey(key);
		if (!normalized) return false;
		return settings.searchEngines.some(e => {
			const shortcut = normalizeShortcutKey(e.shortcut);
			if (shortcut.length === 1) return shortcut === normalized;
			return isDoubleTapShortcut(shortcut) && shortcut[0] === normalized;
		});
	}

	function triggerEngineShortcut(engine: SSS.SearchEngine)
	{
		if (!engine || settings === null) return;
		const message = createSearchMessage(engine, settings);
		message.openingBehaviour = settings.shortcutBehaviour;
		message.button = 0;
		browser.runtime.sendMessage(message);
	}

	// Returns "triggered" when an engine was activated, "pending" while waiting for a possible
	// second tap, or "none" when the key is not assigned to any engine.
	function tryTriggerShortcut(key: string): "triggered" | "pending" | "none"
	{
		if (settings === null) return "none";
		const normalized = normalizeShortcutKey(key);
		let singleEngine: SSS.SearchEngine = null;
		let doubleEngine: SSS.SearchEngine = null;
		for (const engine of settings.searchEngines) {
			const shortcut = normalizeShortcutKey(engine.shortcut);
			if (!shortcut) continue;
			if (shortcut === normalized) {
				singleEngine = engine;
			} else if (isDoubleTapShortcut(shortcut) && shortcut[0] === normalized) {
				doubleEngine = engine;
			}
		}

		if (!singleEngine && !doubleEngine) {
			if (pendingShortcutKey !== null) clearPendingShortcut();
			return "none";
		}

		if (doubleEngine) {
			if (pendingShortcutKey === normalized) {
				// Second tap inside the double-tap window: fire the double-tap engine (or the
				// single-key engine for the same letter when both are assigned).
				clearPendingShortcut();
				triggerEngineShortcut(doubleEngine);
				return "triggered";
			}
			clearPendingShortcut();
			pendingShortcutKey = normalized;
			const shortcutGeneration = activationGeneration;
			pendingShortcutTimer = window.setTimeout(() => {
				pendingShortcutTimer = null;
				if (pendingShortcutKey !== normalized) return;
				pendingShortcutKey = null;
				if (shortcutGeneration !== activationGeneration || activationSettings === null || isPageBlocked) return;
				// A single-key engine for the same letter waits for the double-tap window; if no
				// second tap arrives, it fires when the window expires.
				if (singleEngine && settings !== null) {
					triggerEngineShortcut(singleEngine);
					if (settings.hidePopupOnSearch) maybeHidePopup();
				}
			}, DOUBLE_TAP_SHORTCUT_INTERVAL_MS);
			return "pending";
		}

		clearPendingShortcut();
		triggerEngineShortcut(singleEngine);
		return "triggered";
	}

	function onKeyDown(ev: KeyboardEvent & { originalTarget: Element })
	{
		if (!ev.isTrusted) return;
		const rawTarget = ev.originalTarget || (popup && popup.isReceiverOfEvent(ev) && popup.getFocusedElement()) || ev.composedPath()[0];
		const eventTarget = rawTarget instanceof Element ? rawTarget : rawTarget instanceof Node ? rawTarget.parentElement : null;
		if (!eventTarget) return;

		// Check if the user pressed a shortcut.
		// The popup must be visible, unless 'Always enable shortcuts' is checked.

		const isPopupVisible = popup !== null && popup.isShown();

		if (!ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey	// modifiers are not supported right now
			&& !isAnyEditableFieldFocused())							// shortcuts are disabled in editable fields
		{
			if ((isPopupVisible && !eventTarget.classList.contains("sss-input-field"))
				|| (activationSettings.useEngineShortcutWithoutPopup && saveCurrentSelection()))	// if outside popup, ensure a selection exists, otherwise we crash later
			{
				if (settings !== null) {
					const result = tryTriggerShortcut(ev.key);
					if (result === "pending") return;	// keep the popup open while waiting for the second tap
				} else {
					acquireSettings(() => {
						if (tryTriggerShortcut(ev.key) === "triggered" && settings && settings.hidePopupOnSearch) maybeHidePopup();
					});
				}
			}
		}

		// The code below should only work if the popup is showing.
		if (!isPopupVisible) return;

		// Loop the icons using "Tab"
		if (ev.key === "Tab")
		{
			const icons = popup.enginesContainer.querySelectorAll("img");
			const firstIcon = icons[0] as HTMLImageElement;
			const lastIcon = icons[icons.length - 1] as HTMLImageElement;

			// Focus the first icon for the first time, as well as after the last one so as to keep looping them.
			if (document.activeElement.nodeName !== "SSS-POPUP" || eventTarget === lastIcon) {
				firstIcon.focus();
				ev.preventDefault();
				return;
			}
		}

		// if pressing the enter key
		if (ev.keyCode == 13 && popup.isReceiverOfEvent(ev))
		{
			let engine;
			let openingBehaviour;

			// if we're inside the popup's text field, grab the first user-defined engine and search using that
			if (eventTarget.nodeName === "INPUT") {
				engine = settings.searchEngines.find(e => e.type !== SSS.SearchEngineType.SSS);
				openingBehaviour = SSS.OpenResultBehaviour.NewBgTab;	// for now, using enter is the same as ctrl-clicking
			} else {
				// if cycling the icons using "tab", grab the focused icon
				const engineIndex = [...popup.enginesContainer.children].findIndex(item => item === eventTarget || item.contains(eventTarget));
				engine = settings.searchEngines[engineIndex];
				openingBehaviour = settings.shortcutBehaviour;
			}

			if (engine && engine.type === SSS.SearchEngineType.Group && eventTarget.nodeName !== "INPUT") {
				ev.preventDefault();
				popup.toggleGroupMenuForEngine(engine as SSS.SearchEngine_Group);
				return;
			}

			const message = createSearchMessage(engine, settings);
			message.openingBehaviour = openingBehaviour;
			message.button = 0;
			browser.runtime.sendMessage(message);
		}
		else
		{
			maybeHidePopup(ev);
		}
	}

	export function maybeHidePopup(ev?: Event)
	{
		if (ev && !ev.isTrusted) return;

		if (popup === null) return;

		if (ev)
		{
			if (ev instanceof KeyboardEvent)
			{
				// these keys shouldn't hide the popup
				if (ev.keyCode == 16) return;	// shift
				if (ev.keyCode == 17) return;	// ctrl
				if (ev.keyCode == 18) return;	// alt
				if (ev.keyCode == 224) return;	// mac cmd (224 only on Firefox)

				if (ev.keyCode == 27) {	// escape closes an open dropdown first, otherwise hides the popup
					clearPendingShortcut();
					if (popup.hasOpenMenus()) {
						popup.closeMenus();
						return;
					}
					popup.hide();
					return;
				}

				// if event is a keydown on the text field, don't hide
				if (popup.isReceiverOfEvent(ev)) return;

				// Pressing a shortcut key should be treated as a click to an icon.
				// So we should only hide the popup when the user presses a shortcut key if
				// hidePopupOnSearch is true.
				if (!settings.hidePopupOnSearch && (hasShortcutStartingWith(ev.key) || pendingShortcutKey !== null)) return;
			}

			// if we pressed with right mouse button and that isn't supposed to hide the popup, don't hide
			if (ev instanceof MouseEvent && ev.button === 2 && settings && settings.hidePopupOnRightClick === false) return;
		}

		clearPendingShortcut();
		popup.hide();
	}

	function onMouseUpdate(ev: MouseEvent)
	{
		mousePositionX = ev.pageX;
		mousePositionY = ev.pageY;
	}

	function onSearchEngineClick(ev: MouseEvent, engine: SSS.SearchEngine, settings: SSS.Settings, multi: boolean = false, deferHide: boolean = false)
	{
		if (!ev.isTrusted) return;

		// if using middle mouse and can't, early out so we don't hide popup
		if (ev.button === 1 && !canMiddleClickEngine) return;

		if (settings.hidePopupOnSearch && !deferHide) {
			// If we hide the popup *immediately* and this is a right click,
			// it will consequently be detected on whatever's behind the popup
			// and call the context menu, which we don't want.
			setTimeout(() => maybeHidePopup(), 0);
		}

		if (ev.button === 0 || ev.button === 1 || ev.button === 2)
		{
			const message: EngineClickMessage = createSearchMessage(engine, settings);
			message.button = ev.button;
			message.multi = multi === true;

			if (ev[selectionchange.modifierKey]) {
				message.openingBehaviour = SSS.OpenResultBehaviour.NewBgTab;
			} else if (ev.button === 0) {
				message.openingBehaviour = settings.mouseLeftButtonBehaviour;
			} else if (ev.button === 1) {
				message.openingBehaviour = settings.mouseMiddleButtonBehaviour;
			} else {
				message.openingBehaviour = settings.mouseRightButtonBehaviour;
			}

			browser.runtime.sendMessage(message);
		}
	}

	function onImageSearchClick(ev: MouseEvent, engine: SSS.ImageSearchEngine, settings: SSS.Settings, imageUrl: string, multi: boolean = false, deferHide: boolean = false)
	{
		if (!ev.isTrusted || !engine || !imageUrl) return;

		// Same middle-click guard and opening behaviour logic as normal text engines.
		if (ev.button === 1 && !canMiddleClickEngine) return;

		if (settings.hidePopupOnSearch && !deferHide) {
			setTimeout(() => maybeHidePopup(), 0);
		}

		if (ev.button === 0 || ev.button === 1 || ev.button === 2)
		{
			const message = new ImageSearchClickMessage();
			message.engineId = engine.id;
			message.imageUrl = imageUrl;
			message.href = window.location ? window.location.href : "";
			message.multi = multi === true;

			if (ev[selectionchange.modifierKey]) {
				message.openingBehaviour = SSS.OpenResultBehaviour.NewBgTab;
			} else if (ev.button === 0) {
				message.openingBehaviour = settings.mouseLeftButtonBehaviour;
			} else if (ev.button === 1) {
				message.openingBehaviour = settings.mouseMiddleButtonBehaviour;
			} else {
				message.openingBehaviour = settings.mouseRightButtonBehaviour;
			}

			browser.runtime.sendMessage(message);
		}
	}

	function onSubmenuEngineClick(engine: SSS.SearchEngine, settings: SSS.Settings)
	{
		if (!engine) return;
		if (settings.hidePopupOnSearch) {
			setTimeout(() => maybeHidePopup(), 0);
		}
		const message = createSearchMessage(engine, settings);
		message.openingBehaviour = settings.mouseLeftButtonBehaviour;
		message.button = 0;
		browser.runtime.sendMessage(message);
	}

	function createSearchMessage(engine: SSS.SearchEngine, settings: SSS.Settings): EngineClickMessage
	{
		const message = new EngineClickMessage();
		// Due to shortcuts, we can search without a popup, so we only get the input field contents if popup is not null.
		message.selection = popup !== null && settings.showSelectionTextField === true ? popup.getInputFieldText() : selection.text;
		message.engineId = engine?.uniqueId;
		message.button = 0;

		if (window.location) {
			message.href = window.location.href;
		}

		return message;
	}

	function onMouseDown(ev: MouseEvent)
	{
		if (!ev.isTrusted) return;

		if (ev.button !== 1) return;

		const selection: Selection = window.getSelection();

		// for selections inside editable elements
		const elem: Element = document.activeElement;

		if (elem instanceof HTMLTextAreaElement || (elem instanceof HTMLInputElement && elem.type !== "password")) {
			if (forceSelectionIfWithinRect(ev, elem.getBoundingClientRect())) {
				return false;
			}
		}

		// for normal text selections
		for (let i = 0; i < selection.rangeCount; ++i)
		{
			const range: Range = selection.getRangeAt(i); // get the text range
			const bounds: ClientRect | DOMRect = range.getBoundingClientRect();
			if (bounds.width > 0 && bounds.height > 0 && forceSelectionIfWithinRect(ev, bounds)) {
				return false;
			}
		}
	}

	function onMouseUp(ev: MouseEvent)
	{
		if (!ev.isTrusted) return;

		if (ev.button === 1) {
			// return value to normal to allow clicking engines again with middle mouse
			canMiddleClickEngine = true;
		}
	}

	// if ev position is within the given rect plus margin, try to show popup for the selection
	function forceSelectionIfWithinRect(ev: MouseEvent, rect: ClientRect | DOMRect)
	{
		const margin = activationSettings.middleMouseSelectionClickMargin;

		if (ev.clientX > rect.left - margin && ev.clientX < rect.right + margin
		 && ev.clientY > rect.top - margin  && ev.clientY < rect.bottom + margin)
		{
			// We got it! Event shouldn't do anything else.
			ev.preventDefault();
			ev.stopPropagation();

			if (saveCurrentSelection()) {
				ev["isMouse"] = true;
				showPopupForSelection(ev, false);
			}

			// blocks same middle click from triggering popup on down and then a search on up (on an engine icon)
			canMiddleClickEngine = false;
			return true;
		}
		return false;
	}
}

namespace PopupCreator
{
	export let onSearchEngineClick = null;
	export let onSubmenuEngineClick: (engine: SSS.SearchEngine, settings: SSS.Settings) => void = null;
	export let onImageSearchClick: (ev: MouseEvent, engine: SSS.ImageSearchEngine, settings: SSS.Settings, imageUrl: string, multi?: boolean, deferHide?: boolean) => void = null;
	const VIEWPORT_MARGIN = 5;
	const SUBMENU_HOVER_DELAY_MS = 120;
	const DEFAULT_LONG_PRESS_DURATION_MS = 1500;
	const GENERIC_ENGINE_ICON_PATH = "res/sss-engine-icons/generic-engine.svg";

	function getLongPressDurationMs(settings: SSS.Settings): number
	{
		const seconds = Number(settings.longPressDurationSeconds);
		const safeSeconds = Number.isFinite(seconds) ? Math.max(0.3, Math.min(10, seconds)) : 1.5;
		return Math.round(safeSeconds * 1000);
	}

	function getPopupInputColor(settings: SSS.Settings): string
	{
		const value = typeof settings.popupInputColor === "string" ? settings.popupInputColor.trim() : "";
		return /^#[0-9a-fA-F]{3,8}$/.test(value) ? value : "#DEDDEB";
	}

	function createLongPressRing(item: HTMLElement): SVGSVGElement
	{
		const svgNS = "http://www.w3.org/2000/svg";
		const ring = document.createElementNS(svgNS, "svg");
		ring.setAttribute("class", "sss-longpress-ring");
		ring.setAttribute("viewBox", "0 0 36 36");
		ring.setAttribute("aria-hidden", "true");

		const track = document.createElementNS(svgNS, "circle");
		track.setAttribute("class", "sss-longpress-track");
		track.setAttribute("cx", "18");
		track.setAttribute("cy", "18");
		track.setAttribute("r", "16");
		ring.appendChild(track);

		const bar = document.createElementNS(svgNS, "circle");
		bar.setAttribute("class", "sss-longpress-bar");
		bar.setAttribute("cx", "18");
		bar.setAttribute("cy", "18");
		bar.setAttribute("r", "16");
		ring.appendChild(bar);

		item.appendChild(ring);
		return ring;
	}

	// Icon sources that can be displayed without any network request.
	function isLocalIconSource(source: string): boolean
	{
		return typeof source === "string" && (source.startsWith("data:image/") || source.startsWith(browser.runtime.getURL("")));
	}

	// Chrome does not expose a custom-element registry in its isolated content world.
	// Return a real DOM host from super(), then add our methods to that element.
	const PopupElement = function () { return document.createElement("sss-popup"); } as unknown as typeof HTMLElement;
	PopupElement.prototype = HTMLElement.prototype;

	function normalizePopupVisualStyle(style: string): string
	{
		if (style === "expressive") return SSS.PopupVisualStyle.M3Glass;
		if (style === "classic") return SSS.PopupVisualStyle.Glass;
		if (style === SSS.PopupVisualStyle.M3Glass || style === SSS.PopupVisualStyle.M3 || style === SSS.PopupVisualStyle.Glass) return style;
		return SSS.PopupVisualStyle.M3Glass;
	}

	// Popup entrance easing presets. The cubic-bezier curves come from easings.net (ai/easings.net):
	// easeOutQuint, easeOutExpo, easeOutCubic and easeOutBack; the last one is Material 3's
	// "emphasized" curve. "custom" lets the user type any CSS <easing-function>.
	const POPUP_EASING_PRESETS: { [id: string]: string } = {
		"ease-out-quint": "cubic-bezier(0.22, 1, 0.36, 1)",
		"ease-out-expo": "cubic-bezier(0.16, 1, 0.3, 1)",
		"ease-out-cubic": "cubic-bezier(0.33, 1, 0.68, 1)",
		"ease-out-back": "cubic-bezier(0.34, 1.56, 0.64, 1)",
		"m3-emphasized": "cubic-bezier(0.05, 0.7, 0.1, 1)",
		"linear": "linear",
	};
	const DEFAULT_POPUP_EASING = POPUP_EASING_PRESETS["ease-out-quint"];

	function isValidPopupEasing(value: string): boolean
	{
		if (typeof value !== "string") return false;
		const trimmed = value.trim();
		if (trimmed.length === 0 || trimmed.length > 200) return false;
		try {
			return typeof CSS !== "undefined" && typeof CSS.supports === "function"
				&& CSS.supports("animation-timing-function", trimmed);
		} catch (e) {
			return false;
		}
	}

	function getPopupAnimationEasing(settings: SSS.Settings): string
	{
		if (settings.popupAnimationEasing === SSS.PopupAnimationEasing.Custom) {
			const custom = (settings.popupAnimationCustomEasing || "").trim();
			return isValidPopupEasing(custom) ? custom : DEFAULT_POPUP_EASING;
		}
		const preset = POPUP_EASING_PRESETS[settings.popupAnimationEasing];
		return preset || DEFAULT_POPUP_EASING;
	}

	export class SSSPopup extends PopupElement
	{
		content: HTMLDivElement;
		inputField: HTMLInputElement;
		enginesContainer: HTMLDivElement;
		private popupStyle: HTMLLinkElement;
		private popupShadowRoot: ShadowRoot;
		onStylesLoaded: () => void = () => {};
		private popupCSS: string;
		private customPopupCSS: string;
		private stylesFailed = false;
		private appliedSheet: CSSStyleSheet | null = null;
		private focusInputAfterStyles = false;
		private lifetimeTimer: number | null = null;
		private maxLifetimeSeconds = 0;
		private popupAnimation: Animation | null = null;
		private settings: SSS.Settings;
		private openMenus: HTMLDivElement[] = [];
		private imageRow: HTMLDivElement;
		private imageEnginesContainer: HTMLDivElement;
		private imageDivider: HTMLDivElement;
		private imageSearchUrl: string = null;
		private activeLongPressCancel: (() => void) | null = null;

		constructor(settings: SSS.Settings, sssIcons: { [id: string] : SSS.SSSIconDefinition; })
		{
			super();

			Object.setPrototypeOf(this, SSSPopup.prototype);	// needed so that instanceof and casts work
			this.settings = settings;

			const shadowRoot = this.popupShadowRoot = this.attachShadow({mode: "closed"});

			// Three visual tiers: "m3-glass" (Material 3 + glass blur), "m3" (solid Material 3) and
			// "glass" (classic layout + glass blur). Legacy stored values are migrated by the
			// background script; normalizePopupVisualStyle also covers the brief window before that.
			const visualStyle = normalizePopupVisualStyle(settings.popupVisualStyle);
			this.popupCSS = visualStyle === SSS.PopupVisualStyle.Glass
				? this.generateStylesheet(settings, true)
				: this.generateExpressiveStylesheet(settings, visualStyle === SSS.PopupVisualStyle.M3Glass);

			const rawLifetime = Number(settings.popupMaxLifetimeSeconds);
			this.maxLifetimeSeconds = Number.isFinite(rawLifetime) ? Math.max(0, Math.round(rawLifetime)) : 30;
			this.customPopupCSS = settings.useCustomPopupCSS ? settings.customPopupCSS : "";
			this.popupStyle = this.createStylesheetLink();
			shadowRoot.appendChild(this.popupStyle);

			// create popup parent (will contain all icons)
			this.content = document.createElement("div");
			this.content.style.setProperty("visibility", "hidden");
			this.content.classList.add("sss-content");
			shadowRoot.appendChild(this.content);

			// The image search row is always inserted first so it stays at the very top, regardless of
			// whether the selection text field is configured above or below the engine icons.
			this.createImageSearchRow(settings);

			if (settings.showSelectionTextField)
			{
				this.inputField = document.createElement("input");
				this.inputField.type = "text";
				this.inputField.classList.add("sss-input-field");
				this.content.appendChild(this.inputField);
			}

			if (this.inputField && settings.selectionTextFieldLocation === SSS.SelectionTextFieldLocation.Top) {
				this.content.appendChild(this.inputField);
			}

			this.enginesContainer = document.createElement("div");
			this.enginesContainer.classList.add("sss-engines");
			this.content.appendChild(this.enginesContainer);

			if (this.inputField && settings.selectionTextFieldLocation === SSS.SelectionTextFieldLocation.Bottom) {
				this.content.appendChild(this.inputField);
			}

			this.content.addEventListener("mousedown", ev => {
				if (this.openMenus.length === 0) return;
				const target = ev.target as Element;
				if (target && typeof target.closest === "function"
					&& (target.closest(".sss-dropdown-menu") || target.closest(".sss-engine-group"))) {
					return;
				}
				this.closeMenus();
			});

			this.createPopupContent(settings, sssIcons);
			// Ensure the image row remains the first element even if anything else was prepended later.
			if (this.imageRow && this.content.firstChild !== this.imageRow) {
				this.content.insertBefore(this.imageRow, this.content.firstChild);
			}
		}

		private createImageSearchRow(settings: SSS.Settings)
		{
			this.imageRow = document.createElement("div");
			this.imageRow.classList.add("sss-image-row");
			this.imageRow.hidden = true;
			this.imageRow.setAttribute("aria-hidden", "true");

			this.imageEnginesContainer = document.createElement("div");
			this.imageEnginesContainer.classList.add("sss-image-engines");
			this.imageRow.appendChild(this.imageEnginesContainer);

			const engines = Array.isArray(settings.imageSearchEngines)
				? settings.imageSearchEngines.filter(engine => engine && engine.isEnabled && engine.id && engine.searchUrl)
				: [];
			for (const imageEngine of engines) {
				const iconPath = imageEngine.iconPath || "res/image-search-icons/tineye.svg";
				const iconSource = browser.runtime.getURL(iconPath);
				const imageLongPress = settings.longPressMultiSearchEnabled !== false
					? (ev => {
						if (typeof onImageSearchClick === "function") {
							onImageSearchClick(ev, imageEngine, settings, this.imageSearchUrl, true, true);
						}
					})
					: null;
				const icon = this.setupEngineIcon(
					imageEngine as any,
					iconSource,
					imageEngine.name,
					true,
					settings,
					ev => {
						if (typeof onImageSearchClick === "function") {
							onImageSearchClick(ev, imageEngine, settings, this.imageSearchUrl);
						}
					},
					imageLongPress);
				const item = this.createEngineItem(icon, true, false);
				item.classList.add("sss-image-engine");
				this.imageEnginesContainer.appendChild(item);
			}

			this.imageDivider = document.createElement("div");
			this.imageDivider.classList.add("sss-image-divider");
			this.imageDivider.setAttribute("aria-hidden", "true");
			this.imageRow.appendChild(this.imageDivider);

			this.content.appendChild(this.imageRow);
		}

		setImageSearchUrl(imageUrl: string | null)
		{
			this.imageSearchUrl = typeof imageUrl === "string" && imageUrl ? imageUrl : null;
			const show = !!this.imageSearchUrl && !!this.imageEnginesContainer && this.imageEnginesContainer.childElementCount > 0;
			if (this.imageRow) {
				this.imageRow.hidden = !show;
				this.imageRow.setAttribute("aria-hidden", show ? "false" : "true");
			}
		}

		getImageSearchUrl(): string | null
		{
			return this.imageSearchUrl;
		}

		private createStylesheetLink(): HTMLLinkElement
		{
			const style = document.createElement("link");
			style.rel = "stylesheet";
			style.href = browser.runtime.getURL("/content-scripts/popup.css");
			style.addEventListener("load", () => {
				try {
					this.applyStylesheet();
					this.onStylesLoaded();
				} catch (error) {
					this.stylesFailed = true;
					this.hide();
					console.error("SSS: Could not apply popup styles", error);
				} finally {
					this.content.style.removeProperty("visibility");
					if (this.focusInputAfterStyles) {
						this.focusInputAfterStyles = false;
						this.setFocusOnInputFieldText();
					}
				}
			});
			style.addEventListener("error", () => {
				this.stylesFailed = true;
				this.hide();
				console.error("SSS: Could not load popup stylesheet");
			});
			return style;
		}

		private applyStylesheet()
		{
			// An extension resource loads without relaxing the page's CSP. Populate
			// its sheet through CSSOM; each grouping rule can contain multiple rules.
			const sheet = this.popupStyle.sheet as CSSStyleSheet;
			if (!sheet) throw new Error("Popup stylesheet is unavailable");
			if (sheet === this.appliedSheet) return;

			sheet.insertRule(`@media all { ${this.popupCSS} }`, sheet.cssRules.length);
			this.appliedSheet = sheet;
			if (this.customPopupCSS) {
				try {
					sheet.insertRule(`@media all { ${this.customPopupCSS} }`, sheet.cssRules.length);
				} catch (error) {
					// Invalid custom CSS must not prevent the default popup styles.
					console.error("SSS: Could not apply custom popup CSS", error);
				}
			}
		}

		generateStylesheet(settings: SSS.Settings, glass: boolean = false)
		{
			// Due to "all: initial !important", all inherited properties that are
			// defined afterwards will also need to use !important.
			// Inherited properties: https://stackoverflow.com/a/5612360/2162837

			const background = settings.popupBackgroundColor?.trim() || "#FFFFFF";
			const color = document.createElement("span").style;
			color.backgroundColor = background;
			const useDefaultBackground = color.backgroundColor === "white" || color.backgroundColor === "rgb(255, 255, 255)";
			const inputColor = getPopupInputColor(settings);
			const usingDefaultInputColor = inputColor.toUpperCase() === "#DEDDEB";
			const inputHoverColor = `color-mix(in srgb, ${inputColor}, #000 9%)`;
			const darkInputBackground = usingDefaultInputColor ? "color-mix(in srgb, var(--sss-background), #000 30%)" : inputColor;
			const darkInputHoverBackground = usingDefaultInputColor ? "color-mix(in srgb, var(--sss-background), #000 40%)" : `color-mix(in srgb, ${inputColor}, #000 12%)`;
			const longPressDurationMs = getLongPressDurationMs(settings);
			const shadowEnabled = settings.popupShadowEnabled !== false;
			const borderWidth = Math.max(0, Math.min(20, Number.isFinite(settings.popupBorderWidth) ? settings.popupBorderWidth : 1));
			const borderColor = (settings.popupBorderColor || "#7E3FF1").trim() || "#7E3FF1";
			const borderInset = borderWidth > 0 ? `inset 0 0 0 ${borderWidth}px ${borderColor}` : "";
			const contentBoxShadow = [borderInset, shadowEnabled ? "var(--sss-shadow)" : ""].filter(Boolean).join(", ") || "none";
			const blurAmount = Math.max(0, Math.min(64, Number.isFinite(settings.popupBlurAmount) ? Math.round(settings.popupBlurAmount) : 24));
			const darkMode = settings.popupDarkMode || SSS.PopupDarkMode.Auto;
			const darkPalette = `
				.sss-content {
					color-scheme: dark;
					--sss-background: #25272b;
					--sss-glass-border: rgba(255, 255, 255, 0.14);
					--sss-text: #f1f3f4;
					--sss-input-background: ${darkInputBackground};
					--sss-input-hover-background: ${darkInputHoverBackground};
					--sss-shadow: 0 1px 3px rgba(0, 0, 0, 0.60), 0 4px 8px 3px rgba(0, 0, 0, 0.35);
					--sss-action-filter: invert(1);
				}`;
			let darkRules = "";
			if (darkMode === SSS.PopupDarkMode.On) {
				darkRules = darkPalette;
			} else if (darkMode !== SSS.PopupDarkMode.Off && useDefaultBackground) {
				darkRules = `@media (prefers-color-scheme: dark) { ${darkPalette} }`;
			}
			return `
				:host {
					all: initial !important;
				}

				.sss-content {
					color-scheme: light;
					--sss-background: ${background};
					--sss-glass-border: rgba(255, 255, 255, 0.5);
					--sss-text: #202124;
					--sss-input-background: ${inputColor};
					--sss-input-hover-background: ${inputHoverColor};
					--sss-action-filter: none;
					--sss-shadow: 0 1px 2px rgba(0, 0, 0, 0.30), 0 2px 6px 2px rgba(0, 0, 0, 0.15), 0 4px 12px rgba(0, 0, 0, 0.10);
					--sss-focus-ring: ${settings.popupHighlightColor};
					--sss-menu-bg: var(--sss-background);
					--sss-menu-text: var(--sss-text);
					--sss-menu-muted: color-mix(in srgb, var(--sss-text) 62%, transparent);
					--sss-menu-hover: color-mix(in srgb, var(--sss-focus-ring) 16%, transparent);
					--sss-menu-border: color-mix(in srgb, var(--sss-text) 14%, transparent);
					--sss-menu-shadow: var(--sss-shadow);
					font-size: 0px !important;
					direction: ltr !important;
					position: absolute;
					z-index: 2147483647;
					user-select: none;
					-moz-user-select: none;
					box-shadow: ${contentBoxShadow};
					background-color: var(--sss-background);
					color: var(--sss-text);
					border-radius: ${Math.max(settings.popupBorderRadius, 12)}px;
					padding: ${settings.popupPaddingY}px ${settings.popupPaddingX}px;
					text-align: center;
					${this.generateStylesheet_Width(settings)}
				}

				${this.generateStylesheet_EngineItems(settings, 3 + settings.popupItemVerticalPadding)}
				${this.generateStylesheet_ImageSearch(settings)}

				.sss-action-icon {
					filter: var(--sss-action-filter);
				}

				.separator {
					${this.generateStylesheet_Separator(settings)}
				}

				.sss-engines {
					${this.generateStylesheet_TextAlign(settings)}
				}

				.sss-input-field {
					box-sizing: border-box;
					width: calc(100% - 8px);
					border: none;
					background-color: var(--sss-input-background);
					color: var(--sss-text);
					caret-color: var(--sss-focus-ring);
					font: 14px/20px Roboto, "Segoe UI", system-ui, sans-serif !important;
					border-radius: 999px;
					padding: 6px 14px;
					margin: 4px 0px 4px 0px;
					outline: none;
					transition: background-color 150ms;
				}

				.sss-input-field:hover, .sss-input-field:focus {
					background-color: var(--sss-input-hover-background);
				}

				${glass ? `@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
					.sss-content {
						background-color: color-mix(in srgb, var(--sss-background) 72%, transparent);
						-webkit-backdrop-filter: blur(${blurAmount}px) saturate(1.7);
						backdrop-filter: blur(${blurAmount}px) saturate(1.7);
						box-shadow: ${contentBoxShadow};
					}
				}` : ""}

				${this.generateStylesheet_Dropdown(settings)}
				${darkRules}
			`;
		}

		generateExpressiveStylesheet(settings: SSS.Settings, glass: boolean = true): string
		{
			// Material 3 Expressive look. When `glass` is true the surface gets an HTML-native glass
			// blur (backdrop-filter); when false it is the solid Material 3 surface.
			const rawBackground = settings.popupBackgroundColor?.trim() || "#FFFFFF";
			const probe = document.createElement("span").style;
			probe.backgroundColor = rawBackground;
			const isDefaultBackground = probe.backgroundColor === "white" || probe.backgroundColor === "rgb(255, 255, 255)";
			const background = rawBackground;
			const highlight = settings.popupHighlightColor;
			const inputColor = getPopupInputColor(settings);
			const usingDefaultInputColor = inputColor.toUpperCase() === "#DEDDEB";
			const inputHoverColor = `color-mix(in srgb, ${inputColor}, #000 9%)`;
			const darkInputBackground = usingDefaultInputColor ? "#2a2d38" : inputColor;
			const darkInputHoverBackground = usingDefaultInputColor ? "#343845" : `color-mix(in srgb, ${inputColor}, #000 12%)`;
			const longPressDurationMs = getLongPressDurationMs(settings);
			const shadowEnabled = settings.popupShadowEnabled !== false;
			const borderWidth = Math.max(0, Math.min(20, Number.isFinite(settings.popupBorderWidth) ? settings.popupBorderWidth : 1));
			const borderColor = (settings.popupBorderColor || "#7E3FF1").trim() || "#7E3FF1";
			const borderInset = borderWidth > 0 ? `inset 0 0 0 ${borderWidth}px ${borderColor}` : "";
			const contentBoxShadow = [borderInset, shadowEnabled ? "var(--sss-shadow)" : ""].filter(Boolean).join(", ") || "none";
			const blurAmount = Math.max(0, Math.min(64, Number.isFinite(settings.popupBlurAmount) ? Math.round(settings.popupBlurAmount) : 24));
			const darkMode = settings.popupDarkMode || SSS.PopupDarkMode.Auto;
			const darkPalette = `
				.sss-content {
					color-scheme: dark;
					--sss-surface-solid: #1f2128;
					--sss-surface: rgba(31, 33, 40, 0.74);
					--sss-border: rgba(255, 255, 255, 0.12);
					--sss-text: #e6e8f0;
					--sss-text-variant: #b4b8c6;
					--sss-input-background: ${darkInputBackground};
					--sss-input-hover-background: ${darkInputHoverBackground};
					--sss-shadow: 0 14px 36px rgba(0, 0, 0, 0.50), 0 2px 8px rgba(0, 0, 0, 0.35);
					--sss-action-filter: invert(1);
				}`;
			let darkRules = "";
			if (darkMode === SSS.PopupDarkMode.On) {
				darkRules = darkPalette;
			} else if (darkMode !== SSS.PopupDarkMode.Off && isDefaultBackground) {
				darkRules = `@media (prefers-color-scheme: dark) { ${darkPalette} }`;
			}
			const customBackgroundRule = isDefaultBackground ? "" : `.sss-content { --sss-surface-solid: ${background}; --sss-surface: ${background}; }`;

			return `
				:host {
					all: initial !important;
				}

				.sss-content {
					color-scheme: light;
					--sss-surface-solid: #f7f8ff;
					--sss-surface: rgba(247, 248, 255, 0.72);
					--sss-border: rgba(255, 255, 255, 0.55);
					--sss-text: #1b1b1f;
					--sss-text-variant: #52555f;
					--sss-input-background: ${inputColor};
					--sss-input-hover-background: ${inputHoverColor};
					--sss-action-filter: none;
					--sss-shadow: 0 10px 28px rgba(15, 18, 30, 0.24), 0 2px 8px rgba(15, 18, 30, 0.14);
					--sss-focus-ring: ${highlight};
					--sss-menu-bg: var(--sss-surface-solid);
					--sss-menu-text: var(--sss-text);
					--sss-menu-muted: var(--sss-text-variant);
					--sss-menu-hover: color-mix(in srgb, var(--sss-focus-ring) 15%, transparent);
					--sss-menu-border: color-mix(in srgb, var(--sss-text) 14%, transparent);
					--sss-menu-shadow: var(--sss-shadow);
					font-size: 0px !important;
					direction: ltr !important;
					position: absolute;
					z-index: 2147483647;
					user-select: none;
					-moz-user-select: none;
					font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif;
					background-color: var(--sss-surface-solid);
					color: var(--sss-text);
					border-radius: ${Math.max(settings.popupBorderRadius, 22)}px;
					padding: ${settings.popupPaddingY}px ${settings.popupPaddingX}px;
					box-shadow: ${contentBoxShadow};
					text-align: center;
					${this.generateStylesheet_Width(settings)}
				}

				${glass ? `@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
					.sss-content {
						background-color: var(--sss-surface);
						-webkit-backdrop-filter: blur(${blurAmount}px) saturate(1.7);
						backdrop-filter: blur(${blurAmount}px) saturate(1.7);
					}
				}` : ""}

				${this.generateStylesheet_EngineItems(settings, 4 + settings.popupItemVerticalPadding)}
				${this.generateStylesheet_ImageSearch(settings)}

				.sss-action-icon {
					filter: var(--sss-action-filter);
				}

				.separator {
					${this.generateStylesheet_Separator(settings)}
				}

				.sss-engines {
					${this.generateStylesheet_TextAlign(settings)}
				}

				.sss-input-field {
					box-sizing: border-box;
					width: calc(100% - 8px);
					border: none;
					background-color: var(--sss-input-background);
					color: var(--sss-text);
					caret-color: var(--sss-focus-ring);
					font: 500 13px/18px "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif !important;
					border-radius: 999px;
					padding: 7px 14px;
					margin: 3px 4px 5px 4px;
					outline: none;
				}

				.sss-input-field::placeholder {
					color: var(--sss-text-variant);
				}

				.sss-input-field:hover, .sss-input-field:focus {
					background-color: var(--sss-input-hover-background);
				}

				${this.generateStylesheet_Dropdown(settings)}
				${customBackgroundRule}
				${darkRules}
			`;
		}

		generateStylesheet_Dropdown(settings: SSS.Settings): string
		{
			return `
				.sss-engine-group {
					cursor: pointer;
				}

				.sss-engine-caret {
					position: absolute;
					right: ${Math.max(1, Math.round(settings.popupItemPadding * 0.25))}px;
					bottom: ${Math.max(1, Math.round(settings.popupItemPadding * 0.25) + 1)}px;
					width: 6px;
					height: 6px;
					border-right: 1.5px solid var(--sss-menu-text);
					border-bottom: 1.5px solid var(--sss-menu-text);
					transform: rotate(45deg);
					opacity: 0.55;
					pointer-events: none;
					z-index: 2;
				}

				.sss-dropdown-menu {
					position: absolute;
					z-index: 20;
					box-sizing: border-box;
					min-width: 176px;
					max-width: min(300px, calc(100vw - 16px));
					overflow: visible;
					padding: 6px;
					border-radius: 16px;
					background-color: var(--sss-menu-bg);
					color: var(--sss-menu-text);
					border: 1px solid var(--sss-menu-border);
					box-shadow: var(--sss-menu-shadow);
					font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif;
					font-size: 13px !important;
					line-height: 18px !important;
					text-align: left;
					user-select: none;
					-webkit-user-select: none;
					transform-origin: top left;
				}

				.sss-menu-item {
					position: relative;
					display: flex;
					align-items: center;
					gap: 8px;
					box-sizing: border-box;
					padding: 8px 10px;
					border-radius: 10px;
					color: var(--sss-menu-text);
					cursor: pointer;
					white-space: nowrap;
					font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif;
					font-size: 13px !important;
					line-height: 18px !important;
					font-weight: 500;
					text-align: left;
				}

				.sss-menu-item:hover,
				.sss-menu-item.sss-menu-active {
					background-color: var(--sss-menu-hover);
				}

				.sss-menu-icon {
					display: block;
					flex: none;
					width: 18px;
					height: 18px;
					pointer-events: none;
				}

				.sss-menu-label {
					flex: 1;
					min-width: 0;
					overflow: hidden;
					text-overflow: ellipsis;
				}

				.sss-menu-shortcut {
					flex: none;
					font-size: 11px !important;
					line-height: 16px !important;
					color: var(--sss-menu-muted);
					padding: 1px 5px;
					border-radius: 6px;
					background-color: color-mix(in srgb, var(--sss-menu-text) 9%, transparent);
				}

				.sss-menu-arrow {
					flex: none;
					width: 6px;
					height: 6px;
					margin-left: 2px;
					border-top: 1.5px solid var(--sss-menu-muted);
					border-right: 1.5px solid var(--sss-menu-muted);
					transform: rotate(45deg);
				}

				.sss-menu-separator {
					height: 1px;
					margin: 5px 6px;
					background-color: var(--sss-menu-border);
				}

				.sss-menu-all {
					color: var(--sss-menu-muted);
					font-size: 12px !important;
				}

				.sss-submenu {
					position: absolute;
					left: calc(100% + 6px);
					top: -6px;
					z-index: 2;
					width: max-content;
					max-width: min(280px, calc(100vw - 16px));
					transform-origin: top left;
				}

				.sss-submenu.sss-submenu-left {
					left: auto;
					right: calc(100% + 6px);
					transform-origin: top right;
				}
			`;
		}

		generateStylesheet_TextAlign(settings: SSS.Settings): string
		{
			let textAlign: string = "center";

			if (!settings.useSingleRow)
			{
				switch (settings.iconAlignmentInGrid) {
					case SSS.IconAlignment.Left: textAlign = "left"; break;
					case SSS.IconAlignment.Right: textAlign = "right"; break;
				}
			}

			return `text-align: ${textAlign} !important;`;
		}

		generateStylesheet_Width(settings: SSS.Settings): string
		{
			let width: number;

			if (settings.useSingleRow)
			{
				// Calculate the final width of the popup based on the known widths and paddings of everything.
				// We need this so that if the popup is created too close to the borders of the page it still gets the right size.
				const nSeparators = settings.searchEngines.filter(e => e.type === SSS.SearchEngineType.SSS && (e as SSS.SearchEngine_SSS).id === "separator").length;
				const nPopupIcons: number = settings.searchEngines.length - nSeparators;
				width = nPopupIcons * (settings.popupItemSize + 2 * settings.popupItemPadding);
				width += nSeparators * (settings.popupItemSize * settings.popupSeparatorWidth / 100 + 2 * settings.popupItemPadding);
				const imageEngines = settings.enableImageSearch !== false && Array.isArray(settings.imageSearchEngines)
					? settings.imageSearchEngines.filter(engine => engine && engine.isEnabled) : [];
				const imageRowWidth = imageEngines.length * (settings.popupItemSize + 2 * settings.popupItemPadding);
				width = Math.max(width, imageRowWidth);
			}
			else
			{
				const nPopupIconsPerRow: number = Math.max(1, Math.min(settings.nPopupIconsPerRow, settings.searchEngines.length));
				width = nPopupIconsPerRow * (settings.popupItemSize + 2 * settings.popupItemPadding);
			}

			// Fractional separator margins can round up beyond the calculated row width.
			return `width: ${Math.ceil(width) + 1}px; max-width: calc(var(--sss-viewport-width, 100vw) - ${2 * (VIEWPORT_MARGIN + settings.popupPaddingX)}px);`;
		}

		// Size of the hover highlight relative to the icon itself (must never exceed this multiple of
		// the icon size). The highlight is centered on the icon and rendered in its own layer below it.
		private static readonly ICON_HOVER_HIGHLIGHT_SCALE = 1.2;

		generateStylesheet_EngineItems(settings: SSS.Settings, verticalPadding: number): string
		{
			const longPressDurationMs = getLongPressDurationMs(settings);
			const size = settings.popupItemSize;
			const highlightSize = Math.round(size * SSSPopup.ICON_HOVER_HIGHLIGHT_SCALE * 100) / 100;
			const longPressRingSize = Math.round(size * 1.35 * 100) / 100;
			const behaviour = settings.popupItemHoverBehaviour;
			const showsHighlight = behaviour === SSS.ItemHoverBehaviour.Highlight
				|| behaviour === SSS.ItemHoverBehaviour.HighlightAndMove;
			const movesIcon = behaviour === SSS.ItemHoverBehaviour.HighlightAndMove;
			const scalesIcon = behaviour === SSS.ItemHoverBehaviour.Scale;

			// The container never changes on hover: only the icon itself is moved (or scaled in the
			// "scale" mode) and the highlight layer fades in underneath it. That keeps the icon's
			// intrinsic proportions intact (a transformed container used to stretch the icon).
			let hoverRules = "";
			if (showsHighlight) {
				hoverRules += `
					.sss-engine:not(.separator):hover .sss-engine-highlight,
					.sss-engine:not(.separator):active .sss-engine-highlight {
						opacity: 1;
						transform: translate(-50%, -50%) scale(1);
					}

					.sss-engine:not(.separator):active .sss-engine-highlight {
						background-color: color-mix(in srgb, ${settings.popupHighlightColor} 30%, transparent);
					}
				`;
			}
			if (movesIcon) {
				hoverRules += `
					.sss-engine:not(.separator):hover img {
						transform: translateY(-2px);
					}
				`;
			} else if (scalesIcon) {
				hoverRules += `
					.sss-engine:not(.separator):hover img {
						transform: scale(1.15);
					}
				`;
			}

			return `
				.sss-engine {
					position: relative;
					display: inline-flex;
					align-items: center;
					justify-content: center;
					box-sizing: content-box;
					padding: ${verticalPadding}px ${settings.popupItemPadding}px;
					vertical-align: top;
				}

				.sss-engine img {
					position: relative;
					z-index: 1;
					display: block;
					width: ${size}px;
					height: ${size}px;
					margin: 0;
					padding: 0;
					cursor: pointer;
					transition: transform 140ms cubic-bezier(0.2, 0, 0, 1);
				}

				.sss-engine img:focus-visible {
					outline: 2px solid var(--sss-focus-ring);
					outline-offset: -2px;
				}

				.sss-engine-highlight {
					position: absolute;
					left: 50%;
					top: 50%;
					width: ${highlightSize}px;
					height: ${highlightSize}px;
					border-radius: 36%;
					background-color: color-mix(in srgb, ${settings.popupHighlightColor} 24%, transparent);
					transform: translate(-50%, -50%) scale(0.7);
					opacity: 0;
					pointer-events: none;
					transition: opacity 140ms cubic-bezier(0.2, 0, 0, 1), transform 140ms cubic-bezier(0.2, 0, 0, 1);
				}

				.sss-longpress-ring {
					position: absolute;
					left: 50%;
					top: 50%;
					width: ${longPressRingSize}px;
					height: ${longPressRingSize}px;
					z-index: 2;
					pointer-events: none;
					overflow: visible;
					transform: translate(-50%, -50%);
					opacity: 0;
					transition: opacity 100ms linear;
				}

				.sss-longpress-active .sss-longpress-ring {
					opacity: 1;
				}

				.sss-longpress-track,
				.sss-longpress-bar {
					fill: none;
					stroke-width: 3;
				}

				.sss-longpress-track {
					stroke: color-mix(in srgb, var(--sss-focus-ring) 22%, transparent);
				}

				.sss-longpress-bar {
					stroke: var(--sss-focus-ring);
					stroke-linecap: round;
					stroke-dasharray: 100.53;
					stroke-dashoffset: 100.53;
					transform: rotate(-90deg);
					transform-origin: 50% 50%;
				}

				.sss-longpress-active .sss-longpress-bar {
					animation: sss-longpress-progress ${longPressDurationMs}ms linear forwards;
				}

				@keyframes sss-longpress-progress {
					from { stroke-dashoffset: 100.53; }
					to { stroke-dashoffset: 0; }
				}
				${hoverRules}
			`;
		}

		generateStylesheet_ImageSearch(settings: SSS.Settings): string
		{
			return `
				.sss-image-row {
					display: flex;
					flex-direction: column;
					align-items: stretch;
					width: 100%;
				}

				.sss-image-row[hidden] {
					display: none !important;
				}

				.sss-image-engines {
					display: flex;
					flex-wrap: wrap;
					align-items: center;
					justify-content: center;
					width: 100%;
				}

				.sss-image-divider {
					height: 1px;
					margin: 3px 8px 5px 8px;
					border-radius: 999px;
					background-color: color-mix(in srgb, var(--sss-text) 18%, transparent);
					flex: none;
				}
			`;
		}

		generateStylesheet_Separator(settings: SSS.Settings): string
		{
			const separatorWidth = settings.popupItemSize * settings.popupSeparatorWidth / 100;
			const separatorMargin = (separatorWidth - settings.popupItemSize) / 2;

			return `
				pointer-events: none !important;
				margin-left: ${separatorMargin}px;
				margin-right: ${separatorMargin}px;
			`;
		}

		createPopupContent(settings: SSS.Settings, sssIcons: { [id: string] : SSS.SSSIconDefinition; })
		{
			// add each engine to the popup
			for (let i = 0; i < settings.searchEngines.length; i++)
			{
				const engine = settings.searchEngines[i];
				let icon: HTMLImageElement;
				let isInteractive = true;
				let isSeparator = false;

				// special SSS icons with special functions
				if (engine.type === SSS.SearchEngineType.SSS)
				{
					const sssEngine = engine as SSS.SearchEngine_SSS;
					const sssIcon = sssIcons[sssEngine.id];

					const iconImgSource = browser.runtime.getURL(sssIcon.iconPath);
					isInteractive = sssIcon.isInteractive !== false;	// undefined or true means it's interactive
					isSeparator = sssEngine.id === "separator";
					const onLongPress = settings.longPressMultiSearchEnabled !== false
						&& (sssEngine.id === "searchResultsPanel" || sssEngine.id === "aiPanel")
						? (ev => onSearchEngineClick(ev, sssEngine, settings, true, true))
						: null;
					icon = this.setupEngineIcon(sssEngine, iconImgSource, sssIcon.name, isInteractive, settings, null, onLongPress);
					icon.classList.add("sss-action-icon");
					this.enginesContainer.appendChild(this.createEngineItem(icon, isInteractive, isSeparator));
					continue;
				}

				// "normal" custom search engines and groups
				const userEngine = engine as SSS.SearchEngine_NonSSS;
				const iconImgSource = this.getLocalEngineIconSource(userEngine, settings);
				const isGroup = engine.type === SSS.SearchEngineType.Group;
				let item: HTMLSpanElement = null;
				const engineLongPress = settings.longPressMultiSearchEnabled !== false
					? (ev => onSearchEngineClick(ev, userEngine, settings, true, true)) : null;
				icon = this.setupEngineIcon(userEngine, iconImgSource, userEngine.name, true, settings,
					isGroup ? (ev => this.handleGroupIconActivate(ev, userEngine as SSS.SearchEngine_Group, item, settings)) : null,
					engineLongPress);
				if (iconImgSource.endsWith(GENERIC_ENGINE_ICON_PATH)) icon.classList.add("sss-action-icon");

				item = this.createEngineItem(icon, true, false);
				if (isGroup) {
					item.classList.add("sss-engine-group");
					const caret = document.createElement("span");
					caret.className = "sss-engine-caret";
					caret.setAttribute("aria-hidden", "true");
					item.appendChild(caret);
					icon.title = `${userEngine.name}${userEngine.shortcut ? ` (${userEngine.shortcut})` : ""} ▾`;
				}
				this.enginesContainer.appendChild(item);
			}
		}

		private getLocalEngineIconSource(engine: SSS.SearchEngine_NonSSS, settings: SSS.Settings): string
		{
			const iconUrl = engine.iconUrl || "";
			// Never load a remote URL here: this element lives in the visited page, so the
			// request would tell the icon host which site the user is on. Without a local
			// copy (data: image or extension resource), show a bundled generic icon.
			const candidates = [iconUrl, settings.searchEnginesCache[iconUrl]];
			return candidates.find(isLocalIconSource) || browser.runtime.getURL(GENERIC_ENGINE_ICON_PATH);
		}

		private handleGroupIconActivate(ev: MouseEvent, group: SSS.SearchEngine_Group, anchor: HTMLElement, settings: SSS.Settings)
		{
			if (ev.button !== 0 || !anchor) {
				onSearchEngineClick(ev, group, settings);
				return;
			}
			ev.preventDefault();
			ev.stopPropagation();
			this.toggleGroupMenu(group, anchor, settings);
		}

		toggleGroupMenuForEngine(group: SSS.SearchEngine_Group)
		{
			const engineIndex = this.settings.searchEngines.findIndex(engine => engine.uniqueId === group.uniqueId);
			if (engineIndex < 0) return;
			const item = this.enginesContainer.children[engineIndex] as HTMLElement;
			const anchor = item ? item.querySelector("img") as HTMLImageElement : null;
			if (anchor) this.toggleGroupMenu(group, anchor, this.settings);
		}

		hasOpenMenus(): boolean
		{
			return this.openMenus.length > 0;
		}

		private toggleGroupMenu(group: SSS.SearchEngine_Group, anchor: HTMLElement, settings: SSS.Settings)
		{
			const wasOpenForThisAnchor = anchor.classList.contains("sss-menu-open-anchor");
			this.closeMenus();
			if (wasOpenForThisAnchor) return;

			const menu = this.buildGroupMenu(group, settings, new Set<string>(), false);
			if (!menu || !menu.hasChildNodes()) return;

			this.content.appendChild(menu);
			this.positionMenu(menu, anchor, settings);
			this.openMenus.push(menu);
			anchor.classList.add("sss-menu-open-anchor");
			this.animateMenuOpen(menu, settings, "down");
		}

		private buildGroupMenu(group: SSS.SearchEngine_Group, settings: SSS.Settings, visited: Set<string>, isSubmenu: boolean): HTMLDivElement
		{
			if (!group || visited.has(group.uniqueId)) return null;
			const nextVisited = new Set(visited);
			nextVisited.add(group.uniqueId);

			const menu = document.createElement("div");
			menu.className = "sss-dropdown-menu" + (isSubmenu ? " sss-submenu" : "");
			menu.setAttribute("role", "menu");
			const menuLabel = group.name || "Group";
			menu.setAttribute("aria-label", typeof I18n !== "undefined" ? I18n.t(menuLabel) : menuLabel);
			menu.addEventListener("mousedown", ev => { ev.preventDefault(); ev.stopPropagation(); });

			const lookupEngines = (settings.groupChildEngines && settings.groupChildEngines.length > 0)
				? settings.groupChildEngines : settings.searchEngines;
			let itemCount = 0;
			for (const engineId of (group.enginesUniqueIds || [])) {
				// Group membership is independent from the engine's "Show in popup" switch: disabled
				// engines are still listed inside a group so they can be used from its dropdown.
				const child = lookupEngines.find(engine => engine.uniqueId === engineId);
				if (!child || child.type === SSS.SearchEngineType.SSS || child.type === SSS.SearchEngineType.BrowserSearchApi) continue;
				if (child.type === SSS.SearchEngineType.Group && nextVisited.has(child.uniqueId)) continue;
				const childInfo = child as SSS.SearchEngine_NonSSS;
				const row = document.createElement("div");
				row.className = "sss-menu-item";
				row.setAttribute("role", "menuitem");
				row.tabIndex = -1;

				const icon = document.createElement("img");
				icon.className = "sss-menu-icon";
				icon.src = this.getLocalEngineIconSource(childInfo, settings);
				icon.alt = "";
				icon.draggable = false;
				row.appendChild(icon);

				const label = document.createElement("span");
				label.className = "sss-menu-label";
				const rawLabel = childInfo.name || "Engine";
				label.textContent = typeof I18n !== "undefined" ? I18n.t(rawLabel) : rawLabel;
				row.appendChild(label);

				if (child.type === SSS.SearchEngineType.Group) {
					row.classList.add("has-submenu");
					const arrow = document.createElement("span");
					arrow.className = "sss-menu-arrow";
					arrow.setAttribute("aria-hidden", "true");
					row.appendChild(arrow);
					this.setupSubmenuRow(row, child as SSS.SearchEngine_Group, settings, nextVisited);
				} else {
					if (child.shortcut) {
						const shortcut = document.createElement("span");
						shortcut.className = "sss-menu-shortcut";
						shortcut.textContent = child.shortcut;
						row.appendChild(shortcut);
					}
					row.addEventListener("mouseenter", () => this.closeSiblingSubmenus(row));
					row.addEventListener("click", ev => {
						ev.preventDefault();
						ev.stopPropagation();
						this.selectMenuEngine(child, settings);
					});
				}

				menu.appendChild(row);
				itemCount++;
			}

			if (itemCount === 0) {
				const empty = document.createElement("div");
				empty.className = "sss-menu-item sss-menu-all";
				empty.textContent = typeof I18n !== "undefined" ? I18n.t("No enabled engines") : "No enabled engines";
				menu.appendChild(empty);
				return menu;
			}

			const separator = document.createElement("div");
			separator.className = "sss-menu-separator";
			menu.appendChild(separator);

			const openAll = document.createElement("div");
			openAll.className = "sss-menu-item sss-menu-all";
			openAll.setAttribute("role", "menuitem");
			openAll.tabIndex = -1;
			const openAllLabel = document.createElement("span");
			openAllLabel.className = "sss-menu-label";
			openAllLabel.textContent = typeof I18n !== "undefined" ? I18n.t("Open all in group") : "Open all in group";
			openAll.appendChild(openAllLabel);
			openAll.addEventListener("mouseenter", () => this.closeSiblingSubmenus(openAll));
			openAll.addEventListener("click", ev => {
				ev.preventDefault();
				ev.stopPropagation();
				this.selectMenuEngine(group, settings);
			});
			menu.appendChild(openAll);

			return menu;
		}

		private setupSubmenuRow(row: HTMLDivElement, childGroup: SSS.SearchEngine_Group, settings: SSS.Settings, visited: Set<string>)
		{
			row["sssSubmenuTimer"] = null;
			row.addEventListener("mouseenter", () => {
				this.closeSiblingSubmenus(row);
				if (row.querySelector(":scope > .sss-submenu")) return;
				if (row["sssSubmenuTimer"]) clearTimeout(row["sssSubmenuTimer"]);
				row["sssSubmenuTimer"] = window.setTimeout(() => {
					row["sssSubmenuTimer"] = null;
					if (!row.isConnected) return;
					this.openSubmenu(row, childGroup, settings, visited);
				}, SUBMENU_HOVER_DELAY_MS);
			});
			row.addEventListener("click", ev => {
				ev.preventDefault();
				ev.stopPropagation();
				this.closeSiblingSubmenus(row);
				if (!row.querySelector(":scope > .sss-submenu")) {
					this.openSubmenu(row, childGroup, settings, visited);
				}
			});
		}

		private openSubmenu(row: HTMLDivElement, childGroup: SSS.SearchEngine_Group, settings: SSS.Settings, visited: Set<string>)
		{
			if (row.querySelector(":scope > .sss-submenu")) return;
			const submenu = this.buildGroupMenu(childGroup, settings, visited, true);
			if (!submenu) return;
			row.classList.add("sss-menu-active");
			row.appendChild(submenu);

			const rowRect = row.getBoundingClientRect();
			const vw = document.documentElement.clientWidth || window.innerWidth;
			const vh = window.innerHeight;
			const subWidth = submenu.offsetWidth;
			const subHeight = submenu.offsetHeight;
			const gap = 6;

			if (rowRect.right + gap + subWidth > vw - 8) {
				submenu.classList.add("sss-submenu-left");
			}
			let viewportTop = rowRect.top - 6;
			if (viewportTop + subHeight > vh - 8) viewportTop = vh - 8 - subHeight;
			if (viewportTop < 8) viewportTop = 8;
			submenu.style.setProperty("top", Math.round(viewportTop - rowRect.top) + "px");
			this.animateMenuOpen(submenu, settings, submenu.classList.contains("sss-submenu-left") ? "left" : "right");
		}

		private removeSubmenu(row: HTMLDivElement)
		{
			const existing = row.querySelector(":scope > .sss-submenu");
			if (existing) existing.remove();
			if (!row.querySelector(":scope > .sss-submenu")) row.classList.remove("sss-menu-active");
		}

		private closeSiblingSubmenus(row: HTMLDivElement)
		{
			const menu = row.parentElement;
			if (!menu) return;
			for (const child of Array.from(menu.children)) {
				if (child === row || !child.classList || !child.classList.contains("sss-menu-item")) continue;
				const submenu = child.querySelector(":scope > .sss-submenu");
				if (submenu) {
					submenu.remove();
					child.classList.remove("sss-menu-active");
				}
				if (child["sssSubmenuTimer"]) {
					clearTimeout(child["sssSubmenuTimer"]);
					child["sssSubmenuTimer"] = null;
				}
			}
		}

		private selectMenuEngine(engine: SSS.SearchEngine, settings: SSS.Settings)
		{
			this.closeMenus();
			if (typeof PopupCreator.onSubmenuEngineClick === "function") {
				PopupCreator.onSubmenuEngineClick(engine, settings);
			}
		}

		private positionMenu(menu: HTMLElement, anchor: HTMLElement, settings: SSS.Settings)
		{
			const contentRect = this.content.getBoundingClientRect();
			const anchorRect = anchor.getBoundingClientRect();
			const vw = document.documentElement.clientWidth || window.innerWidth;
			const vh = window.innerHeight || document.documentElement.clientHeight;
			const menuWidth = menu.offsetWidth;
			const menuHeight = menu.offsetHeight;

			let viewportLeft = anchorRect.left;
			if (viewportLeft + menuWidth > vw - 8) viewportLeft = vw - 8 - menuWidth;
			if (viewportLeft < 8) viewportLeft = 8;
			let viewportTop = anchorRect.bottom + 6;
			if (viewportTop + menuHeight > vh - 8) viewportTop = anchorRect.top - menuHeight - 6;
			if (viewportTop < 8) viewportTop = 8;

			menu.style.setProperty("left", Math.round(viewportLeft - contentRect.left) + "px");
			menu.style.setProperty("top", Math.round(viewportTop - contentRect.top) + "px");
		}

		private animateMenuOpen(menu: HTMLElement, settings: SSS.Settings, direction: "down" | "right" | "left")
		{
			if (!menu || typeof menu.animate !== "function") return;
			const rawDuration = Number(settings.popupAnimationDuration);
			const duration = Number.isFinite(rawDuration) ? Math.max(0, Math.min(5000, rawDuration)) : 0;
			if (duration <= 0) return;
			if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
			const easing = getPopupAnimationEasing(settings);
			const startTransform = direction === "down"
				? "translateY(-6px) scale(0.96)"
				: direction === "left" ? "translateX(6px) scale(0.96)" : "translateX(-6px) scale(0.96)";
			menu.animate(
				[
					{ opacity: 0, transform: startTransform },
					{ opacity: 1, transform: "none" },
				] as any,
				{ duration: duration, easing: easing, fill: "none" } as any
			);
		}

		closeMenus()
		{
			for (const menu of this.openMenus) {
				for (const row of Array.from(menu.querySelectorAll(".sss-menu-item"))) {
					if (row["sssSubmenuTimer"]) {
						clearTimeout(row["sssSubmenuTimer"]);
						row["sssSubmenuTimer"] = null;
					}
				}
				menu.remove();
			}
			this.openMenus = [];
			for (const anchor of Array.from(this.enginesContainer.querySelectorAll(".sss-menu-open-anchor"))) {
				anchor.classList.remove("sss-menu-open-anchor");
			}
		}

		// Each engine gets a layout cell (same size as before: icon size + paddings) that holds the
		// hover highlight layer and the icon. The highlight lives behind the icon so hovering never
		// alters the container and therefore cannot stretch the icon.
		createEngineItem(icon: HTMLImageElement, isInteractive: boolean, isSeparator: boolean): HTMLSpanElement
		{
			const item = document.createElement("span");
			item.classList.add("sss-engine");
			if (isSeparator) {
				item.classList.add("separator");
			}
			if (isInteractive) {
				const highlight = document.createElement("span");
				highlight.classList.add("sss-engine-highlight");
				highlight.setAttribute("aria-hidden", "true");
				item.appendChild(highlight);
			}
			item.appendChild(icon);
			return item;
		}

		setupEngineIcon(engine: SSS.SearchEngine, iconImgSource: string, iconTitle: string, isInteractive: boolean, settings: SSS.Settings, onActivate?: (ev: MouseEvent) => void, onLongPress?: (ev: MouseEvent) => void): HTMLImageElement
		{
			const icon: HTMLImageElement = document.createElement("img");
			if (iconImgSource) icon.src = iconImgSource;
			icon.tabIndex = 0; // to allow cycling through the icons using "tab"

			const popupInstance = this;
			let pressTimer: number = null;
			let pressRing: SVGSVGElement = null;
			let leaveTarget: HTMLElement = null;
			let longPressFired = false;

			function cleanupPress()
			{
				if (pressTimer !== null) {
					clearTimeout(pressTimer);
					pressTimer = null;
				}
				document.removeEventListener("mouseup", onDocumentMouseUp, true);
				if (leaveTarget) {
					leaveTarget.removeEventListener("mouseleave", cancelPress);
					leaveTarget = null;
				}
				if (pressRing) {
					pressRing.remove();
					pressRing = null;
				}
				if (icon.parentElement) {
					icon.parentElement.classList.remove("sss-longpress-active");
				}
				longPressFired = false;
				if (popupInstance.activeLongPressCancel === cancelPress) {
					popupInstance.activeLongPressCancel = null;
				}
			}

			function cancelPress()
			{
				cleanupPress();
			}

			function onDocumentMouseUp(ev: MouseEvent)
			{
				const fired = longPressFired;
				cleanupPress();
				if (fired) {
					// Swallow the release so the popup icon does not also run a normal click.
					ev.preventDefault();
					ev.stopPropagation();
					if (settings.hidePopupOnSearch) {
						setTimeout(() => ContentScript.maybeHidePopup(), 0);
					}
				}
			}

			function startPress(ev: MouseEvent)
			{
				if (!ev.isTrusted || ev.button !== 0 || typeof onLongPress !== "function") return;
				if (popupInstance.activeLongPressCancel) {
					popupInstance.activeLongPressCancel();
				}
				longPressFired = false;
				popupInstance.activeLongPressCancel = cancelPress;

				const item = icon.parentElement as HTMLElement;
				if (item) {
					const staleRing = item.querySelector(".sss-longpress-ring");
					if (staleRing) staleRing.remove();
					item.classList.add("sss-longpress-active");
					pressRing = createLongPressRing(item);
				}

				leaveTarget = item || icon;
				leaveTarget.addEventListener("mouseleave", cancelPress);
				document.addEventListener("mouseup", onDocumentMouseUp, true);

				pressTimer = window.setTimeout(() => {
					pressTimer = null;
					if (longPressFired) return;
					longPressFired = true;
					onLongPress(ev);
				}, getLongPressDurationMs(settings));
			}

			// if icon responds to mouse interaction
			if (isInteractive) {
				const localizedTitle = typeof I18n !== "undefined" ? I18n.t(iconTitle) : iconTitle;
				icon.title = engine.shortcut ? `${localizedTitle} (${engine.shortcut})` : localizedTitle;	// tooltip
				if (onActivate) {
					icon.addEventListener("mouseup", ev => onActivate(ev));
				} else {
					icon.addEventListener("mouseup", ev => onSearchEngineClick(ev, engine, settings)); // "mouse up" instead of "click" to support middle click
				}
				if (typeof onLongPress === "function") {
					icon.addEventListener("mousedown", startPress);
				}
				// prevent context menu since icons have a right click behaviour
				icon.addEventListener("contextmenu", ev => {
					ev.preventDefault();
					return false;
				});
			}

			// prevents focus from changing to icon and breaking copy from input fields
			icon.addEventListener("mousedown", ev => ev.preventDefault());
			// disable dragging popup images
			icon.ondragstart = _ => false;

			return icon;
		}

		setPopupPosition(settings: SSS.Settings, selection: ContentScript.SelectionData, mousePositionX: number, mousePositionY: number)
		{
			// clientWidth excludes a vertical scrollbar, unlike CSS viewport units.
			const viewportWidth = document.documentElement.clientWidth;
			this.content.style.setProperty("--sss-viewport-width", viewportWidth + "px");
			const bounds = this.content.getBoundingClientRect();
			const width = bounds.width;
			const height = bounds.height;

			// position popup

			let positionLeft: number;
			let positionTop: number;

			// decide popup position based on settings
			if (settings.popupLocation === SSS.PopupLocation.Selection) {
				let rect;
				if (selection.isInInputField) {
					rect = selection.element.getBoundingClientRect();
				} else {
					const range = selection.selection.getRangeAt(0); // get the text range
					rect = range.getBoundingClientRect();
				}
				// lower right corner of selected text's "bounds"
				positionLeft = rect.right + window.pageXOffset;
				positionTop = rect.bottom + window.pageYOffset;
			}
			else if (settings.popupLocation === SSS.PopupLocation.Cursor) {
				// right above the mouse position
				positionLeft = mousePositionX;
				positionTop = mousePositionY - height - 10;	// 10 is forced padding to avoid popup being too close to cursor
			}

			// center horizontally
			positionLeft -= width / 2;

			// apply user offsets from settings
			positionLeft += settings.popupOffsetX;
			positionTop -= settings.popupOffsetY;	// invert sign because y is 0 at the top

			// don't const popup be outside of the viewport

			const margin: number = VIEWPORT_MARGIN;

			// left/right checks
			if (positionLeft < margin + window.scrollX) {
				positionLeft = margin + window.scrollX;
			} else {
				const clientWidth = viewportWidth;
				if (positionLeft + width + margin > clientWidth + window.scrollX) {
					positionLeft = clientWidth + window.scrollX - width - margin;
				}
			}

			// top/bottom checks
			if (positionTop < margin + window.scrollY) {
				positionTop = margin + window.scrollY;
			} else {
				const clientHeight = Math.max(document.body.clientHeight, document.documentElement.clientHeight);
				if (positionTop + height + margin > clientHeight + window.scrollY) {
					positionTop = clientHeight + window.scrollY - height - margin;
				}
			}

			// finally set the size and position values
			this.content.style.setProperty("left", positionLeft + "px");
			this.content.style.setProperty("top", positionTop + "px");
		}

		playAnimation(settings: SSS.Settings)
		{
			const rawDuration = Number(settings.popupAnimationDuration);
			const duration = Number.isFinite(rawDuration) ? Math.max(0, Math.min(5000, rawDuration)) : 0;
			if (duration <= 0) return;
			if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
			if (typeof this.content.animate !== "function") return;

			const easing = getPopupAnimationEasing(settings);
			if (this.popupAnimation) {
				this.popupAnimation.cancel();
				this.popupAnimation = null;
			}
			// One animation so the easing function applies to both scale and fade together.
			this.popupAnimation = this.content.animate(
				[
					{ transform: "scale(0.8)", opacity: 0 },
					{ transform: "scale(1)", opacity: 1 },
				] as any,
				{ duration: duration, easing: easing, fill: "none" } as any
			);
		}

		private restartLifetimeTimer()
		{
			this.clearLifetimeTimer();
			if (this.maxLifetimeSeconds > 0) {
				this.lifetimeTimer = window.setTimeout(() => {
					this.lifetimeTimer = null;
					this.hide();
				}, this.maxLifetimeSeconds * 1000);
			}
		}

		private clearLifetimeTimer()
		{
			if (this.lifetimeTimer !== null) {
				clearTimeout(this.lifetimeTimer);
				this.lifetimeTimer = null;
			}
		}

		isReceiverOfEvent(ev: Event)
		{
			return ev.target === this;
		}

		setFocusOnInputFieldText()
		{
			if (!this.isShown()) return;
			if (this.content.style.visibility === "hidden") {
				this.focusInputAfterStyles = true;
				return;
			}
			this.inputField.focus();
		}

		setInputFieldText(text: string)
		{
			this.inputField.value = text;
		}

		getInputFieldText(): string
		{
			return this.inputField.value;
		}

		isShown(): boolean
		{
			return this.content.style.display === "inline-block";
		}

		getFocusedElement(): Element | null
		{
			return this.popupShadowRoot.activeElement;
		}

		show()
		{
			if (this.stylesFailed) return;
			this.closeMenus();
			const wasShown = this.isShown();
			this.content.style.setProperty("display", "inline-block");
			// The maximum lifetime counts from when the popup actually appears (or re-appears),
			// not from every selection update while it is already visible.
			if (!wasShown) {
				this.restartLifetimeTimer();
			}
		}

		hide()
		{
			if (this.activeLongPressCancel) {
				this.activeLongPressCancel();
			}
			this.closeMenus();
			this.clearLifetimeTimer();
			this.focusInputAfterStyles = false;
			if (this.popupAnimation) {
				this.popupAnimation.cancel();
				this.popupAnimation = null;
			}
			this.content.style.setProperty("display", "none");
		}
	}
}
