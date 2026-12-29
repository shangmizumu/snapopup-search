/*

This is the background script for SSS. It's always running. Things it does:

- Injects content scripts (a.k.a. page scripts) into each tab that is opened, so that the engines popup can appear there.
- Registers the search engines to appear in Firefox's context menu.
- Trades messages with the content scripts.
	To initialize them, to be informed of search engine clicks to begin searches, etc.
- Detects changes to settings from the options page and resets all running page scripts to use the new settings.
	Also updates settings objects created on previous SSS versions to contain new settings.

Here you'll find the declarations for most classes and enums related to search engines and settings,
as well as the default settings and engines that come with SSS.

*/

var iconv;	// avoid TS compilation errors but still get working JS code

namespace SSS
{
	/* ==================================== */
	/* ====== Snappy Selection Search ====== */
	/* ==================================== */

	// Set to true if you want to see SSS's logs in Firefox's "Browser Console".
	// In general, use for development and don't commit this enabled.
	const DEBUG = false;

	if (DEBUG) {
		var log = console.log;
	}

	// Base class for all engines.
	export abstract class SearchEngine
	{
		uniqueId: string;
		type: SearchEngineType;
		isEnabled: boolean;
		isEnabledInContextMenu: boolean;
		shortcut: string;
	}

	// SSS-specific engine base class, for copy to clipboard, open as link, etc.
	// (SearchEngineType: SSS)
	export class SearchEngine_SSS extends SearchEngine
	{
		id: string;
	}

	// SSS-specific engine "copy to clipboard".
	export class SearchEngine_SSS_Copy extends SearchEngine_SSS
	{
		isPlainText: boolean;
	}

	// Reverse image search engine shown in the popup's image search row.
	export interface ImageSearchEngine
	{
		id: string;
		name: string;
		searchUrl: string;	// uses the {imageUrl} placeholder (replaced with encodeURIComponent(imageUrl))
		iconPath: string;	// extension-relative path to the engine's own favicon
		isEnabled: boolean;
	}

	// User-created engine base class, for custom engines, browser engines and groups.
	export class SearchEngine_NonSSS extends SearchEngine
	{
		name: string;
		iconUrl: string;
	}

	// All custom engines created by the user (or imported from a search.json.mozlz4 file, the old way to import browser engines).
	// (SearchEngineType: Custom)
	export class SearchEngine_Custom extends SearchEngine_NonSSS
	{
		searchUrl: string;
		encoding: string;
		discardOnOpen: boolean;
	}

	// Search engines imported from the browser via the WebExtensions search API. More limited.
	// (SearchEngineType: BrowserSearchApi)
	export class SearchEngine_BrowserSearchApi extends SearchEngine_NonSSS
	{
	}

	// Group of search engines (or other groups).
	// (SearchEngineType: Group)
	export class SearchEngine_Group extends SearchEngine_NonSSS
	{
		enginesUniqueIds: string[];
		color: string;
	}

	export interface AiProviderProfile
	{
		apiKey: string;
		model: string;
		baseUrl: string;
	}

	export class Settings
	{
		// NOTE: When adding new variables, keep the same order used in the settings page, roughly divided by section.

		// Any unspecified settings go here. This is needed to support legacy variables that are now unused, like contextMenuEnginesFilter.
		[key: string]: any;

		useDarkModeInOptionsPage: boolean;

		searchEngineIconsSource: SearchEngineIconsSource;

		popupOpenBehaviour: PopupOpenBehaviour;
		middleMouseSelectionClickMargin: number;
		popupLocation: PopupLocation;
		popupDelay: number;
		minSelectedCharacters: number;
		maxSelectedCharacters: number;
		allowPopupOnEditableFields: boolean;
		hidePopupOnPageScroll: boolean;
		hidePopupOnRightClick: boolean;
		hidePopupOnSearch: boolean;
		useEngineShortcutWithoutPopup: boolean;
		mouseLeftButtonBehaviour: OpenResultBehaviour;
		mouseRightButtonBehaviour: OpenResultBehaviour;
		mouseMiddleButtonBehaviour: OpenResultBehaviour;
		shortcutBehaviour: OpenResultBehaviour;
		popupAnimationDuration: number;
		popupAnimationEasing: PopupAnimationEasing;
		popupAnimationCustomEasing: string;
		popupMaxLifetimeSeconds: number;
		longPressMultiSearchEnabled: boolean;
		longPressDurationSeconds: number;
		multiSearchEngineIds: string[] | null;
		autoCopyToClipboard: AutoCopyToClipboard;
		websiteBlocklist: string;

		showSelectionTextField: boolean;
		selectionTextFieldLocation: SelectionTextFieldLocation;
		useSingleRow: boolean;
		nPopupIconsPerRow: number;
		iconAlignmentInGrid: IconAlignment;
		popupItemSize: number;
		popupSeparatorWidth: number;
		popupItemPadding: number;
		popupItemVerticalPadding: number;
		popupItemHoverBehaviour: ItemHoverBehaviour;
		popupItemBorderRadius: number;
		popupVisualStyle: PopupVisualStyle;
		popupDarkMode: PopupDarkMode;
		popupShadowEnabled: boolean;
		popupBorderWidth: number;
		popupBorderFollowThemeColor: boolean;
		popupBorderColor: string;
		popupBlurAmount: number;
		adaptHighlightColorToPageTheme: boolean;
		popupBackgroundColor: string;
		popupHighlightColor: string;
		popupInputColor: string;
		popupPaddingX: number;
		popupPaddingY: number;
		popupOffsetX: number;
		popupOffsetY: number;
		popupBorderRadius: number;
		useCustomPopupCSS: boolean;
		customPopupCSS: string;

		enableEnginesInContextMenu: boolean;
		contextMenuItemBehaviour: OpenResultBehaviour;
		contextMenuItemRightButtonBehaviour: OpenResultBehaviour;
		contextMenuItemMiddleButtonBehaviour: OpenResultBehaviour;
		contextMenuString: string;

		resultsPanelProvider: string;
		resultsPanelMaxResults: number;
		prewarmResultsPanel: boolean;
		translatePanelProvider: string;
		translatePanelTargetLanguage: string;
		translatePanelApiKey: string;
		aiProvider: string;
		aiApiKey: string;
		aiModel: string;
		aiBaseUrl: string;
		aiProviderProfiles: { [providerId: string]: AiProviderProfile };
		includeSecretsInBackups: boolean;
		aiPromptLeft: string;
		aiPromptRight: string;
		aiPromptMiddle: string;

		enableRestrictedSelectionCopy: boolean;

		enableImageSearch: boolean;
		imageSearchEngines: ImageSearchEngine[];

		searchEngines: SearchEngine[];
		groupChildEngines?: SearchEngine[];
		searchEnginesCache: { [id: string] : string; };

		// sectionsExpansionState: { [id: string] : boolean; };
	}

	export class ActivationSettings
	{
		useEngineShortcutWithoutPopup: boolean;
		enableRestrictedSelectionCopy: boolean;
		popupLocation: PopupLocation;
		popupOpenBehaviour: PopupOpenBehaviour;
		middleMouseSelectionClickMargin: number;
		popupDelay: number;
		prewarmResultsPanel: boolean;
		// not a "setting", but needed info for content script
		browserVersion: number;
	}

	export class ContentScriptSettings
	{
		settings: Settings;
		sssIcons: { [id: string] : SSSIconDefinition; };
	}

	export class SSSIconDefinition
	{
		name: string;
		description: string;
		iconPath: string;
		isInteractive: boolean = true;
	}

	class SSS
	{
		settings: Settings;
		activationSettingsForContentScript: ActivationSettings;
		settingsForContentScript: ContentScriptSettings;
		blockedWebsitesCache: RegExp[];
	}

	export const enum SearchEngineType {
		SSS = "sss",
		Custom = "custom",
		BrowserLegacy = "browser",	// only kept for retrocompatibility; permanently turns into a "custom" engine after load
		BrowserSearchApi = "browser-search-api",
		Group = "group",
	}

	export const enum SearchEngineIconsSource {
		None = "none",
		Google = "google",
	}

	export const enum PopupOpenBehaviour {
		Off = "off",
		Auto = "auto",
		Keyboard = "keyboard",
		HoldAlt = "hold-alt",
		MiddleMouse = "middle-mouse",
	}

	export const enum PopupLocation {
		Selection = "selection",
		Cursor = "cursor",
	}

	export const enum OpenResultBehaviour {
		ThisTab = "this-tab",
		NewTab = "new-tab",
		NewBgTab = "new-bg-tab",
		NewTabNextToThis = "new-tab-next",
		NewBgTabNextToThis = "new-bg-tab-next",
		NewWindow = "new-window",
		NewBgWindow = "new-bg-window",
	}

	export const enum AutoCopyToClipboard {
		Off = "off",
		Always = "always",
		NonEditableOnly = "non-editable-only",
	}

	export const enum SelectionTextFieldLocation {
		Top = "top",
		Bottom = "bottom",
	}

	export const enum IconAlignment {
		Left = "left",
		Middle = "middle",
		Right = "right",
	}

	export const enum ItemHoverBehaviour {
		Nothing = "nothing",
		Highlight = "highlight",
		HighlightAndMove = "highlight-and-move",
		Scale = "scale",
	}

	export const enum PopupVisualStyle {
		M3Glass = "m3-glass",
		M3 = "m3",
		Glass = "glass",
	}

	export const enum PopupDarkMode {
		Auto = "auto",
		Off = "off",
		On = "on",
	}

	export const enum PopupAnimationEasing {
		EaseOutQuint = "ease-out-quint",
		EaseOutExpo = "ease-out-expo",
		EaseOutCubic = "ease-out-cubic",
		EaseOutBack = "ease-out-back",
		M3Emphasized = "m3-emphasized",
		Linear = "linear",
		Custom = "custom",
	}

	// not used anymore but needed for retrocompatibility
	const enum ContextMenuEnginesFilter {
		All = "all",
		SameAsPopup = "same-as-popup",
	}

	const sssIcons: { [id: string] : SSSIconDefinition; } = {
		copyToClipboard: {
			name: "Copy to clipboard",
			description: "[SP] Copy the selection to the clipboard as rich text.",
			iconPath: "res/sss-engine-icons/copy.svg",
			isInteractive: true,
		},
		openAsLink: {
			name: "Open as link",
			description: "[SP] Open the selection as a link.",
			iconPath: "res/sss-engine-icons/open-link.svg",
			isInteractive: true,
		},
		searchResultsPanel: {
			name: "Search Panel",
			description: "[SP] Show search results inside the current page.",
			iconPath: "res/sss-engine-icons/results-panel.svg",
			isInteractive: true,
		},
		translatePanel: {
			name: "Translate Panel",
			description: "[SP] Translate the selection inside the current page.",
			iconPath: "res/sss-engine-icons/translate-panel.svg",
			isInteractive: true,
		},
		aiPanel: {
			name: "AI Panel",
			description: "[SP] Ask the configured AI model about the selection in the current page.",
			iconPath: "res/sss-engine-icons/ai-panel.svg",
			isInteractive: true,
		},
		multiSearch: {
			name: "Multi-engine search",
			description: "[SP] Open all enabled search engines at once. Can be configured in Actions & animation.",
			iconPath: "res/sss-engine-icons/multi-search.svg",
			isInteractive: true,
		},
		separator: {
			name: "Separator",
			description: "[SP] Separator.",
			iconPath: "res/sss-engine-icons/separator.png",
			isInteractive: false,
		}
	};

	const GENERIC_ENGINE_ICON_PATH = "res/sss-engine-icons/generic-engine.svg";

	// Icon sources that can be displayed without any network request.
	function isLocalIconSource(source: string): boolean
	{
		return typeof source === "string" && (source.startsWith("data:image/") || source.startsWith(browser.runtime.getURL("")));
	}

	let uniqueIdToEngineDictionary: { [uniqueId: string] : SearchEngine; } = {};

	// Default state of all configurable options.
	// Verified source URLs; bundled originals keep default icons sharp without network requests.
	const defaultEngineIcons: { [id: string]: { legacyUrl: string; url: string; file: string } } = {
		google: { legacyUrl: "https://www.google.com/favicon.ico", url: "https://www.gstatic.com/images/branding/product/2x/googleg_96dp.png", file: "google.png" },
		bing: { legacyUrl: "https://www.bing.com/sa/simg/favicon-2x.ico", url: "https://img.icons8.com/fluency/192/bing.png", file: "bing.png" },
		duckduckgo: { legacyUrl: "https://duckduckgo.com/favicon.ico", url: "https://duckduckgo.com/static-assets/favicons/DDG-icon_256x256.png", file: "duckduckgo.png" },
		yandex: { legacyUrl: "https://yastatic.net/iconostasis/_/8lFaTHLDzmsEZz-5XaQg9iTWZGE.png", url: "https://yastatic.net/s3/home-static/_/f0/f0597b6727cc67dceebc4e3a87caf571.png", file: "yandex.png" },
		baidu: { legacyUrl: "https://www.baidu.com/favicon.ico", url: "https://img.icons8.com/color/192/baidu.png", file: "baidu.png" },
		youtube: { legacyUrl: "https://www.youtube.com/yts/img/favicon_144-vfliLAfaB.png", url: "https://www.gstatic.com/youtube/img/branding/favicon/favicon_192x192_v2.png", file: "youtube.png" },
		imdb: { legacyUrl: "https://www.imdb.com/favicon.ico", url: "https://m.media-amazon.com/images/G/01/imdb/images/social/imdb_logo.png", file: "imdb.png" },
		wikipedia: { legacyUrl: "https://www.wikipedia.org/favicon.ico", url: "https://upload.wikimedia.org/wikipedia/commons/thumb/3/34/Wikipedia_W_-_SuperTinyIcons.svg/120px-Wikipedia_W_-_SuperTinyIcons.svg.png", file: "wikipedia.png" },
		amazon: { legacyUrl: "https://www.amazon.com/favicon.ico", url: "https://img.icons8.com/color/192/amazon.png", file: "amazon.png" },
		ebay: { legacyUrl: "https://www.ebay.com/favicon.ico", url: "https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/eb/0f/bc/eb0fbce7-3dbb-8931-2614-cd2975765fe3/AppIcon-0-0-1x_U007epad-0-1-0-85-220.png/128x128bb.png", file: "ebay.png" },
		translate: { legacyUrl: "https://translate.google.com/favicon.ico", url: "https://www.gstatic.com/images/branding/product/2x/translate_96dp.png", file: "translate.png" },
		maps: { legacyUrl: "https://www.google.com/images/branding/product/ico/maps15_bnuw3a_32dp.ico", url: "https://www.gstatic.com/images/branding/product/2x/maps_96dp.png", file: "maps.png" },
		steam: { legacyUrl: "https://store.steampowered.com/favicon.ico", url: "https://upload.wikimedia.org/wikipedia/commons/thumb/8/83/Steam_icon_logo.svg/120px-Steam_icon_logo.svg.png", file: "steam.png" },
		yuanbao: { legacyUrl: "https://img04.sogoucdn.com/app/a/200797/67ccebd6-a50c-45f8-8a4c-7a5276422e19", url: "https://img04.sogoucdn.com/app/a/200797/67ccebd6-a50c-45f8-8a4c-7a5276422e19", file: "yuanbao.svg" },
		qwen: { legacyUrl: "https://tongyi.aliyun.com/favicon.ico", url: "https://tongyi.aliyun.com/favicon.ico", file: "qwen.svg" },
		baiduXueshu: { legacyUrl: "https://xueshu.baidu.com/favicon.ico", url: "https://xueshu.baidu.com/favicon.ico", file: "baidu-xueshu.svg" },
		pubmed: { legacyUrl: "https://cdn.ncbi.nlm.nih.gov/coreutils/nwds/img/favicons/favicon.ico", url: "https://cdn.ncbi.nlm.nih.gov/coreutils/nwds/img/favicons/favicon.ico", file: "pubmed.svg" },
		xueshu: { legacyUrl: "https://xs.essclick.com/favicon.ico", url: "https://xs.essclick.com/favicon.ico", file: "xueshu.svg" },
		googleScholar: { legacyUrl: "https://scholar.google.com/favicon.ico", url: "https://scholar.google.com/favicon.ico", file: "google-scholar.svg" },
		scihub: { legacyUrl: "https://sci-hub.jp/favicon.ico", url: "https://sci-hub.jp/favicon.ico", file: "scihub.svg" },
		cnki: { legacyUrl: "https://www.cnki.net/favicon.ico", url: "https://www.cnki.net/favicon.ico", file: "cnki.svg" },
		doi: { legacyUrl: "https://www.doi.org/images/favicons/favicon.ico", url: "https://www.doi.org/images/favicons/favicon.ico", file: "doi.svg" },
		pmid: { legacyUrl: "https://pubmed.ncbi.nlm.nih.gov/favicon.ico", url: "https://pubmed.ncbi.nlm.nih.gov/favicon.ico", file: "pmid.svg" },
		chatgpt: { legacyUrl: "https://chatgpt.com/favicon.ico", url: "https://chatgpt.com/unauth-mweb/apple-touch-icon.png", file: "chatgpt.svg" },
		claude: { legacyUrl: "https://claude.ai/favicon.ico", url: "https://claude.ai/apple-touch-icon.png", file: "claude.svg" },
		grok: { legacyUrl: "https://grok.com/favicon.ico", url: "https://grok.com/images/android-chrome-192x192.png", file: "grok.svg" },
		mistral: { legacyUrl: "https://mistral.ai/favicon.ico", url: "https://mistral.ai/favicon.ico", file: "mistral.svg" },
		deepseek: { legacyUrl: "https://chat.deepseek.com/favicon.ico", url: "https://fe-static.deepseek.com/chat/icon-180.png", file: "deepseek.svg" },
	};

	function createDefaultIconCache(): { [url: string]: string } {
		const cache: { [url: string]: string } = {};
		for (const id of Object.keys(defaultEngineIcons)) {
			const icon = defaultEngineIcons[id];
			cache[icon.url] = browser.runtime.getURL("res/default-engine-icons/" + icon.file);
		}
		return cache;
	}

	function createDefaultImageSearchEngines(): ImageSearchEngine[]
	{
		return [
			{ id: "google-lens", name: "Google Lens", searchUrl: "https://lens.google.com/uploadbyurl?url={imageUrl}", iconPath: "res/image-search-icons/google-lens.svg", isEnabled: true },
			{ id: "baidu-image", name: "Baidu Image Search", searchUrl: "https://graph.baidu.com/details?isfromtusoupc=1&tag=pc&image={imageUrl}", iconPath: "res/image-search-icons/baidu-image.svg", isEnabled: true },
			{ id: "yahoo-images", name: "Yahoo Images", searchUrl: "https://images.search.yahoo.com/search/images?p={imageUrl}", iconPath: "res/image-search-icons/yahoo-images.svg", isEnabled: true },
			{ id: "bing-visual", name: "Bing Visual Search", searchUrl: "https://www.bing.com/images/searchbyimage?cbir=sbi&imgurl={imageUrl}", iconPath: "res/image-search-icons/bing-visual.svg", isEnabled: false },
			{ id: "yandex-images", name: "Yandex Images", searchUrl: "https://yandex.com/images/search?rpt=imageview&url={imageUrl}", iconPath: "res/image-search-icons/yandex-images.svg", isEnabled: false },
			{ id: "tineye", name: "TinEye", searchUrl: "https://tineye.com/search?url={imageUrl}", iconPath: "res/image-search-icons/tineye.svg", isEnabled: false },
			{ id: "saucenao", name: "SauceNAO", searchUrl: "https://saucenao.com/search.php?url={imageUrl}", iconPath: "res/image-search-icons/saucenao.svg", isEnabled: false },
		];
	}

	// Unique engines merged from the user's SSS backup, with requested renames and URL fixes.
	function createMergedBackupEngines(): SearchEngine[]
	{
		return [
			createDefaultEngine({
				name: "Yuanbao Search (元宝搜索)",
				searchUrl: "https://so.qq.com/isearch?query={searchTerms}",
				iconUrl: defaultEngineIcons.yuanbao.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "Qwen",
				searchUrl: "https://tongyi.aliyun.com/qianwen/?q={searchTerms}",
				iconUrl: defaultEngineIcons.qwen.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "Baidu Scholar (百度学术)",
				searchUrl: "https://xueshu.baidu.com/ndscholar/browse/search?wd={searchTerms}",
				iconUrl: defaultEngineIcons.baiduXueshu.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "PubMed",
				searchUrl: "https://pmc.ncbi.nlm.nih.gov/search/?term={searchTerms}",
				iconUrl: defaultEngineIcons.pubmed.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "Google Scholar mirror site",
				searchUrl: "https://www.googlescholar.pro/search_results.php?type=1&hl=zh-CN&as_sdt=0%252C5&q={searchTerms}",
				iconUrl: defaultEngineIcons.xueshu.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "Google Scholar",
				searchUrl: "https://scholar.google.com/scholar?q={searchTerms}",
				iconUrl: defaultEngineIcons.googleScholar.url,
			}),
			createDefaultEngine({
				name: "SciHub",
				searchUrl: "https://sci-hub.jp/{searchTerms}",
				iconUrl: defaultEngineIcons.scihub.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "CNKI",
				searchUrl: "https://kns.cnki.net/kns8s/defaultresult/index?crossids=&korder=SU&kw={searchTerms}",
				iconUrl: defaultEngineIcons.cnki.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "DOI",
				searchUrl: "https://doi.org/{searchTerms}",
				iconUrl: defaultEngineIcons.doi.url,
				encoding: "gbk",
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "PMID",
				searchUrl: "https://pubmed.ncbi.nlm.nih.gov/{searchTerms}/",
				iconUrl: defaultEngineIcons.pmid.url,
				isEnabled: false,
			}),
		];
	}

	// AI chat/search engines (disabled by default; some require signing in to the service first).
	function createDefaultAiSearchEngines(): SearchEngine[]
	{
		return [
			createDefaultEngine({
				name: "ChatGPT",
				searchUrl: "https://chatgpt.com/?q={searchTerms}",
				iconUrl: defaultEngineIcons.chatgpt.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "Claude",
				searchUrl: "https://claude.ai/new?q={searchTerms}",
				iconUrl: defaultEngineIcons.claude.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "Grok",
				searchUrl: "https://grok.com/?q={searchTerms}",
				iconUrl: defaultEngineIcons.grok.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "Mistral",
				searchUrl: "https://chat.mistral.ai/chat?q={searchTerms}",
				iconUrl: defaultEngineIcons.mistral.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "DeepSeek",
				searchUrl: "https://chat.deepseek.com/?q={searchTerms}&autosend=1",
				iconUrl: defaultEngineIcons.deepseek.url,
				isEnabled: false,
			}),
		];
	}

	const defaultSettings: Settings =
	{
		// NOTE: When adding new variables, keep the same order used in the settings page, roughly divided by section.

		useDarkModeInOptionsPage: false,

		searchEngineIconsSource: SearchEngineIconsSource.Google,

		popupOpenBehaviour: PopupOpenBehaviour.Auto,
		middleMouseSelectionClickMargin: 14,
		popupLocation: PopupLocation.Cursor,
		popupDelay: 0,
		minSelectedCharacters: 0,
		maxSelectedCharacters: 0,
		allowPopupOnEditableFields: false,
		hidePopupOnPageScroll: true,
		hidePopupOnRightClick: true,
		hidePopupOnSearch: true,
		useEngineShortcutWithoutPopup: false,
		mouseLeftButtonBehaviour: OpenResultBehaviour.NewTabNextToThis,
		mouseRightButtonBehaviour: OpenResultBehaviour.NewTabNextToThis,
		mouseMiddleButtonBehaviour: OpenResultBehaviour.NewBgTabNextToThis,
		shortcutBehaviour: OpenResultBehaviour.NewBgTabNextToThis,
		popupAnimationDuration: 150,
		popupAnimationEasing: PopupAnimationEasing.EaseOutQuint,
		popupAnimationCustomEasing: "cubic-bezier(0.22, 1, 0.36, 1)",
		popupMaxLifetimeSeconds: 30,
		longPressMultiSearchEnabled: true,
		longPressDurationSeconds: 1.5,
		multiSearchEngineIds: null,
		autoCopyToClipboard: AutoCopyToClipboard.Off,
		websiteBlocklist: "",

		showSelectionTextField: true,
		selectionTextFieldLocation: SelectionTextFieldLocation.Top,
		useSingleRow: true,
		nPopupIconsPerRow: 4,
		iconAlignmentInGrid: IconAlignment.Middle,
		popupItemSize: 24,
		popupSeparatorWidth: 30,
		popupItemPadding: 2,
		popupItemVerticalPadding: 1,
		popupItemHoverBehaviour: ItemHoverBehaviour.HighlightAndMove,
		popupItemBorderRadius: 0,
		popupVisualStyle: PopupVisualStyle.M3Glass,
		popupDarkMode: PopupDarkMode.Auto,
		popupShadowEnabled: true,
		popupBorderWidth: 1,
		popupBorderFollowThemeColor: false,
		popupBorderColor: "#7E3FF1",
		popupBlurAmount: 24,
		adaptHighlightColorToPageTheme: false,
		popupBackgroundColor: "#FFFFFF",
		popupHighlightColor: "#7E3FF1",
		popupInputColor: "#DEDDEB",
		popupPaddingX: 4,
		popupPaddingY: 4,
		popupOffsetX: 0,
		popupOffsetY: 0,
		popupBorderRadius: 4,
		useCustomPopupCSS: false,
		customPopupCSS: "",

		enableEnginesInContextMenu: true,
		contextMenuItemBehaviour: OpenResultBehaviour.NewTabNextToThis,
		contextMenuItemRightButtonBehaviour: OpenResultBehaviour.NewTabNextToThis,
		contextMenuItemMiddleButtonBehaviour: OpenResultBehaviour.NewBgTabNextToThis,
		contextMenuString: "Search for “%s”",
		// sectionsExpansionState: {},

		resultsPanelProvider: "bing",
		resultsPanelMaxResults: 8,
		prewarmResultsPanel: true,
		translatePanelProvider: "google",
		translatePanelTargetLanguage: "zh-CN",
		translatePanelApiKey: "",
		aiProvider: "free-qwen",
		aiApiKey: "",
		aiModel: "",
		aiBaseUrl: "",
		aiProviderProfiles: {},
		includeSecretsInBackups: false,
		aiPromptLeft: "请解释下面选中内容的含义（名词解释），用简洁清晰的语言回答：\n\n{{text}}",
		aiPromptRight: "请用要点总结下面选中内容的核心意思：\n\n{{text}}",
		aiPromptMiddle: "请翻译下面选中内容：如果原文是中文，翻译成英文；否则翻译成中文。只给出译文：\n\n{{text}}",

		enableRestrictedSelectionCopy: false,

		enableImageSearch: true,
		imageSearchEngines: createDefaultImageSearchEngines(),

		searchEngines: [

			// special engines (SearchEngine_SSS or a subclass)
			// Layout: panels/actions on the left, copy/open in the middle, search engines on the right,
			// with separators between the three modules.

			createDefaultEngine({
				type: SearchEngineType.SSS,
				id: "searchResultsPanel",
			}),
			createDefaultEngine({
				type: SearchEngineType.SSS,
				id: "translatePanel",
			}),
			createDefaultEngine({
				type: SearchEngineType.SSS,
				id: "aiPanel",
			}),
			createDefaultEngine({
				type: SearchEngineType.SSS,
				id: "multiSearch",
			}),
			createDefaultEngine({
				type: SearchEngineType.SSS,
				id: "separator",
			}),
			createDefaultEngine({
				type: SearchEngineType.SSS,
				id: "copyToClipboard",
				isPlainText: false,
			}),
			createDefaultEngine({
				type: SearchEngineType.SSS,
				id: "openAsLink",
			}),
			createDefaultEngine({
				type: SearchEngineType.SSS,
				id: "separator",
			}),

			// actual search engines (SearchEngine_Custom)

			createDefaultEngine({
				name: "Google",
				searchUrl: "https://www.google.com/search?q={searchTerms}",
				iconUrl: defaultEngineIcons.google.url,
			}),
			createDefaultEngine({
				name: "Bing",
				searchUrl: "https://www.bing.com/search?q={searchTerms}",
				iconUrl: defaultEngineIcons.bing.url,
			}),
			createDefaultEngine({
				name: "DuckDuckGo",
				searchUrl: "https://duckduckgo.com/?q={searchTerms}",
				iconUrl: defaultEngineIcons.duckduckgo.url,
			}),
			createDefaultEngine({
				name: "Yandex.ru",
				searchUrl: "https://yandex.ru/search/?text={searchTerms}",
				iconUrl: defaultEngineIcons.yandex.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "Baidu",
				searchUrl: "https://www.baidu.com/s?wd={searchTerms}",
				iconUrl: defaultEngineIcons.baidu.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "YouTube",
				searchUrl: "https://www.youtube.com/results?search_query={searchTerms}",
				iconUrl: defaultEngineIcons.youtube.url,
			}),
			createDefaultEngine({
				name: "IMDB",
				searchUrl: "https://www.imdb.com/find?s=all&q={searchTerms}",
				iconUrl: defaultEngineIcons.imdb.url,
			}),
			createDefaultEngine({
				name: "Wikipedia (en)",
				searchUrl: "https://en.wikipedia.org/wiki/Special:Search?search={searchTerms}",
				iconUrl: defaultEngineIcons.wikipedia.url,
			}),
			createDefaultEngine({
				name: "Amazon.com",
				searchUrl: "https://www.amazon.com/s?url=search-alias%3Daps&field-keywords={searchTerms}",
				iconUrl: defaultEngineIcons.amazon.url,
			}),
			// createDefaultEngine({
			// 	name: "Amazon.co.uk",
			// 	searchUrl: "https://www.amazon.co.uk/s?url=search-alias%3Daps&field-keywords={searchTerms}",
			// 	iconUrl: defaultEngineIcons.amazon.url,
			// 	isEnabled: false,
			// }),
			createDefaultEngine({
				name: "eBay.com",
				searchUrl: "https://www.ebay.com/sch/{searchTerms}",
				iconUrl: defaultEngineIcons.ebay.url,
				isEnabled: false,
			}),
			// createDefaultEngine({
			// 	name: "eBay.co.uk",
			// 	searchUrl: "https://www.ebay.co.uk/sch/{searchTerms}",
			// 	iconUrl: defaultEngineIcons.ebay.url,
			// 	isEnabled: false,
			// }),
			createDefaultEngine({
				name: "Translate to EN",
				searchUrl: "https://translate.google.com/?sl=auto&tl=en&op=translate&text={searchTerms}",
				iconUrl: defaultEngineIcons.translate.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "Google Maps",
				searchUrl: "https://www.google.com/maps/search/{searchTerms}",
				iconUrl: defaultEngineIcons.maps.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "Steam",
				searchUrl: "https://store.steampowered.com/search/?term={searchTerms}",
				iconUrl: defaultEngineIcons.steam.url,
				isEnabled: false,
			}),
			createDefaultEngine({
				name: "(Example) Search current site on Google",
				searchUrl: "https://www.google.com/search?q={searchTerms} site:{hostname}",
				iconUrl: defaultEngineIcons.google.url,
				isEnabled: false,
			}),

			// Merged from the user's SSS settings backup (unique engines only).
			...createMergedBackupEngines(),

			// AI chat/search engines (disabled by default).
			...createDefaultAiSearchEngines(),
		],

		// Icon cache for every engine that comes active by default in SSS. Other engines' icons will automatically fill this object when they are loaded in the options page.
		searchEnginesCache: createDefaultIconCache(),
	};

	if (DEBUG) { log("Startup time is: " + new Date().toLocaleString()); }

	let isFirstLoad: boolean = true;
	let browserVersion: number = 0;
	const sss: SSS = new SSS();

	// show message on installation
	browser.runtime.onInstalled.addListener(details => {
		if (details.reason == "install") {
			browser.tabs.create({ url: "/res/msg-pages/sss-intro.html" });
		}
	});

	// Register wake-up listeners synchronously, before loading any settings.
	let ready: Promise<void>;
	const afterReady = (action: () => any) => waitForReady().then(action).catch(getErrorHandler("Background operation failed."));
	// Messages that content scripts (running inside web pages) may send.
	const contentScriptMessages = ["getPopupSettings", "engineClick", "imageSearchClick", "cancelPanelRequest", "log"];
	// Messages only extension pages (the options page) may send.
	const extensionPageMessages = ["getDataForSettingsPage", "runBackwardsCompatibilityUpdates", "generateUniqueEngineId"];
	browser.runtime.onMessage.addListener((msg, sender, respond) => {
		if (!msg || msg.target === "offscreen" || !sender || sender.id !== browser.runtime.id) return;
		const isFromExtensionPage = typeof sender.url === "string" && sender.url.startsWith(browser.runtime.getURL(""));
		if (contentScriptMessages.indexOf(msg.type) < 0 && !(isFromExtensionPage && extensionPageMessages.indexOf(msg.type) >= 0)) return;
		waitForReady().then(() => onContentScriptMessage(msg, sender, respond)).catch(error => {
			console.warn("Message failed", error);
			respond({ error: String(error) });
		});
		return true;
	});
	browser.storage.onChanged.addListener(onSettingsChanged);
	browser.contextMenus.onClicked.addListener((info, tab) => afterReady(() => onContextMenuItemClicked(info, tab)));
	browser.commands.onCommand.addListener(command => afterReady(() => {
		if (sss.settings.popupOpenBehaviour !== PopupOpenBehaviour.Off) return onCommand(command);
	}));
	browser.webNavigation.onDOMContentLoaded.addListener(details => afterReady(() => {
		if (sss.settings.popupOpenBehaviour !== PopupOpenBehaviour.Off || sss.settings.useEngineShortcutWithoutPopup) return onDOMContentLoaded(details);
	}));
	// Single-page apps change the URL without loading a new document, so re-check the blocklist.
	const onSameDocumentNavigation = details => afterReady(() => onUrlChangedWithoutLoad(details));
	browser.webNavigation.onHistoryStateUpdated.addListener(onSameDocumentNavigation);
	browser.webNavigation.onReferenceFragmentUpdated.addListener(onSameDocumentNavigation);
	// Pending results/translation/AI requests must never follow a tab to a different document.
	if (browser.webNavigation.onBeforeNavigate) {
		browser.webNavigation.onBeforeNavigate.addListener(details => cancelPanelRequestsFor(details.tabId, details.frameId));
	}
	if (browser.tabs.onRemoved) {
		browser.tabs.onRemoved.addListener(tabId => cancelPanelRequestsFor(tabId, 0));
	}
	browser.runtime.onStartup.addListener(() => afterReady(() => setup_Popup()));
	ready = initializeBackground();
	ready.catch(getErrorHandler("Error loading settings."));

	async function initializeBackground(): Promise<void> {
		browserVersion = await BrowserCompat.version();
		await onSettingsAcquired(await browser.storage.local.get() as Settings);
	}

	function waitForReady(): Promise<void> {
		const observed = ready;
		return observed.catch(() => {
			// Share one retry across concurrent wake-up events after a transient failure.
			if (ready === observed) ready = initializeBackground();
			return ready;
		});
	}

	/* ------------------------------------ */
	/* -------------- SETUP --------------- */
	/* ------------------------------------ */

	const MENU_SETTING_KEYS = new Set(["enableEnginesInContextMenu", "contextMenuString", "searchEngines", "searchEnginesCache"]);
	const ACTIVATION_SETTING_KEYS = new Set(["useEngineShortcutWithoutPopup", "enableRestrictedSelectionCopy", "popupLocation", "popupOpenBehaviour", "middleMouseSelectionClickMargin", "popupDelay", "prewarmResultsPanel", "websiteBlocklist"]);

	// Main SSS setup. Called when settings are acquired for the first time, or whenever settings change.
	async function onSettingsAcquired(settings: Settings, changedKeys?: string[])
	{
		const fullSetup = isFirstLoad || !changedKeys;
		let doSaveSettings = false;

		// If settings object is empty, use defaults.
		if (settings === undefined || isObjectEmpty(settings)) {
			if (DEBUG) { log("Empty settings! Using defaults."); }
			settings = defaultSettings;	// not a copy, but we will exit this function right after
			doSaveSettings = true;
		} else if (isFirstLoad) {
			doSaveSettings = runBackwardsCompatibilityUpdates(settings);
		}

		if (doSaveSettings) {
			await browser.storage.local.set(settings);
		}

		uniqueIdToEngineDictionary = {};
		for (const engine of settings.searchEngines) {
			uniqueIdToEngineDictionary[engine.uniqueId] = engine;
		}

		// save settings and also keep subsets of them for content-script-related purposes
		sss.settings = settings;
		sss.activationSettingsForContentScript = getActivationSettingsForContentScript(settings);
		sss.settingsForContentScript = getPopupSettingsForContentScript(settings);
		sss.blockedWebsitesCache = buildBlockedWebsitesCache(settings.websiteBlocklist);

		if (fullSetup) {
			if (DEBUG) { log("loading ", settings); }
		}

		if (fullSetup) {
			await setup_ContextMenu();
			setup_Popup();
		} else {
			const changed = changedKeys || [];
			const menuChanged = changed.some(key => MENU_SETTING_KEYS.has(key));
			const activationChanged = changed.some(key => ACTIVATION_SETTING_KEYS.has(key));
			const popupChanged = changed.some(key => POPUP_SETTING_KEYS.has(key));
			if (menuChanged) await setup_ContextMenu();
			if (activationChanged) await updateSettingsOnAllTabs();
			else if (popupChanged) await updatePopupSettingsOnAllTabs();
		}

		if (isFirstLoad) {
			if (DEBUG) { log("Snapopup Search has started!"); }
			isFirstLoad = false;
		}
	}

	// small subset of settings needed for activating content scripts (no need to pass everything if the popup isn't ever called)
	function getActivationSettingsForContentScript(settings: Settings): ActivationSettings
	{
		const activationSettings = new ActivationSettings();
		activationSettings.useEngineShortcutWithoutPopup = settings.useEngineShortcutWithoutPopup;
		activationSettings.enableRestrictedSelectionCopy = settings.enableRestrictedSelectionCopy === true;
		activationSettings.popupLocation = settings.popupLocation;
		activationSettings.popupOpenBehaviour = settings.popupOpenBehaviour;
		activationSettings.middleMouseSelectionClickMargin = settings.middleMouseSelectionClickMargin;
		activationSettings.popupDelay = settings.popupDelay;
		activationSettings.prewarmResultsPanel = settings.prewarmResultsPanel !== false;
		activationSettings.browserVersion = browserVersion;
		return activationSettings;
	}

	// settings for when a content script needs to show the popup
	// Explicit allow-list: secrets (API keys, per-provider profiles) and unrelated panel/storage settings never leave the background context.
	const CONTENT_SCRIPT_SETTING_KEYS: (keyof Settings)[] = [
		"adaptHighlightColorToPageTheme", "allowPopupOnEditableFields", "autoCopyToClipboard",
		"customPopupCSS", "enableImageSearch", "enableRestrictedSelectionCopy", "hidePopupOnPageScroll",
		"hidePopupOnRightClick", "hidePopupOnSearch", "iconAlignmentInGrid", "imageSearchEngines",
		"longPressDurationSeconds", "longPressMultiSearchEnabled", "maxSelectedCharacters",
		"middleMouseSelectionClickMargin", "minSelectedCharacters", "mouseLeftButtonBehaviour", "multiSearchEngineIds",
		"mouseMiddleButtonBehaviour", "mouseRightButtonBehaviour", "nPopupIconsPerRow",
		"popupAnimationCustomEasing", "popupAnimationDuration", "popupAnimationEasing",
		"popupBackgroundColor", "popupBlurAmount", "popupBorderColor", "popupBorderFollowThemeColor",
		"popupBorderRadius", "popupBorderWidth", "popupDarkMode", "popupDelay", "popupHighlightColor",
		"popupInputColor", "popupItemHoverBehaviour", "popupItemPadding", "popupItemSize",
		"popupItemVerticalPadding", "popupLocation", "popupMaxLifetimeSeconds", "popupOffsetX",
		"popupOffsetY", "popupOpenBehaviour", "popupPaddingX", "popupPaddingY", "popupSeparatorWidth",
		"popupShadowEnabled", "popupVisualStyle", "prewarmResultsPanel", "resultsPanelMaxResults",
		"resultsPanelProvider", "selectionTextFieldLocation", "shortcutBehaviour", "showSelectionTextField",
		"translatePanelProvider", "translatePanelTargetLanguage", "useCustomPopupCSS",
		"useEngineShortcutWithoutPopup", "useSingleRow"
	];
	const POPUP_SETTING_KEYS = new Set(CONTENT_SCRIPT_SETTING_KEYS.map(key => String(key)));

	function getPopupSettingsForContentScript(settings: Settings): ContentScriptSettings
	{
		const contentScriptSettings = new ContentScriptSettings();
		const contentScriptSettingsValues: any = {};
		for (const key of CONTENT_SCRIPT_SETTING_KEYS) {
			contentScriptSettingsValues[key] = settings[key];
		}
		const supportedEngines = settings.searchEngines.filter(engine => BrowserCompat.supportsEngine(engine));
		contentScriptSettingsValues.searchEngines = supportedEngines.filter(engine => engine.isEnabled);
		// Groups must be able to show every engine they contain, even when that engine is disabled in the popup.
		contentScriptSettingsValues.groupChildEngines = supportedEngines.filter(engine => engine.type !== SearchEngineType.SSS);
		contentScriptSettingsValues.searchEnginesCache = {};
		contentScriptSettings.settings = contentScriptSettingsValues as Settings;
		contentScriptSettings.sssIcons = sssIcons;	// add information about special SSS icons (normally not in settings because it doesn't change)

		// get icon cache for enabled engines and for all engines that can appear inside group menus
		for (const engine of supportedEngines)
		{
			if (engine.type !== SearchEngineType.SSS)
			{
				const iconUrl = (engine as SearchEngine_Custom).iconUrl;
				const iconCache: string = settings.searchEnginesCache[iconUrl];
				if (iconCache) {
					contentScriptSettingsValues.searchEnginesCache[iconUrl] = iconCache;
				}
			}
		}
		return contentScriptSettings;
	}

	// Builds an array of regular expressions based on the websites in the blocklist.
	// This makes it easier to just match the regex and a part of the URL later.
	function buildBlockedWebsitesCache(websitesBlocklistText: string): RegExp[]
	{
		websitesBlocklistText = websitesBlocklistText.trim();

		const websites: string[] = websitesBlocklistText.split("\n");
		const websiteRegexes: RegExp[] = [];

		for (let i = 0; i < websites.length; i++)
		{
			const website: string = websites[i].trim();
			if (website.length == 0) continue;

			let regexStr: string;

			if (website.startsWith("/") && website.endsWith("/"))
			{
				regexStr = website.substr(1, website.length-2);	// string without the / /
			}
			else if (website.includes("*"))
			{
				regexStr = escapeRegexString(website);
				regexStr = "^" + regexStr.split("\\*").join("(.*?)");	// ^ matches start of string, every * is replaced by a non greedy match for "any characters"
			}
			else
			{
				regexStr = "^" + escapeRegexString(website);	// ^ matches start of string
			}

			try {
				const regex = new RegExp(regexStr);
				websiteRegexes.push(regex);
			} catch (e) {
				console.warn("[WARNING] [Snapopup Search]\nRegex parse error in \"Website blocklist\". Problematic regex is:\n\n\t" + website + "\n\n" + e);
			}
		}

		return websiteRegexes;
	}

	function escapeRegexString(str: string): string
	{
		return str.replace(/[.*+\-?^${}()|[\]\\]/g, "\\$&"); // $& means the whole matched str
	}

	// Adds settings that were not available in older versions of SSS to the settings object.
	// For simplicity, all other code in SSS assumes that all settings exist and have a value.
	// This method ensures it, regardless of what SSS version the user last changed settings at.
	function runBackwardsCompatibilityUpdates(settings: Settings): boolean
	{
		let shouldSave: boolean = false;

		// in the comments you can see the first version of SSS where the setting was included
		if (createSettingIfNonExistent(settings, "popupItemVerticalPadding"))             shouldSave = true; // 3.1.0
		if (createSettingIfNonExistent(settings, "allowPopupOnEditableFields"))           shouldSave = true; // 3.6.0
		if (createSettingIfNonExistent(settings, "popupBorderRadius"))                    shouldSave = true; // 3.9.1
		if (createSettingIfNonExistent(settings, "popupItemBorderRadius"))                shouldSave = true; // 3.12.0
		if (createSettingIfNonExistent(settings, "minSelectedCharacters"))                shouldSave = true; // 3.13.0
		if (createSettingIfNonExistent(settings, "middleMouseSelectionClickMargin"))      shouldSave = true; // 3.14.1
		if (createSettingIfNonExistent(settings, "hidePopupOnRightClick"))                shouldSave = true; // 3.15.0
		if (createSettingIfNonExistent(settings, "popupSeparatorWidth"))                  shouldSave = true; // 3.21.0
		// if (createSettingIfNonExistent(settings, "popupOpenCommand"))                  shouldSave = true; // 3.22.0, removed in 3.48.0
		// if (createSettingIfNonExistent(settings, "popupDisableCommand"))               shouldSave = true; // 3.22.0, removed in 3.48.0
		if (createSettingIfNonExistent(settings, "iconAlignmentInGrid"))                  shouldSave = true; // 3.25.0
		if (createSettingIfNonExistent(settings, "popupDelay"))                           shouldSave = true; // 3.29.0
		if (createSettingIfNonExistent(settings, "maxSelectedCharacters"))                shouldSave = true; // 3.30.0
		if (createSettingIfNonExistent(settings, "contextMenuString"))                    shouldSave = true; // 3.32.0
		if (createSettingIfNonExistent(settings, "showSelectionTextField"))               shouldSave = true; // 3.40.0
		if (createSettingIfNonExistent(settings, "useCustomPopupCSS"))                    shouldSave = true; // 3.40.0
		if (createSettingIfNonExistent(settings, "customPopupCSS"))                       shouldSave = true; // 3.40.0
		if (createSettingIfNonExistent(settings, "selectionTextFieldLocation"))           shouldSave = true; // 3.41.0
		if (createSettingIfNonExistent(settings, "websiteBlocklist"))                     shouldSave = true; // 3.42.0
		if (createSettingIfNonExistent(settings, "useDarkModeInOptionsPage"))             shouldSave = true; // 3.43.0
		if (createSettingIfNonExistent(settings, "mouseRightButtonBehaviour"))            shouldSave = true; // 3.43.0
		if (createSettingIfNonExistent(settings, "contextMenuItemRightButtonBehaviour"))  shouldSave = true; // 3.43.0
		if (createSettingIfNonExistent(settings, "contextMenuItemMiddleButtonBehaviour")) shouldSave = true; // 3.43.0
		if (createSettingIfNonExistent(settings, "searchEngineIconsSource"))              shouldSave = true; // 3.44.0
		if (createSettingIfNonExistent(settings, "shortcutBehaviour"))                    shouldSave = true; // 3.46.0
		if (createSettingIfNonExistent(settings, "useEngineShortcutWithoutPopup"))        shouldSave = true; // 3.46.0
		if (createSettingIfNonExistent(settings, "popupVisualStyle"))                     shouldSave = true; // 4.0.0
		if (createSettingIfNonExistent(settings, "resultsPanelProvider"))                 shouldSave = true; // 4.0.0
		if (createSettingIfNonExistent(settings, "resultsPanelMaxResults"))               shouldSave = true; // 4.0.0
		if (createSettingIfNonExistent(settings, "enableRestrictedSelectionCopy"))        shouldSave = true; // 4.0.0
		if (createSettingIfNonExistent(settings, "popupShadowEnabled"))                   shouldSave = true; // 4.0.0
		if (createSettingIfNonExistent(settings, "popupBorderWidth"))                     shouldSave = true; // 4.0.0 (beta3.1)
		if (createSettingIfNonExistent(settings, "popupBorderFollowThemeColor"))          shouldSave = true; // 4.0.0 (beta3.1)
		if (createSettingIfNonExistent(settings, "popupBorderColor"))                     shouldSave = true; // 4.0.0 (beta3.1)
		if (createSettingIfNonExistent(settings, "popupInputColor"))                      shouldSave = true; // 4.0.0 (beta3.2)
		if (createSettingIfNonExistent(settings, "longPressMultiSearchEnabled"))          shouldSave = true; // 4.0.0 (beta3.2)
		if (createSettingIfNonExistent(settings, "longPressDurationSeconds"))             shouldSave = true; // 4.0.0 (beta3.2)
		if (createSettingIfNonExistent(settings, "multiSearchEngineIds"))                 shouldSave = true; // 4.0.0 (beta3.2)
		if (createSettingIfNonExistent(settings, "popupBlurAmount"))                      shouldSave = true; // 4.0.0 (beta2)
		if (createSettingIfNonExistent(settings, "enableImageSearch"))                    shouldSave = true; // 4.0.0 (beta2)
		if (createSettingIfNonExistent(settings, "imageSearchEngines"))                   shouldSave = true; // 4.0.0 (beta2)
		if (createSettingIfNonExistent(settings, "prewarmResultsPanel"))                   shouldSave = true; // 4.0.0 (beta2.1)
		if (createSettingIfNonExistent(settings, "adaptHighlightColorToPageTheme"))       shouldSave = true; // 4.0.0
		if (createSettingIfNonExistent(settings, "popupAnimationEasing"))                 shouldSave = true; // 4.0.0
		if (createSettingIfNonExistent(settings, "popupAnimationCustomEasing"))           shouldSave = true; // 4.0.0
		if (createSettingIfNonExistent(settings, "popupMaxLifetimeSeconds"))              shouldSave = true; // 4.0.0
		if (createSettingIfNonExistent(settings, "popupDarkMode"))                        shouldSave = true; // 4.0.0 (beta2)
		if (createSettingIfNonExistent(settings, "translatePanelProvider"))               shouldSave = true; // 4.0.0 (beta2)
		if (createSettingIfNonExistent(settings, "translatePanelTargetLanguage"))         shouldSave = true; // 4.0.0 (beta2)
		if (createSettingIfNonExistent(settings, "translatePanelApiKey"))                 shouldSave = true; // 4.0.0 (beta2)
		if (createSettingIfNonExistent(settings, "aiProvider"))                           shouldSave = true; // 4.0.0 (beta2)
		if (createSettingIfNonExistent(settings, "aiApiKey"))                             shouldSave = true; // 4.0.0 (beta2)
		if (createSettingIfNonExistent(settings, "aiModel"))                              shouldSave = true; // 4.0.0 (beta2)
		if (createSettingIfNonExistent(settings, "aiBaseUrl"))                            shouldSave = true; // 4.0.0 (beta2)
		if (createSettingIfNonExistent(settings, "aiPromptLeft"))                         shouldSave = true; // 4.0.0 (beta2)
		if (createSettingIfNonExistent(settings, "aiPromptRight"))                        shouldSave = true; // 4.0.0 (beta2)
		if (createSettingIfNonExistent(settings, "aiPromptMiddle"))                       shouldSave = true; // 4.0.0 (beta2)

		// 4.0.0 (beta1.1):
		// - popupVisualStyle was split into three tiers; migrate the old two values.
		// - the previous default popup animation duration was 100ms, the new default is 150ms.
		// - sanitise the newly added settings so corrupted/edited storage can never break the popup.
		const legacyVisualStyle: string = settings.popupVisualStyle;
		if (legacyVisualStyle === "expressive") {
			settings.popupVisualStyle = PopupVisualStyle.M3Glass;
			shouldSave = true;
		} else if (legacyVisualStyle === "classic") {
			settings.popupVisualStyle = PopupVisualStyle.Glass;
			shouldSave = true;
		} else if (legacyVisualStyle !== PopupVisualStyle.M3Glass
		        && legacyVisualStyle !== PopupVisualStyle.M3
		        && legacyVisualStyle !== PopupVisualStyle.Glass) {
			settings.popupVisualStyle = PopupVisualStyle.M3Glass;
			shouldSave = true;
		}
		if (settings.popupAnimationDuration === 100) {
			settings.popupAnimationDuration = 150;
			shouldSave = true;
		}
		if (!Number.isFinite(settings.popupAnimationDuration) || settings.popupAnimationDuration < 0) {
			settings.popupAnimationDuration = 150;
			shouldSave = true;
		}
		if (!Number.isFinite(settings.popupMaxLifetimeSeconds) || settings.popupMaxLifetimeSeconds < 0) {
			settings.popupMaxLifetimeSeconds = 30;
			shouldSave = true;
		}
		if (typeof settings.popupShadowEnabled !== "boolean") {
			settings.popupShadowEnabled = true;
			shouldSave = true;
		}
		if (typeof settings.popupBorderWidth !== "number" || !Number.isFinite(settings.popupBorderWidth) || settings.popupBorderWidth < 0) {
			settings.popupBorderWidth = 1;
			shouldSave = true;
		} else if (settings.popupBorderWidth > 20) {
			settings.popupBorderWidth = 20;
			shouldSave = true;
		}
		if (typeof settings.popupBorderFollowThemeColor !== "boolean") {
			settings.popupBorderFollowThemeColor = false;
			shouldSave = true;
		}
		if (typeof settings.popupBorderColor !== "string" || !/^#[0-9a-fA-F]{3,8}$/.test(settings.popupBorderColor.trim())) {
			settings.popupBorderColor = "#7E3FF1";
			shouldSave = true;
		}
		if (typeof settings.popupInputColor !== "string" || !/^#[0-9a-fA-F]{3,8}$/.test(settings.popupInputColor.trim())) {
			settings.popupInputColor = "#DEDDEB";
			shouldSave = true;
		}
		if (typeof settings.longPressMultiSearchEnabled !== "boolean") {
			settings.longPressMultiSearchEnabled = true;
			shouldSave = true;
		}
		if (!Number.isFinite(settings.longPressDurationSeconds)) {
			settings.longPressDurationSeconds = 1.5;
			shouldSave = true;
		} else {
			const duration = Math.max(0.3, Math.min(10, Math.round(settings.longPressDurationSeconds * 10) / 10));
			if (duration !== settings.longPressDurationSeconds) {
				settings.longPressDurationSeconds = duration;
				shouldSave = true;
			}
		}
		if (settings.multiSearchEngineIds !== null && !Array.isArray(settings.multiSearchEngineIds)) {
			settings.multiSearchEngineIds = null;
			shouldSave = true;
		} else if (Array.isArray(settings.multiSearchEngineIds)) {
			const seenIds: { [id: string]: boolean } = {};
			const ids: string[] = [];
			for (const id of settings.multiSearchEngineIds) {
				if (typeof id !== "string" || !id || seenIds[id]) continue;
				seenIds[id] = true;
				ids.push(id);
			}
			if (JSON.stringify(ids) !== JSON.stringify(settings.multiSearchEngineIds)) {
				settings.multiSearchEngineIds = ids;
				shouldSave = true;
			}
		}
		if (!Number.isFinite(settings.popupBlurAmount) || settings.popupBlurAmount < 0 || settings.popupBlurAmount > 64) {
			settings.popupBlurAmount = typeof settings.popupBlurAmount === "number" && Number.isFinite(settings.popupBlurAmount)
				? Math.max(0, Math.min(64, Math.round(settings.popupBlurAmount)))
				: 24;
			shouldSave = true;
		}
		if (typeof settings.adaptHighlightColorToPageTheme !== "boolean") {
			settings.adaptHighlightColorToPageTheme = false;
			shouldSave = true;
		}
		const validEasings = [
			PopupAnimationEasing.EaseOutQuint, PopupAnimationEasing.EaseOutExpo, PopupAnimationEasing.EaseOutCubic,
			PopupAnimationEasing.EaseOutBack, PopupAnimationEasing.M3Emphasized, PopupAnimationEasing.Linear,
			PopupAnimationEasing.Custom,
		];
		if (validEasings.indexOf(settings.popupAnimationEasing) < 0) {
			settings.popupAnimationEasing = PopupAnimationEasing.EaseOutQuint;
			shouldSave = true;
		}
		if (typeof settings.popupAnimationCustomEasing !== "string") {
			settings.popupAnimationCustomEasing = "cubic-bezier(0.22, 1, 0.36, 1)";
			shouldSave = true;
		}

		// 4.0.0 (beta2): dark mode switch and translate panel settings.
		if (settings.popupDarkMode !== PopupDarkMode.Auto
		 && settings.popupDarkMode !== PopupDarkMode.Off
		 && settings.popupDarkMode !== PopupDarkMode.On) {
			settings.popupDarkMode = PopupDarkMode.Auto;
			shouldSave = true;
		}
		if (typeof settings.translatePanelProvider !== "string") {
			settings.translatePanelProvider = "google";
			shouldSave = true;
		}
		if (typeof settings.translatePanelTargetLanguage !== "string") {
			settings.translatePanelTargetLanguage = "zh-CN";
			shouldSave = true;
		}
		if (typeof settings.translatePanelApiKey !== "string") {
			settings.translatePanelApiKey = "";
			shouldSave = true;
		}
		if (typeof TranslateAPI !== "undefined") {
			const provider = TranslateAPI.providerList.some(entry => entry.id === settings.translatePanelProvider) ? settings.translatePanelProvider : "google";
			if (provider !== settings.translatePanelProvider) {
				settings.translatePanelProvider = provider;
				shouldSave = true;
			}
			const target = TranslateAPI.normalizeTargetLanguage(settings.translatePanelTargetLanguage);
			if (target !== settings.translatePanelTargetLanguage) {
				settings.translatePanelTargetLanguage = target;
				shouldSave = true;
			}
		}

		// 4.0.0 (beta2): AI panel settings.
		for (const key of ["aiProvider", "aiApiKey", "aiModel", "aiBaseUrl", "aiPromptLeft", "aiPromptRight", "aiPromptMiddle"]) {
			if (typeof settings[key] !== "string") {
				settings[key] = defaultSettings[key];
				shouldSave = true;
			}
		}
		if (typeof AIAPI !== "undefined") {
			const aiProvider = AIAPI.normalizeProviderId(settings.aiProvider);
			if (aiProvider !== settings.aiProvider) {
				settings.aiProvider = aiProvider;
				shouldSave = true;
			}
			const profiles = settings.aiProviderProfiles;
			if (!profiles || typeof profiles !== "object" || Array.isArray(profiles)) {
				const migratedProfiles: { [providerId: string]: AiProviderProfile } = {};
				const activeDefinition = AIAPI.getProviderDefinition(aiProvider);
				if (activeDefinition.kind !== "free") {
					migratedProfiles[aiProvider] = {
						apiKey: settings.aiApiKey || "",
						model: settings.aiModel || "",
						baseUrl: settings.aiBaseUrl || ""
					};
				} else {
					settings.aiApiKey = "";
					settings.aiModel = "";
					settings.aiBaseUrl = "";
				}
				settings.aiProviderProfiles = migratedProfiles;
				shouldSave = true;
			} else {
				for (const providerId of Object.keys(profiles)) {
					const entry = profiles[providerId];
					if (!entry || typeof entry !== "object") {
						delete profiles[providerId];
						shouldSave = true;
						continue;
					}
					const definition = AIAPI.getProviderDefinition(providerId);
					const normalizedProfile: AiProviderProfile = {
						apiKey: definition.kind === "free" ? "" : (typeof entry.apiKey === "string" ? entry.apiKey : ""),
						model: typeof entry.model === "string" ? entry.model : "",
						baseUrl: typeof entry.baseUrl === "string" ? entry.baseUrl : ""
					};
					if (normalizedProfile.apiKey !== entry.apiKey || normalizedProfile.model !== entry.model || normalizedProfile.baseUrl !== entry.baseUrl) {
						profiles[providerId] = normalizedProfile;
						shouldSave = true;
					}
				}
				const activeDefinition = AIAPI.getProviderDefinition(aiProvider);
				if (activeDefinition.kind === "free" && (settings.aiApiKey || settings.aiModel || settings.aiBaseUrl)) {
					settings.aiApiKey = "";
					settings.aiModel = "";
					settings.aiBaseUrl = "";
					shouldSave = true;
				}
			}
			if (typeof settings.includeSecretsInBackups !== "boolean") {
				settings.includeSecretsInBackups = false;
				shouldSave = true;
			}
		}

		// 4.0.0 (beta2): image search settings.
		if (typeof settings.enableImageSearch !== "boolean") {
			settings.enableImageSearch = true;
			shouldSave = true;
		}
		{
			const defaults = createDefaultImageSearchEngines();
			if (!Array.isArray(settings.imageSearchEngines) || settings.imageSearchEngines.length === 0) {
				settings.imageSearchEngines = defaults;
				shouldSave = true;
			} else {
				const seen: { [id: string]: boolean } = {};
				const normalized: ImageSearchEngine[] = [];
				for (const entry of settings.imageSearchEngines) {
					if (!entry || typeof entry !== "object" || typeof entry.id !== "string" || !entry.id) continue;
					if (seen[entry.id]) continue;
					seen[entry.id] = true;
					const builtIn = defaults.find(candidate => candidate.id === entry.id);
					const name = typeof entry.name === "string" && entry.name.trim() ? entry.name : (builtIn ? builtIn.name : entry.id);
					const searchUrl = typeof entry.searchUrl === "string" && entry.searchUrl.trim() ? entry.searchUrl : (builtIn ? builtIn.searchUrl : "");
					const iconPath = typeof entry.iconPath === "string" && entry.iconPath.trim() ? entry.iconPath : (builtIn ? builtIn.iconPath : "");
					if (!searchUrl) continue;
					normalized.push({ id: entry.id, name, searchUrl, iconPath, isEnabled: entry.isEnabled !== false });
				}
				for (const builtIn of defaults) {
					if (!seen[builtIn.id]) normalized.push({ ...builtIn, isEnabled: false });
				}
				const changed = JSON.stringify(normalized) !== JSON.stringify(settings.imageSearchEngines);
				settings.imageSearchEngines = normalized;
				if (changed) shouldSave = true;
			}
		}

		// 4.0.0 (beta2.1): Search Panel pre-warm switch.
		if (typeof settings.prewarmResultsPanel !== "boolean") {
			settings.prewarmResultsPanel = true;
			shouldSave = true;
		}

		// 4.0.0 (beta1.1): popup icon left/right clicks used to default to "this-tab", so clicking
		// any popup icon replaced the page being read. Restore SSS's original default (open a new
		// tab next to the current one) once for everyone who still had the old default stored.
		// Runs only once so users can deliberately choose "this-tab" afterwards.
		if (!settings["popupClickDefaultMigrated"]) {
			if (settings.mouseLeftButtonBehaviour === OpenResultBehaviour.ThisTab) {
				settings.mouseLeftButtonBehaviour = OpenResultBehaviour.NewTabNextToThis;
			}
			if (settings.mouseRightButtonBehaviour === OpenResultBehaviour.ThisTab) {
				settings.mouseRightButtonBehaviour = OpenResultBehaviour.NewTabNextToThis;
			}
			settings["popupClickDefaultMigrated"] = true;
			shouldSave = true;
		}

		// 4.0.0: add the inline results panel action for existing installations.
		const hasResultsPanelEngine = settings.searchEngines.some(engine =>
			engine.type === SearchEngineType.SSS && (engine as SearchEngine_SSS).id === "searchResultsPanel");
		if (!hasResultsPanelEngine) {
			const openAsLinkIndex = settings.searchEngines.findIndex(engine =>
				engine.type === SearchEngineType.SSS && (engine as SearchEngine_SSS).id === "openAsLink");
			const panelEngine = createDefaultEngine({ type: SearchEngineType.SSS, id: "searchResultsPanel" });
			settings.searchEngines.splice(openAsLinkIndex >= 0 ? openAsLinkIndex + 1 : settings.searchEngines.length, 0, panelEngine);
			shouldSave = true;
		}

		// 4.0.0 (beta2): add the inline translate panel action for existing installations.
		const hasTranslatePanelEngine = settings.searchEngines.some(engine =>
			engine.type === SearchEngineType.SSS && (engine as SearchEngine_SSS).id === "translatePanel");
		if (!hasTranslatePanelEngine) {
			const resultsPanelIndex = settings.searchEngines.findIndex(engine =>
				engine.type === SearchEngineType.SSS && (engine as SearchEngine_SSS).id === "searchResultsPanel");
			const openAsLinkIndex = settings.searchEngines.findIndex(engine =>
				engine.type === SearchEngineType.SSS && (engine as SearchEngine_SSS).id === "openAsLink");
			const translateEngine = createDefaultEngine({ type: SearchEngineType.SSS, id: "translatePanel" });
			const insertIndex = resultsPanelIndex >= 0 ? resultsPanelIndex + 1 : (openAsLinkIndex >= 0 ? openAsLinkIndex + 1 : settings.searchEngines.length);
			settings.searchEngines.splice(insertIndex, 0, translateEngine);
			shouldSave = true;
		}

		// 4.0.0 (beta2): add the inline AI panel action for existing installations.
		const hasAiPanelEngine = settings.searchEngines.some(engine =>
			engine.type === SearchEngineType.SSS && (engine as SearchEngine_SSS).id === "aiPanel");
		if (!hasAiPanelEngine) {
			const translatePanelIndex = settings.searchEngines.findIndex(engine =>
				engine.type === SearchEngineType.SSS && (engine as SearchEngine_SSS).id === "translatePanel");
			const resultsPanelIndex = settings.searchEngines.findIndex(engine =>
				engine.type === SearchEngineType.SSS && (engine as SearchEngine_SSS).id === "searchResultsPanel");
			const openAsLinkIndex = settings.searchEngines.findIndex(engine =>
				engine.type === SearchEngineType.SSS && (engine as SearchEngine_SSS).id === "openAsLink");
			const aiEngine = createDefaultEngine({ type: SearchEngineType.SSS, id: "aiPanel" });
			const insertIndex = translatePanelIndex >= 0 ? translatePanelIndex + 1
				: (resultsPanelIndex >= 0 ? resultsPanelIndex + 1 : (openAsLinkIndex >= 0 ? openAsLinkIndex + 1 : settings.searchEngines.length));
			settings.searchEngines.splice(insertIndex, 0, aiEngine);
			shouldSave = true;
		}

		// 4.0.0 (beta3.1): add the multi-engine search action for existing installations.
		const isSssAction = (engine: SearchEngine, id: string) =>
			!!engine && engine.type === SearchEngineType.SSS && (engine as SearchEngine_SSS).id === id;
		const hasMultiSearchEngine = settings.searchEngines.some(engine => isSssAction(engine, "multiSearch"));
		if (!hasMultiSearchEngine) {
			const aiPanelIndex = settings.searchEngines.findIndex(engine => isSssAction(engine, "aiPanel"));
			const translatePanelIndex = settings.searchEngines.findIndex(engine => isSssAction(engine, "translatePanel"));
			const resultsPanelIndex = settings.searchEngines.findIndex(engine => isSssAction(engine, "searchResultsPanel"));
			const openAsLinkIndex = settings.searchEngines.findIndex(engine => isSssAction(engine, "openAsLink"));
			const insertIndex = aiPanelIndex >= 0 ? aiPanelIndex + 1
				: (translatePanelIndex >= 0 ? translatePanelIndex + 1
					: (resultsPanelIndex >= 0 ? resultsPanelIndex + 1
						: (openAsLinkIndex >= 0 ? openAsLinkIndex + 1 : settings.searchEngines.length)));
			settings.searchEngines.splice(insertIndex, 0, createDefaultEngine({ type: SearchEngineType.SSS, id: "multiSearch" }));
			shouldSave = true;
		}

		// 4.0.0 (beta3.1): migrate the old default layout (copy/open first) to the module layout:
		// panels/actions on the left, copy/open in the middle, search engines on the right.
		if (settings.searchEngines.length >= 6
			&& isSssAction(settings.searchEngines[0], "copyToClipboard")
			&& isSssAction(settings.searchEngines[1], "openAsLink")
			&& isSssAction(settings.searchEngines[2], "searchResultsPanel")) {
			const panels: SearchEngine[] = [];
			const middle: SearchEngine[] = [];
			const rest: SearchEngine[] = [];
			const existingSeparators: SearchEngine[] = [];
			for (const engine of settings.searchEngines) {
				if (isSssAction(engine, "separator")) {
					existingSeparators.push(engine);
				} else if (isSssAction(engine, "searchResultsPanel") || isSssAction(engine, "translatePanel")
					|| isSssAction(engine, "aiPanel") || isSssAction(engine, "multiSearch")) {
					panels.push(engine);
				} else if (isSssAction(engine, "copyToClipboard") || isSssAction(engine, "openAsLink")) {
					middle.push(engine);
				} else {
					rest.push(engine);
				}
			}
			const firstSeparator = existingSeparators[0] || createDefaultEngine({ type: SearchEngineType.SSS, id: "separator" });
			const secondSeparator = existingSeparators[1] || createDefaultEngine({ type: SearchEngineType.SSS, id: "separator" });
			settings.searchEngines = [...panels, firstSeparator, ...middle, secondSeparator, ...rest];
			shouldSave = true;
		}

		// 4.0.0 (beta3.1): normalise old names/URLs and append unique engines merged from the SSS backup.
		for (const engine of settings.searchEngines) {
			if (!engine || engine.type !== SearchEngineType.Custom) continue;
			const customEngine = engine as SearchEngine_Custom;
			const oldName = (customEngine.name || "").trim();
			const oldUrl = (customEngine.searchUrl || "").trim();
			if (oldName.toLowerCase() === "scihub" && oldUrl !== "https://sci-hub.jp/{searchTerms}") {
				customEngine.name = "SciHub";
				customEngine.searchUrl = "https://sci-hub.jp/{searchTerms}";
				if (!customEngine.iconUrl || customEngine.iconUrl.indexOf("sci-hub") >= 0) {
					customEngine.iconUrl = defaultEngineIcons.scihub.url;
				}
				shouldSave = true;
			} else if (oldName === "PBMSerach") {
				customEngine.name = "PubMed";
				shouldSave = true;
			} else if ((oldName === "谷歌学术" || oldName === "学术搜索") && oldUrl.indexOf("googlescholar.pro") >= 0) {
				const newName = "Google Scholar mirror site";
				if (customEngine.name !== newName) {
					customEngine.name = newName;
					shouldSave = true;
				}
			} else if (oldName === "谷歌学术" && oldUrl.indexOf("scholar.google.com") >= 0) {
				customEngine.name = "Google Scholar";
				shouldSave = true;
			} else if ((oldName === "搜狗微信" || oldName === "元宝搜索") && oldUrl.indexOf("so.qq.com") >= 0) {
				customEngine.name = "Yuanbao Search (元宝搜索)";
				shouldSave = true;
			} else if (oldName === "百度学术" && oldUrl.indexOf("xueshu.baidu.com") >= 0) {
				customEngine.name = "Baidu Scholar (百度学术)";
				shouldSave = true;
			}
		}
		const existingEngineNames = new Set<string>();
		const existingEngineUrls = new Set<string>();
		for (const engine of settings.searchEngines) {
			if (!engine || engine.type !== SearchEngineType.Custom) continue;
			const customEngine = engine as SearchEngine_Custom;
			existingEngineNames.add((customEngine.name || "").trim().toLowerCase());
			existingEngineUrls.add((customEngine.searchUrl || "").trim());
		}
		for (const mergedEngine of createMergedBackupEngines()) {
			const customEngine = mergedEngine as SearchEngine_Custom;
			if (existingEngineNames.has(customEngine.name.trim().toLowerCase())
				|| existingEngineUrls.has(customEngine.searchUrl.trim())) continue;
			settings.searchEngines.push(mergedEngine);
			existingEngineNames.add(customEngine.name.trim().toLowerCase());
			existingEngineUrls.add(customEngine.searchUrl.trim());
			shouldSave = true;
		}

		// 4.0.0 (beta3.3): add the optional AI search engines once; users can disable or delete them afterwards.
		if (settings["beta33AiEnginesAdded"] !== true) {
			for (const aiEngine of createDefaultAiSearchEngines()) {
				const customEngine = aiEngine as SearchEngine_Custom;
				if (existingEngineNames.has(customEngine.name.trim().toLowerCase())
					|| existingEngineUrls.has(customEngine.searchUrl.trim())) continue;
				settings.searchEngines.push(aiEngine);
				existingEngineNames.add(customEngine.name.trim().toLowerCase());
				existingEngineUrls.add(customEngine.searchUrl.trim());
				shouldSave = true;
			}
			settings["beta33AiEnginesAdded"] = true;
			shouldSave = true;
		}

		// 4.0.0 (beta3.1 fix): apply the requested default enabled states once to known built-in engines.
		if (settings["beta31DefaultEnginesFixed"] !== true) {
			const builtInCustomEngines = new Map<string, SearchEngine_Custom>();
			for (const defaultEngine of defaultSettings.searchEngines) {
				if (defaultEngine.type === SearchEngineType.Custom) {
					builtInCustomEngines.set((defaultEngine as SearchEngine_Custom).searchUrl, defaultEngine as SearchEngine_Custom);
				}
			}
			for (const engine of settings.searchEngines) {
				if (!engine || engine.type !== SearchEngineType.Custom) continue;
				const defaultEngine = builtInCustomEngines.get((engine as SearchEngine_Custom).searchUrl);
				if (defaultEngine && engine.isEnabled !== defaultEngine.isEnabled) {
					engine.isEnabled = defaultEngine.isEnabled;
					shouldSave = true;
				}
			}
			settings["beta31DefaultEnginesFixed"] = true;
			shouldSave = true;
		}

		// 4.0.0 (beta3.1 brand refresh): move stored old-blue theme colors to the purple theme once.
		if (settings["themePurpleMigrated"] !== true) {
			for (const key of ["popupHighlightColor", "popupBorderColor"]) {
				const value = settings[key];
				if (typeof value === "string" && value.trim().toUpperCase() === "#3399FF") {
					settings[key] = "#7E3FF1";
					shouldSave = true;
				}
			}
			settings["themePurpleMigrated"] = true;
			shouldSave = true;
		}

		// 4.0.0 (beta3.2): update old default values once (separator width, Search Panel provider, Translate to EN).
		if (settings["beta32DefaultsMigrated"] !== true) {
			if (settings.popupSeparatorWidth === 60) {
				settings.popupSeparatorWidth = 30;
				shouldSave = true;
			}
			if (settings.resultsPanelProvider === "duckduckgo") {
				settings.resultsPanelProvider = "bing";
				shouldSave = true;
			}
			for (const engine of settings.searchEngines) {
				if (!engine || engine.type !== SearchEngineType.Custom) continue;
				const customEngine = engine as SearchEngine_Custom;
				if (customEngine.searchUrl === "https://translate.google.com/?sl=auto&tl=en&op=translate&text={searchTerms}" && customEngine.isEnabled) {
					customEngine.isEnabled = false;
					shouldSave = true;
				}
			}
			settings["beta32DefaultsMigrated"] = true;
			shouldSave = true;
		}

		// 3.7.0
		// convert old unchangeable browser-imported engines to normal ones
		for (const engine of settings.searchEngines)
		{
			if (engine.type === SearchEngineType.BrowserLegacy)
			{
				// a BrowserLegacy engine was essentially an old Custom engine with an id and iconSrc
				const customEngine = engine as SSS.SearchEngine_Custom;

				if (customEngine.iconUrl === undefined) {
					customEngine.iconUrl = customEngine["iconSrc"];
					delete customEngine["iconSrc"];
					delete customEngine["id"];
				}

				// just say that BrowserLegacy is a Custom engine from now on, since they are equivalent at this point
				customEngine.type = SearchEngineType.Custom;	// 3.47.0 (this specific line only)
				shouldSave = true;
			}
		}

		// 3.25.0
		// add isEnabledInContextMenu to all engines
		for (const engine of settings.searchEngines)
		{
			if (engine.isEnabledInContextMenu === undefined) {
				engine.isEnabledInContextMenu = engine.type !== SearchEngineType.SSS && (engine.isEnabled || settings.contextMenuEnginesFilter === ContextMenuEnginesFilter.All);
				shouldSave = true;
			}
		}

		// 3.47.0
		for (const engine of settings.searchEngines) {
			if (engine.uniqueId === undefined) {
				engine.uniqueId = generateUniqueEngineId(engine);
				shouldSave = true;
			}
		}

		// 3.48.0
		// Settings "popupOpenCommand" and "popupDisableCommand" could be deleted now, but we are
		// keeping them in case SSS needs to be reverted to the old version for some reason.
		if (upgradeDefaultEngineIcons(settings)) shouldSave = true;

		// Favicon Kit (api.faviconkit.com) was shut down, so switch its users to Google's favicon service.
		if ((settings.searchEngineIconsSource as string) === "favicon-kit") {
			settings.searchEngineIconsSource = SearchEngineIconsSource.Google;
			shouldSave = true;
		}

		return shouldSave;
	}

	function upgradeDefaultEngineIcons(settings: Settings): boolean
	{
		let changed = false;
		const icons = Object.keys(defaultEngineIcons).map(id => defaultEngineIcons[id]);
		for (const engine of settings.searchEngines) {
			if (engine.type !== SearchEngineType.Custom) continue;
			const custom = engine as SearchEngine_Custom;
			const original = defaultSettings.searchEngines.find(candidate => candidate.type === SearchEngineType.Custom
				&& (candidate as SearchEngine_Custom).searchUrl === custom.searchUrl) as SearchEngine_Custom;
			if (!original) continue;
			const icon = icons.find(candidate => candidate.url === original.iconUrl && candidate.legacyUrl === custom.iconUrl);
			if (icon) {
				custom.iconUrl = icon.url;
				changed = true;
			}
		}
		if (!settings.searchEnginesCache) {
			settings.searchEnginesCache = {};
			changed = true;
		}
		const bundled = createDefaultIconCache();
		for (const url of Object.keys(bundled)) {
			if (settings.searchEnginesCache[url] !== bundled[url]) {
				settings.searchEnginesCache[url] = bundled[url];
				changed = true;
			}
		}
		return changed;
	}

	function createSettingIfNonExistent(settings: Settings, settingName: string): boolean
	{
		if (settings[settingName] === undefined) {
			settings[settingName] = defaultSettings[settingName];
			return true;
		}
		return false;
	}

	// Generates a unique string ID to be used for an engine, and stores the engine in the IDs dictionary (if engine is provided).
	function generateUniqueEngineId(engine: SearchEngine = null): string
	{
		let uniqueId: string = null;
		let isUnique = false;

		// generate until unique (first try almost every time)
		while (!isUnique)
		{
			uniqueId = Math.random().toString(36).substring(2);	// substring(2) removes "0." from start
			isUnique = uniqueIdToEngineDictionary[uniqueId] === undefined;
		}

		if (engine !== null) {
			uniqueIdToEngineDictionary[uniqueId] = engine;
		}

		return uniqueId;
	}

	// Re-read settings when they change, then apply only the parts affected by the changed keys.
	function onSettingsChanged(changes: object, area: string)
	{
		if (area !== "local" || isObjectEmpty(changes)) return;
		const changedKeys = Object.keys(changes || {});

		if (DEBUG) { log("onSettingsChanged in " + area); }
		if (DEBUG) { log(changes); }

		ready = ready.catch(() => {}).then(async () => {
			await onSettingsAcquired(await browser.storage.local.get() as Settings, changedKeys);
		});
		ready.catch(getErrorHandler("Error updating settings."));
	}

	function updateSettingsOnAllTabs()
	{
		return browser.tabs.query({}).then(tabs => {
			for (const tab of tabs) {
				activateTab(tab);
			}
		}, getErrorHandler("Error querying tabs."));
	}

	function updatePopupSettingsOnAllTabs()
	{
		return browser.tabs.query({}).then(tabs => {
			for (const tab of tabs) {
				if (typeof tab.id !== "number") continue;
				browser.tabs.sendMessage(tab.id, {
					type: "updatePopupSettings",
					popupSettings: sss.settingsForContentScript,
				}, {}).then(() => {}, () => {});	// tabs without a content script are expected
			}
		}, getErrorHandler("Error querying tabs."));
	}

	function onUrlChangedWithoutLoad(details: { tabId: number, frameId: number, url: string })
	{
		// Blocking depends only on the top-level URL, and only matters if something is blocked at all.
		if (details.frameId !== 0 || details.tabId < 0 || sss.blockedWebsitesCache.length === 0) return;
		if (sss.settings.popupOpenBehaviour === PopupOpenBehaviour.Off && !sss.settings.useEngineShortcutWithoutPopup) return;
		activateTab({ id: details.tabId, url: details.url });	// all frames of the tab
	}

	function activateTab(tab: Pick<browser.tabs.Tab, "id" | "url">, frameId?: number)
	{
		browser.tabs.sendMessage(tab.id, {
			type: "activate",
			activationSettings: sss.activationSettingsForContentScript,
			isPageBlocked: isPageBlocked(tab),
		}, frameId === undefined ? {} : { frameId }).then(() => {}, () => {});	// suppress errors
	}

	function isPageBlocked(tab: Pick<browser.tabs.Tab, "url">): boolean
	{
		if (sss.blockedWebsitesCache === undefined) return false;	// can happen when reloading extension in about:debugging
		if (sss.blockedWebsitesCache.length == 0) return false;
		if (!tab.url) return false;	// tab.url is undefined if we don't have the "tabs" permission

		// NOTE: This indexOf assumes that if :// is present, it's right after the protocol, but here's a valid URL that breaks this:
		// "es:some text like http://abc.com" ("es" is the protocol used by the search tool Everything).
		const index = tab.url.indexOf("://");
		const url: string = index >= 0 ? tab.url.substr(index + 3) : tab.url;

		for (const regex of sss.blockedWebsitesCache)
		{
			if (url.match(regex)) {
				if (DEBUG) { log("regex " + regex + " matches this URL. BLOCKED " + url); }
				return true;
			}
		}

		return false;
	}

	// default error handler for promises
	function getErrorHandler(text: string): (reason: any) => void
	{
		if (DEBUG) {
			return error => { log(`${text} (${error})`); };
		} else {
			return error => console.warn(text, error);
		}
	}

	function isObjectEmpty(obj: object): boolean
	{
		for (let _ in obj) {
			return false;	// has at least one element
		}
		return true;
	}

	// act when a content script requests something from this script
	async function onContentScriptMessage(msg, sender, callbackFunc)
	{
		if (DEBUG) {
			if (msg.type !== "log") {
				log("msg.type: " + msg.type);
			}
		}

		switch (msg.type)
		{
			// messages from content script

			case "getPopupSettings":
				callbackFunc(sss.settingsForContentScript);
				break;

			case "cancelPanelRequest":
				if (sender.tab && typeof sender.tab.id === "number") {
					cancelPanelRequestsFor(sender.tab.id, sender.frameId ?? 0, typeof msg.documentToken === "string" ? msg.documentToken : undefined);
				}
				callbackFunc({ ok: true });
				break;

			case "engineClick": {
				// Content scripts run inside web pages, so never trust engine data from them: only accept the ID
				// of an enabled engine from our own settings, and a known opening behaviour.
				const engine = typeof msg.engineId === "string" && Object.prototype.hasOwnProperty.call(uniqueIdToEngineDictionary, msg.engineId)
					? uniqueIdToEngineDictionary[msg.engineId] : undefined;
				if (engine && engine.isEnabled && isOpenResultBehaviour(msg.openingBehaviour) && isValidUrl(msg.href)) {
					const allowMulti = sss.settings.longPressMultiSearchEnabled !== false;
					const multi = msg.multi === true && allowMulti;
					const panelContext: PanelRequestContext = {
						documentToken: typeof msg.documentToken === "string" ? msg.documentToken : "",
						documentId: sender && typeof (sender as any).documentId === "string" ? (sender as any).documentId : "",
						allowInject: false
					};
					if (engine.type === SearchEngineType.SSS && (engine as SearchEngine_SSS).id === "searchResultsPanel") {
						if (sender.tab && typeof sender.tab.id === "number") {
							afterReady(() => requestResultsPanel(sender.tab.id, sender.frameId ?? 0, msg.selection, multi, panelContext));
						}
					} else if (engine.type === SearchEngineType.SSS && (engine as SearchEngine_SSS).id === "translatePanel") {
						if (sender.tab && typeof sender.tab.id === "number") {
							afterReady(() => requestTranslatePanel(sender.tab.id, sender.frameId ?? 0, msg.selection, panelContext));
						}
					} else if (engine.type === SearchEngineType.SSS && (engine as SearchEngine_SSS).id === "aiPanel") {
						if (sender.tab && typeof sender.tab.id === "number") {
							afterReady(() => requestAiPanel(sender.tab.id, sender.frameId ?? 0, msg.selection, normalizeContextMenuButton(msg.button), multi, panelContext));
						}
					} else if (engine.type === SearchEngineType.SSS && (engine as SearchEngine_SSS).id === "multiSearch") {
						await onMultiSearchEngineClick(null, msg.openingBehaviour, msg.selection, msg.href);
					} else if (engine.type === SearchEngineType.Group) {
						// Long-pressing a Group opens only the engines inside that Group.
						await onSearchEngineClick(engine, msg.openingBehaviour, msg.selection, msg.href, null);
					} else if (multi) {
						await onMultiSearchEngineClick(engine, msg.openingBehaviour, msg.selection, msg.href);
					} else {
						await onSearchEngineClick(engine, msg.openingBehaviour, msg.selection, msg.href, null);
					}
				}
				callbackFunc({ ok: true });
				break;
			}

			case "imageSearchClick": {
				// Image search clicks come from content scripts: only accept enabled built-in image engines
				// from our own settings, a safe http(s) image URL and a known opening behaviour.
				const imageEngines = Array.isArray(sss.settings.imageSearchEngines) ? sss.settings.imageSearchEngines : [];
				const imageEngine = typeof msg.engineId === "string" ? imageEngines.find(engine => engine.id === msg.engineId) : undefined;
				const imageUrl = typeof msg.imageUrl === "string" ? msg.imageUrl.trim() : "";
				if (sss.settings.enableImageSearch === true && imageEngine && imageEngine.isEnabled
					&& isSafeHttpUrl(imageUrl) && imageUrl.length <= 4096
					&& isOpenResultBehaviour(msg.openingBehaviour)) {
					const targets: ImageSearchEngine[] = [imageEngine];
					if (msg.multi === true && sss.settings.longPressMultiSearchEnabled !== false) {
						for (const candidate of imageEngines) {
							if (candidate && candidate.isEnabled && candidate !== imageEngine && candidate.id && candidate.searchUrl) {
								targets.push(candidate);
							}
						}
					}
					let openingBehaviour = msg.openingBehaviour;
					let tabIndexOffset = 0;
					for (let i = 0; i < targets.length; i++) {
						if (i === 1) openingBehaviour = getNextOpeningBehaviourForMulti(openingBehaviour);
						const targetUrl = buildImageSearchTargetUrl(targets[i].searchUrl, imageUrl);
						if (!targetUrl) continue;
						await createTabForSearch(openingBehaviour, tabIndexOffset, targetUrl);
						if (openingBehaviour === OpenResultBehaviour.NewBgTabNextToThis) tabIndexOffset++;
					}
				}
				callbackFunc({ ok: true });
				break;
			}

			case "log":
				if (DEBUG) { log("[content script log]", msg.log); }
				callbackFunc({ ok: true });
				break;

			// messages from settings page

			case "getDataForSettingsPage":
				callbackFunc({
					DEBUG: DEBUG,
					browserVersion: browserVersion,
					sssIcons: sssIcons,
					defaultSettings: defaultSettings
				});
				break;

			case "runBackwardsCompatibilityUpdates":
				runBackwardsCompatibilityUpdates(msg.settings);
				callbackFunc(msg.settings);
				break;

			case "generateUniqueEngineId":
				// Generate an ID but don't provide any engine since this message happens for engines currently being created in the settings menu.
				// After the engine is created, the settings will be saved and we'll regenerate the IDs dictionary then.
				callbackFunc(generateUniqueEngineId());
				break;

			default: break;
		}
	}

	// "const enum" values have no runtime object to enumerate, so list them once here.
	const openResultBehaviours: string[] = [
		OpenResultBehaviour.ThisTab, OpenResultBehaviour.NewTab, OpenResultBehaviour.NewBgTab,
		OpenResultBehaviour.NewTabNextToThis, OpenResultBehaviour.NewBgTabNextToThis,
		OpenResultBehaviour.NewWindow, OpenResultBehaviour.NewBgWindow,
	];

	function isOpenResultBehaviour(value: any): value is OpenResultBehaviour
	{
		return openResultBehaviours.indexOf(value) >= 0;
	}

	function isValidUrl(value: any): value is string
	{
		if (typeof value !== "string") return false;
		try {
			new URL(value);
			return true;
		} catch {
			return false;
		}
	}

	function isSafeHttpUrl(value: any): value is string
	{
		if (typeof value !== "string" || !value) return false;
		try {
			const url = new URL(value);
			return url.protocol === "http:" || url.protocol === "https:";
		} catch {
			return false;
		}
	}

	export function buildImageSearchTargetUrl(template: string, imageUrl: string): string
	{
		if (typeof template !== "string" || template.indexOf("{imageUrl}") < 0) return "";
		const target = template.split("{imageUrl}").join(encodeURIComponent(imageUrl));
		return isSafeHttpUrl(target) ? target : "";
	}

	function createDefaultEngine(engine) : SearchEngine
	{
		engine.uniqueId = generateUniqueEngineId(engine);

		if (engine.type === undefined) {
			engine.type = SearchEngineType.Custom;
		}

		if (engine.isEnabled === undefined) {
			engine.isEnabled = true;
		}

		if (engine.isEnabledInContextMenu === undefined) {
			engine.isEnabledInContextMenu = engine.isEnabled;
		}

		return engine;
	}

	/* ------------------------------------ */
	/* ----------- CONTEXT MENU ----------- */
	/* ------------------------------------ */

	async function setup_ContextMenu()
	{
		// cleanup first
		await browser.contextMenus.removeAll();

		if (sss.settings.enableEnginesInContextMenu !== true) return;

		// define parent menu
		await BrowserCompat.createMenu({
			id: "sss",
			title: sss.settings.contextMenuString,
			contexts: ["selection"/* , "link" */],
			// The code in onContextMenuItemClicked already allows SSS to search by a link's text by right clicking it,
			// so uncommenting the above "link" context would magically add this feature. However, by default, SSS's
			// contextMenuString uses %s, which Firefox replaces ONLY with the currently selected text, MEANING that if you just
			// right click a link with nothing selected, the context menu would just say [Search for “%s”] with a literal %s.
			// Since this feels dumb, the feature is commented-out for now.
		});

		const engines: SearchEngine[] = sss.settings.searchEngines;

		// define sub options (one per engine)
		for (let i = 0; i < engines.length; i++)
		{
			const engine = engines[i];
			if (!engine.isEnabledInContextMenu || !BrowserCompat.supportsEngine(engine)) continue;

			const contextMenuOption = {
				id: "" + i,
				title: undefined,
				type: undefined,
				parentId: "sss",
				icons: undefined,
			};

			if (engine.type === SearchEngineType.SSS) {
				const concreteEngine = engine as SearchEngine_SSS;
				if (concreteEngine.id === "separator") {
					contextMenuOption.type = "separator";
					await BrowserCompat.createMenu(contextMenuOption);
					continue;
				}
				contextMenuOption.title = sssIcons[concreteEngine.id].name;
			} else {
				const concreteEngine = engine as SearchEngine_Custom;
				contextMenuOption.title = concreteEngine.name;
			}

			let icon: string;

			if (engine.type === SearchEngineType.SSS) {
				const concreteEngine = engine as SearchEngine_SSS;
				icon = sssIcons[concreteEngine.id].iconPath;
			}
			else {
				// Only use local sources (data: images or extension resources), never fetch a remote icon.
				const iconUrl: string = (engine as SearchEngine_NonSSS).iconUrl || "";
				icon = [iconUrl, sss.settings.searchEnginesCache[iconUrl]].find(isLocalIconSource) || GENERIC_ENGINE_ICON_PATH;
			}

			contextMenuOption.icons = { "32": icon };

			contextMenuOption.id = "" + i;
			await BrowserCompat.createMenu(contextMenuOption);
		}

	}

	function onContextMenuItemClicked(info: browser.contextMenus.OnClickData, tab: browser.tabs.Tab)
	{
		const menuId: number = parseInt(info.menuItemId as string);
		const selectedEngine: SearchEngine = sss.settings.searchEngines[menuId];
		const button = normalizeContextMenuButton(info?.button);
		const selectedText = info.selectionText ?? info.linkText ?? "";
		if (selectedEngine && selectedEngine.type === SearchEngineType.SSS && (selectedEngine as SearchEngine_SSS).id === "searchResultsPanel") {
			if (tab && typeof tab.id === "number") {
				return requestResultsPanel(tab.id, 0, selectedText);
			}
			return;
		}
		if (selectedEngine && selectedEngine.type === SearchEngineType.SSS && (selectedEngine as SearchEngine_SSS).id === "translatePanel") {
			if (tab && typeof tab.id === "number") {
				return requestTranslatePanel(tab.id, 0, selectedText);
			}
			return;
		}
		if (selectedEngine && selectedEngine.type === SearchEngineType.SSS && (selectedEngine as SearchEngine_SSS).id === "aiPanel") {
			if (tab && typeof tab.id === "number") {
				return requestAiPanel(tab.id, 0, selectedText, button);
			}
			return;
		}
		if (selectedEngine && selectedEngine.type === SearchEngineType.SSS && (selectedEngine as SearchEngine_SSS).id === "multiSearch") {
			return onMultiSearchEngineClick(null, getOpenResultBehaviourForContextMenu(button), selectedText, info.pageUrl);
		}
		return onSearchEngineClick(selectedEngine, getOpenResultBehaviourForContextMenu(button), selectedText, info.pageUrl, info.linkText);
	}

	// Firefox reports the mouse button used on the context menu item as 0/1/2 (the same values as
	// MouseEvent.button). Chrome and some older Firefox versions do not report it at all, in which
	// case the left-click behaviour applies. Values are normalised defensively because the API may
	// deliver them as strings.
	function normalizeContextMenuButton(button: any): number
	{
		if (button === 1 || button === "1") return 1;
		if (button === 2 || button === "2") return 2;
		return 0;
	}

	interface PanelRequestContext
	{
		documentToken?: string;
		documentId?: string;
		allowInject?: boolean;
	}

	interface ActivePanelRequest
	{
		id: number;
		key: string;
		tabId: number;
		frameId: number;
		documentToken: string;
		documentId: string;
		allowInject: boolean;
		controller: AbortController;
		cancelled: boolean;
	}

	const activePanelRequests: { [key: string]: ActivePanelRequest } = {};
	let nextPanelRequestId = 0;

	function panelRequestKey(tabId: number, frameId: number): string
	{
		return tabId + ":" + frameId;
	}

	function beginPanelRequest(tabId: number, frameId: number, context?: PanelRequestContext): ActivePanelRequest
	{
		const key = panelRequestKey(tabId, frameId);
		const previous = activePanelRequests[key];
		if (previous) {
			previous.cancelled = true;
			try { previous.controller.abort(); } catch (error) { /* ignore */ }
			delete activePanelRequests[key];
		}
		nextPanelRequestId++;
		const request: ActivePanelRequest = {
			id: nextPanelRequestId,
			key,
			tabId,
			frameId,
			documentToken: context && typeof context.documentToken === "string" ? context.documentToken : "",
			documentId: context && typeof context.documentId === "string" ? context.documentId : "",
			allowInject: !context || context.allowInject !== false,
			controller: new AbortController(),
			cancelled: false
		};
		activePanelRequests[key] = request;
		return request;
	}

	function isPanelRequestCurrent(request: ActivePanelRequest): boolean
	{
		return !request.cancelled && activePanelRequests[request.key] === request;
	}

	function finishPanelRequest(request: ActivePanelRequest): void
	{
		if (activePanelRequests[request.key] === request) delete activePanelRequests[request.key];
	}

	function cancelPanelRequestsFor(tabId: number, frameId: number, documentToken?: string): void
	{
		for (const key of Object.keys(activePanelRequests)) {
			const request = activePanelRequests[key];
			if (!request || request.tabId !== tabId) continue;
			const frameMatches = frameId === 0 || request.frameId === frameId;
			if (!frameMatches) continue;
			if (documentToken && request.documentToken && request.documentToken !== documentToken) continue;
			request.cancelled = true;
			try { request.controller.abort(); } catch (error) { /* ignore */ }
			delete activePanelRequests[key];
		}
	}

	function panelMessageMeta(request: ActivePanelRequest): any
	{
		const meta: any = { requestId: request.id };
		if (request.documentToken) meta.documentToken = request.documentToken;
		return meta;
	}

	function panelSendOptions(request: ActivePanelRequest): { documentId?: string; allowInject: boolean }
	{
		const options: { documentId?: string; allowInject: boolean } = { allowInject: request.allowInject };
		if (request.documentId) options.documentId = request.documentId;
		return options;
	}

	async function requestResultsPanel(tabId: number, frameId: number, selectionText: string, multi: boolean = false, context?: PanelRequestContext): Promise<void>
	{
		if (typeof selectionText !== "string" || !selectionText.trim()) return;
		const query = selectionText.trim();
		const providerId = sss.settings.resultsPanelProvider || "bing";
		const maxResults = Math.max(1, Math.min(20, sss.settings.resultsPanelMaxResults || 8));
		const request = beginPanelRequest(tabId, frameId, context);
		const meta = panelMessageMeta(request);
		const sendOptions = panelSendOptions(request);
		const signal = request.controller.signal;

		const knownProviders = typeof SearchResults !== "undefined" && Array.isArray(SearchResults.providerList)
			? SearchResults.providerList : [];
		const knownProviderIds = knownProviders.map(provider => provider.id);
		const primaryProviderId = multi && knownProviderIds.length > 0 && knownProviderIds.indexOf(providerId) < 0
			? knownProviderIds[0] : providerId;
		const providerIds = multi
			? [primaryProviderId, ...knownProviderIds.filter(id => id !== primaryProviderId)]
			: [providerId];

		const loadingPayload: any = {
			loading: true,
			query,
			engine: getResultsEngineInfo(primaryProviderId, query),
			results: [],
			tookMs: 0,
			darkMode: sss.settings.popupDarkMode
		};
		if (multi) {
			loadingPayload.multi = true;
			loadingPayload.providers = providerIds.map(id => getResultsEngineInfo(id, query));
		}
		try {
			// Show the panel with a loading state first so the user gets immediate feedback.
			await sendMessageToTab(tabId, frameId, Object.assign({ type: "showResultsPanel", payload: loadingPayload }, meta), sendOptions);
			if (!isPanelRequestCurrent(request)) return;

			let payload: any;
			if (multi && providerIds.length > 0) {
				const started = Date.now();
				const settled = await Promise.all(providerIds.map(async id => {
					const engineInfo = getResultsEngineInfo(id, query);
					try {
						const resultPayload = await SearchResults.fetchResults(query, id, maxResults, signal);
						return { engineInfo, resultPayload, error: "" };
					} catch (error) {
						return { engineInfo, resultPayload: null as any, error: getErrorMessage(error) };
					}
				}));
				if (!isPanelRequestCurrent(request) || signal.aborted) return;

				const mergedResults: any[] = [];
				const seenUrls = new Set<string>();
				const errors: string[] = [];
				for (const entry of settled) {
					if (entry.error) {
						errors.push(entry.engineInfo.name + ": " + entry.error);
						continue;
					}
					const results = entry.resultPayload && Array.isArray(entry.resultPayload.results) ? entry.resultPayload.results : [];
					for (const item of results) {
						if (!item || typeof item.url !== "string") continue;
						const key = item.url.trim().replace(/#.*$/, "");
						if (!key || seenUrls.has(key)) continue;
						seenUrls.add(key);
						mergedResults.push({
							title: item.title || "",
							url: item.url,
							snippet: item.snippet || "",
							source: entry.engineInfo.name
						});
					}
				}

				payload = {
					query,
					engine: getResultsEngineInfo(primaryProviderId, query),
					results: mergedResults,
					tookMs: Date.now() - started,
					multi: true,
					providers: settled.map(entry => entry.engineInfo)
				};
				if (mergedResults.length === 0 && errors.length > 0) {
					payload.error = errors.join("; ");
				}
			} else {
				try {
					payload = await SearchResults.fetchResults(query, providerId, maxResults, signal);
				} catch (error) {
					if (!isPanelRequestCurrent(request) || signal.aborted) return;
					payload = {
						query,
						engine: getResultsEngineInfo(providerId, query),
						results: [],
						tookMs: 0,
						error: getErrorMessage(error)
					};
				}
			}
			if (!isPanelRequestCurrent(request) || signal.aborted) return;
			payload.darkMode = sss.settings.popupDarkMode;
			await sendMessageToTab(tabId, frameId, Object.assign({ type: "showResultsPanel", payload }, meta), sendOptions);
		} finally {
			finishPanelRequest(request);
		}
	}

	async function requestTranslatePanel(tabId: number, frameId: number, selectionText: string, context?: PanelRequestContext): Promise<void>
	{
		if (typeof selectionText !== "string" || !selectionText.trim()) return;
		const text = selectionText.trim();
		const providerId = sss.settings.translatePanelProvider || "google";
		const targetLanguage = sss.settings.translatePanelTargetLanguage || "zh-CN";
		const apiKey = sss.settings.translatePanelApiKey || "";
		const provider = TranslateAPI.getProviderInfo(providerId, text, targetLanguage);
		const request = beginPanelRequest(tabId, frameId, context);
		const meta = panelMessageMeta(request);
		const sendOptions = panelSendOptions(request);
		const signal = request.controller.signal;

		try {
			await sendMessageToTab(tabId, frameId, Object.assign({
				type: "showTranslatePanel",
				payload: { loading: true, text, provider, translation: "", tookMs: 0, darkMode: sss.settings.popupDarkMode }
			}, meta), sendOptions);
			if (!isPanelRequestCurrent(request)) return;

			let payload: any;
			try {
				payload = await TranslateAPI.fetchTranslation(text, providerId, targetLanguage, apiKey, signal);
			} catch (error) {
				if (!isPanelRequestCurrent(request) || signal.aborted) return;
				payload = {
					text,
					provider,
					translation: "",
					tookMs: 0,
					error: getErrorMessage(error)
				};
			}
			if (!isPanelRequestCurrent(request) || signal.aborted) return;
			payload.darkMode = sss.settings.popupDarkMode;
			await sendMessageToTab(tabId, frameId, Object.assign({ type: "showTranslatePanel", payload }, meta), sendOptions);
		} finally {
			finishPanelRequest(request);
		}
	}

	async function requestAiPanel(tabId: number, frameId: number, selectionText: string, button: number, multi: boolean = false, context?: PanelRequestContext): Promise<void>
	{
		if (typeof selectionText !== "string" || !selectionText.trim()) return;
		const text = selectionText.trim();
		const settings = sss.settings;
		const providerId = typeof AIAPI !== "undefined" ? AIAPI.normalizeProviderId(settings.aiProvider) : (settings.aiProvider || "free-qwen");
		const definition = typeof AIAPI !== "undefined" ? AIAPI.getProviderDefinition(providerId) : null;
		const profiles = settings.aiProviderProfiles && typeof settings.aiProviderProfiles === "object" ? settings.aiProviderProfiles : null;
		const profile = profiles && profiles[providerId] && typeof profiles[providerId] === "object" ? profiles[providerId] : null;
		let apiKey = profile && typeof profile.apiKey === "string" ? profile.apiKey : (settings.aiApiKey || "");
		const model = profile && typeof profile.model === "string" ? profile.model : (settings.aiModel || "");
		const baseUrl = profile && typeof profile.baseUrl === "string" ? profile.baseUrl : (settings.aiBaseUrl || "");
		if (definition && definition.kind === "free") apiKey = "";
		const aiSettings = {
			provider: providerId,
			apiKey,
			model,
			baseUrl,
			promptLeft: settings.aiPromptLeft,
			promptRight: settings.aiPromptRight,
			promptMiddle: settings.aiPromptMiddle
		};
		const provider = AIAPI.getProviderInfo(aiSettings.provider, aiSettings.model);
		const buttons = multi ? [0, 1, 2] : [button];
		const variants = buttons.map(b => {
			const chosen = AIAPI.getPromptForMode(aiSettings, b);
			return {
				button: b,
				mode: chosen.mode,
				modeLabel: AIAPI.getModeLabel(chosen.mode),
				prompt: AIAPI.buildPrompt(chosen.template, text)
			};
		});
		const primary = variants[0];
		const modeLabel = multi ? "All prompts" : primary.modeLabel;
		const loadingPayload: any = {
			loading: true, text, answer: "", mode: primary.mode, modeLabel, provider, prompt: primary.prompt,
			oneShot: true, tookMs: 0, darkMode: settings.popupDarkMode
		};
		if (multi) {
			loadingPayload.multi = true;
			loadingPayload.variants = variants.map(variant => ({
				mode: variant.mode, modeLabel: variant.modeLabel, prompt: variant.prompt, provider,
				answer: "", error: "", tookMs: 0, loading: true
			}));
		}
		const request = beginPanelRequest(tabId, frameId, context);
		const meta = panelMessageMeta(request);
		const sendOptions = panelSendOptions(request);
		const signal = request.controller.signal;

		try {
			await sendMessageToTab(tabId, frameId, Object.assign({ type: "showAiPanel", payload: loadingPayload }, meta), sendOptions);
			if (!isPanelRequestCurrent(request)) return;

			let payload: any;
			if (multi) {
				const started = Date.now();
				const settled = await Promise.all(variants.map(async variant => {
					try {
						const result: any = await AIAPI.fetchAnswer(text, variant.button, aiSettings, signal);
						return {
							mode: variant.mode, modeLabel: variant.modeLabel, prompt: variant.prompt, provider,
							answer: result && typeof result.answer === "string" ? result.answer : "",
							error: result && result.error ? getErrorMessage(result.error) : "",
							tookMs: result && Number.isFinite(result.tookMs) ? result.tookMs : 0
						};
					} catch (error) {
						return {
							mode: variant.mode, modeLabel: variant.modeLabel, prompt: variant.prompt, provider,
							answer: "", error: getErrorMessage(error), tookMs: 0
						};
					}
				}));
				if (!isPanelRequestCurrent(request) || signal.aborted) return;
				payload = {
					text,
					answer: settled.map(variant => variant.modeLabel + "\n\n" + (variant.error || variant.answer)).join("\n\n---\n\n"),
					mode: primary.mode,
					modeLabel,
					provider,
					prompt: primary.prompt,
					oneShot: true,
					multi: true,
					variants: settled,
					tookMs: Date.now() - started
				};
			} else {
				try {
					payload = await AIAPI.fetchAnswer(text, button, aiSettings, signal);
				} catch (error) {
					if (!isPanelRequestCurrent(request) || signal.aborted) return;
					payload = {
						text,
						answer: "",
						mode: primary.mode,
						modeLabel: primary.modeLabel,
						provider,
						prompt: primary.prompt,
						oneShot: true,
						tookMs: 0,
						error: getErrorMessage(error)
					};
				}
			}
			if (!isPanelRequestCurrent(request) || signal.aborted) return;
			payload.darkMode = settings.popupDarkMode;
			await sendMessageToTab(tabId, frameId, Object.assign({ type: "showAiPanel", payload }, meta), sendOptions);
		} finally {
			finishPanelRequest(request);
		}
	}

	function getResultsEngineInfo(providerId: string, query: string): { id: string; name: string; searchUrl: string }
	{
		if (typeof SearchResults !== "undefined") {
			return SearchResults.getProviderInfo(providerId, query);
		}
		return { id: providerId, name: providerId, searchUrl: "https://www.bing.com/search?q=" + encodeURIComponent(query) };
	}

	function getErrorMessage(error: any): string
	{
		if (error && typeof error.message === "string") return error.message;
		return String(error);
	}

	async function sendMessageToTab(tabId: number, frameId: number, message: any, delivery?: { documentId?: string; allowInject?: boolean }): Promise<void>
	{
		const options: any = { frameId };
		if (delivery && delivery.documentId) options.documentId = delivery.documentId;
		try {
			await browser.tabs.sendMessage(tabId, message, options);
		} catch (error) {
			if (delivery && delivery.allowInject === false) {
				if (DEBUG) { log("Panel request was not delivered to the original document."); }
				return;
			}
			// The page may not have the content scripts injected yet (for example when using the context menu).
			try {
				const frames = await BrowserCompat.inject(tabId, frameId);
				const frameIds = frames === undefined ? [frameId] : frames;
				for (const id of frameIds) {
					await browser.tabs.sendMessage(tabId, message, { frameId: id });
				}
			} catch (injectError) {
				console.warn("Snapopup Search: could not deliver results panel message.", injectError);
			}
		}
	}

	function getOpenResultBehaviourForContextMenu(button: number): OpenResultBehaviour
	{
		let behaviour: OpenResultBehaviour;
		if (button === 1) behaviour = sss.settings.contextMenuItemMiddleButtonBehaviour;
		else if (button === 2) behaviour = sss.settings.contextMenuItemRightButtonBehaviour;
		else behaviour = sss.settings.contextMenuItemBehaviour;

		// Never let an unknown/stale value silently fall through to "do nothing" or to a wrong target.
		return isOpenResultBehaviour(behaviour) ? behaviour : OpenResultBehaviour.NewTabNextToThis;
	}

	/* ------------------------------------ */
	/* ------------ SHORTCUTS ------------- */
	/* ------------------------------------ */

	function onCommand(command: string)
	{
		switch (command)
		{
			case "open-popup":        return onOpenPopupCommand();
			case "toggle-auto-popup": return onToggleAutoPopupCommand();
		}
	}

	function onOpenPopupCommand()
	{
		if (DEBUG) { log("open-popup"); }
		return getActiveTab().then(tab => browser.tabs.sendMessage(tab.id, { type: "showPopup" }));
	}

	function onToggleAutoPopupCommand()
	{
		if (DEBUG) { log("toggle-auto-popup, sss.settings.popupOpenBehaviour: " + sss.settings.popupOpenBehaviour); }

		// toggles value between Auto and Keyboard
		if (sss.settings.popupOpenBehaviour === PopupOpenBehaviour.Auto) {
			return browser.storage.local.set({ popupOpenBehaviour: PopupOpenBehaviour.Keyboard });
		} else if (sss.settings.popupOpenBehaviour === PopupOpenBehaviour.Keyboard) {
			return browser.storage.local.set({ popupOpenBehaviour: PopupOpenBehaviour.Auto });
		}
	}

	/* ------------------------------------ */
	/* -------------- POPUP --------------- */
	/* ------------------------------------ */

	function setup_Popup()
	{
		// If the user has set the option to always use the engine shortcuts, we inject the script
		// even if the opening behaviour of the popup is set to Off (never).
		if (sss.settings.popupOpenBehaviour !== PopupOpenBehaviour.Off || sss.settings.useEngineShortcutWithoutPopup) {
			// register page load event and try to add the content script to all open pages
			return browser.tabs.query({}).then(installOnOpenTabs, getErrorHandler("Error querying tabs."));
		}
	}

	function onDOMContentLoaded(details)
	{
		return injectContentScript(details.tabId, details.frameId, false);
	}

	function installOnOpenTabs(tabs: browser.tabs.Tab[])
	{
		if (DEBUG) { log("installOnOpenTabs"); }

		for (const tab of tabs) {
			injectContentScriptIfNeeded(tab.id, undefined, true);	// inject on all frames if possible
		}
	}

	function injectContentScriptIfNeeded(tabId: number, frameId?: number, allFrames: boolean = false)
	{
		// try sending message to see if content script exists. if it errors then inject it
		browser.tabs.sendMessage(tabId, { type: "isAlive" }, frameId === undefined ? {} : { frameId }).then(
			msg => {
				if (msg === undefined) {
					injectContentScript(tabId, frameId, allFrames);
				}
			},
			() => injectContentScript(tabId, frameId, allFrames)
		);
	}

	function injectContentScript(tabId: number, frameId?: number, allFrames: boolean = false)
	{
		return BrowserCompat.inject(tabId, frameId, allFrames)
			.then(frames => browser.tabs.get(tabId).then(tab => {
				if (frames === undefined) activateTab(tab, frameId);
				else for (const injectedFrame of frames) activateTab(tab, injectedFrame);
			}))
			.catch(getErrorHandler("Page does not allow content-script injection."));
	}

	/* ------------------------------------ */
	/* ---------- ENGINE CLICKS ----------- */
	/* ------------------------------------ */

	function getNextOpeningBehaviourForMulti(openingBehaviour: OpenResultBehaviour): OpenResultBehaviour
	{
		switch (openingBehaviour) {
			case OpenResultBehaviour.ThisTab:            return OpenResultBehaviour.NewBgTabNextToThis;
			case OpenResultBehaviour.NewTab:             return OpenResultBehaviour.NewBgTab;
			case OpenResultBehaviour.NewBgTab:           return OpenResultBehaviour.NewBgTab;
			case OpenResultBehaviour.NewTabNextToThis:   return OpenResultBehaviour.NewBgTabNextToThis;
			case OpenResultBehaviour.NewBgTabNextToThis: return OpenResultBehaviour.NewBgTabNextToThis;
			case OpenResultBehaviour.NewWindow:          return OpenResultBehaviour.NewBgTabNextToThis;
			case OpenResultBehaviour.NewBgWindow:        return OpenResultBehaviour.NewBgTabNextToThis;
		}
		return openingBehaviour;
	}

	function collectMultiSearchEngines(clickedEngine: SearchEngine | null): SearchEngine[]
	{
		const engines: SearchEngine[] = [];
		const candidates = Array.isArray(sss.settings.searchEngines) ? sss.settings.searchEngines : [];
		const selectedIds = Array.isArray(sss.settings.multiSearchEngineIds) ? sss.settings.multiSearchEngineIds : null;
		for (const engine of candidates) {
			if (!engine || !engine.isEnabled) continue;
			if (engine.type !== SearchEngineType.Custom && engine.type !== SearchEngineType.BrowserSearchApi) continue;
			if (!BrowserCompat.supportsEngine(engine)) continue;
			if (selectedIds !== null && selectedIds.indexOf(engine.uniqueId) < 0) continue;
			engines.push(engine);
		}
		if (clickedEngine && (clickedEngine.type === SearchEngineType.Custom || clickedEngine.type === SearchEngineType.BrowserSearchApi)) {
			const index = engines.findIndex(engine => engine.uniqueId === clickedEngine.uniqueId);
			if (index > 0) {
				engines.splice(index, 1);
				engines.unshift(clickedEngine);
			} else if (index < 0 && clickedEngine.isEnabled && BrowserCompat.supportsEngine(clickedEngine)) {
				engines.unshift(clickedEngine);
			}
		}
		return engines;
	}

	async function onMultiSearchEngineClick(
		clickedEngine: SearchEngine | null,
		openingBehaviour: OpenResultBehaviour,
		searchText: string,
		href: string)
	{
		if (typeof searchText !== "string" || !searchText.trim()) return;
		const engines = collectMultiSearchEngines(clickedEngine);
		if (engines.length === 0) return;
		if (engines.length === 1) {
			await onSearchEngineClick(engines[0], openingBehaviour, searchText, href, null);
			return;
		}
		// Reuse the group expansion logic so the first engine uses the chosen opening behaviour and
		// the remaining engines open as background tabs next to it.
		const virtualGroup = new SearchEngine_Group();
		virtualGroup.uniqueId = "__multi_search__";
		virtualGroup.type = SearchEngineType.Group;
		virtualGroup.name = "Multi-search";
		virtualGroup.iconUrl = "";
		virtualGroup.isEnabled = true;
		virtualGroup.isEnabledInContextMenu = false;
		virtualGroup.shortcut = "";
		virtualGroup.color = "";
		virtualGroup.enginesUniqueIds = engines.map(engine => engine.uniqueId);
		await onSearchEngineClick(virtualGroup, openingBehaviour, searchText, href, null);
	}

	async function onSearchEngineClick(
		selectedEngine: SearchEngine,
		openingBehaviour: OpenResultBehaviour,
		searchText: string,
		href: string,
		linkText: string)
	{
		if (!selectedEngine || typeof searchText !== "string" || !searchText.trim()) return;
		// Check if it's a special SSS engine (engine groups never contain these).

		if (selectedEngine.type === SearchEngineType.SSS)
		{
			const engine_SSS = selectedEngine as SearchEngine_SSS;

			if (engine_SSS.id === "copyToClipboard") {
				// Only assume link if the searchText is the link text.
				// This prioritizes selection over link (since it shows on the "%s" part of the SSS context menu and causes confusion).
				if (searchText === linkText) {
					await BrowserCompat.copyText(linkText);
				} else {
					await copyToClipboard(selectedEngine as SearchEngine_SSS_Copy);
				}
			}
			else if (engine_SSS.id === "openAsLink") {
				const url: string = getOpenAsLinkSearchUrl(searchText);
				await createTabForSearch(openingBehaviour, 0, url);
				if (DEBUG) { log("open as link: " + url); }
			}

			return;
		}

		// Prepare a list of all engines to search (even if only one).

		let engines: SearchEngine[];

		if (selectedEngine.type === SearchEngineType.Group)
		{
			const visiting = new Set<SearchEngine_Group>();
			// Ignore missing references and cycles in imported groups.
			function fillWithGroupEngines(expandedEngines: SearchEngine[], groupEngine: SearchEngine_Group)
			{
				if (visiting.has(groupEngine)) return;
				visiting.add(groupEngine);
				for (const engineId of (groupEngine as SearchEngine_Group).enginesUniqueIds)
				{
					const engine = uniqueIdToEngineDictionary[engineId];
					if (!BrowserCompat.supportsEngine(engine)) continue;
					if (engine.type === SearchEngineType.Group) {
						fillWithGroupEngines(expandedEngines, engine as SearchEngine_Group);
					} else {
						expandedEngines.push(engine);
					}
				}
				visiting.delete(groupEngine);
			}

			engines = [];
			fillWithGroupEngines(engines, selectedEngine as SearchEngine_Group);
		}
		else
		{
			engines = BrowserCompat.supportsEngine(selectedEngine) ? [selectedEngine] : [];
		}

		// Go through all engines in the list and search using each of them.

		let tabIndexOffset: number = 0;

		for (let i = 0; i < engines.length; i++)
		{
			const engine = engines[i];

			// For the second engine in the group onward, we change the opening behaviour
			// so that the engines open after the first in a way that makes sense.
			if (i == 1)
			{
				openingBehaviour = getNextOpeningBehaviourForMulti(openingBehaviour);
			}

			// check if it's a custom engine
			if (engine.type === SearchEngineType.Custom)
			{
				const engine_Custom = engine as SearchEngine_Custom;
				let openingBehaviourBeforeDiscard: OpenResultBehaviour;

				if (engine_Custom.discardOnOpen) {
					// To be able to discard we need to open the URL in a new tab, regardless of opening behaviour choice.
					// We'll discard the tab when it finishes opening the search.
					openingBehaviourBeforeDiscard = openingBehaviour;
					openingBehaviour = OpenResultBehaviour.NewBgTabNextToThis;
				}

				const query = getSearchQuery(engine_Custom, searchText, new URL(href));
				const tab: browser.tabs.Tab = await createTabForSearch(openingBehaviour, tabIndexOffset, query);

				if (engine_Custom.discardOnOpen) {
					// We wanted to have a way to know that the browser has already changed the URL by this point
					// (especially if for non-http schemes like es:{searchTerms} for the Everything application),
					// in order to close the tab, but sadly that's unknown at the moment.
					// Instead we (UGLYYYY) wait 50ms for the search to hopefully be started.
					await new Promise(finish => setTimeout(finish, 50));
					await browser.tabs.remove(tab.id);

					// Return to normal opening behaviour after discard.
					openingBehaviour = openingBehaviourBeforeDiscard;

					// If opening behaviour was set to NewBgTabNextToThis, the offset will be increased at the end
					// of this iteration, but we removed the tab, so we counter that increase here.
					if (openingBehaviour === OpenResultBehaviour.NewBgTabNextToThis) tabIndexOffset--;
				}
			}
			// check if it's a browser-managed engine
			else if (engine.type === SearchEngineType.BrowserSearchApi)
			{
				const engine_BrowserSearchApi = engine as SearchEngine_BrowserSearchApi;

				// NOTE: Ideally, above we'd like to create a new empty tab with createTabForSearch, and then always
				// call browser.search.search() on that tab.id, which would magically support every opening behaviour.
				// However, life is sad and another addon can modify the "new tab" page. That would cause a race
				// condition with this code when it tries to load the search URL. Only one or the other would work.

				// Because of that, we comment this out and resort to the old way that only supports ThisTab or NewTab.
				// const tab: browser.tabs.Tab = await getTabForSearch(openingBehaviour, tabIndexOffset);

				const tab: browser.tabs.Tab = await getActiveTab();

				await browser.search.search({
					engine: engine_BrowserSearchApi.name,
					query: cleanSearchText(searchText),
					// we want all open behaviours that are not "ThisTab" to open in another tab
					tabId: openingBehaviour === OpenResultBehaviour.ThisTab ? tab.id : undefined,
					// tabId: tab.id	// could be simply this if it wasn't for the big explanation above
				});
			}

			// if we've just opened a background tab next to the active one, make sure subsequent tabs open further away each time
			if (openingBehaviour === OpenResultBehaviour.NewBgTabNextToThis) tabIndexOffset++;
		}
	}

	function copyToClipboard(engine: SearchEngine_SSS_Copy)
	{
		if (engine.isPlainText) {
			return copyToClipboardAsPlainText();
		} else {
			return copyToClipboardAsHtml();
		}
	}

	function copyToClipboardAsHtml()
	{
		return getActiveTab().then(tab => browser.tabs.sendMessage(tab.id, { type: "copyToClipboardAsHtml" }));
	}

	function copyToClipboardAsPlainText()
	{
		return getActiveTab().then(tab => browser.tabs.sendMessage(tab.id, { type: "copyToClipboardAsPlainText" }));
	}

	function getOpenAsLinkSearchUrl(link: string): string
	{
		// trim text and add http protocol as default if selected text doesn't have it
		link = link.trim();

		if (!link.includes("://") && !link.startsWith("about:")) {
			link = "http://" + link;
		}

		return link;
	}

	function cleanSearchText(searchText: string): string
	{
		return searchText.trim().replace("\r\n", " ").replace("\n", " ");
	}

	// gets the complete search URL by applying the selected text to the engine's own searchUrl
	function getSearchQuery(engine: SearchEngine_Custom, searchText: string, url: URL): string
	{
		searchText = cleanSearchText(searchText);

		const hasCustomEncoding = engine.encoding && engine.encoding !== "utf8";
		if (hasCustomEncoding) {
			// encode to bytes, then convert bytes to hex and add % before each pair of characters (so it can be used in the URL)
			const buffer = iconv.encode(searchText, engine.encoding);
			searchText = "%" + buffer.toString("hex").toUpperCase().replace(/([A-Z0-9]{2})\B/g, "$1%");
		}

		let query = engine.searchUrl;

		// https://developer.mozilla.org/en-US/docs/Web/API/URL#Properties
		// NOTE: regex "i" flag ignores case
		if (/\{hash/i.test(query))     { query = SearchVariables.modifySearchVariable(query, "hash",     url.hash,     false); }
		if (/\{hostname/i.test(query)) { query = SearchVariables.modifySearchVariable(query, "hostname", url.hostname, false); }	// must be replaced before "host"
		if (/\{host/i.test(query))     { query = SearchVariables.modifySearchVariable(query, "host",     url.host,     false); }
		if (/\{href/i.test(query))     { query = SearchVariables.modifySearchVariable(query, "href",     url.href,     false); }
		if (/\{origin/i.test(query))   { query = SearchVariables.modifySearchVariable(query, "origin",   url.origin,   false); }
		if (/\{password/i.test(query)) { query = SearchVariables.modifySearchVariable(query, "password", url.password, false); }
		if (/\{pathname/i.test(query)) { query = SearchVariables.modifySearchVariable(query, "pathname", url.pathname, false); }
		if (/\{port/i.test(query))     { query = SearchVariables.modifySearchVariable(query, "port",     url.port,     false); }
		if (/\{protocol/i.test(query)) { query = SearchVariables.modifySearchVariable(query, "protocol", url.protocol, false); }
		if (/\{search/i.test(query))   { query = SearchVariables.modifySearchVariable(query, "search",   url.search,   false); }
		if (/\{username/i.test(query)) { query = SearchVariables.modifySearchVariable(query, "username", url.username, false); }

		query = SearchVariables.modifySearchVariable(query, "searchTerms", searchText, !hasCustomEncoding);

		return query;
	}

	// Creates/reuses a tab based on the opening behaviour, to be used for a search (the search is done automatically if searchUrl is not null).
	async function createTabForSearch(openingBehaviour: OpenResultBehaviour, tabIndexOffset: number, searchUrl: string = null): Promise<browser.tabs.Tab>
	{
		const tab: browser.tabs.Tab = await getActiveTab();

		const lastTabIndex: number = 9999;	// "guarantees" tab opens as last for some behaviours
		const options: object = {};

		if (searchUrl !== null) {
			options["url"] = searchUrl
		}

		if (openingBehaviour !== OpenResultBehaviour.ThisTab
		 && openingBehaviour !== OpenResultBehaviour.NewWindow
		 && openingBehaviour !== OpenResultBehaviour.NewBgWindow)
		{
			options["openerTabId"] = tab.id;	// This makes tabs "children" of other tabs, which is useful for tab managing addons like Tree Style Tab.
		}

		switch (openingBehaviour)
		{
			case OpenResultBehaviour.ThisTab:
				if (searchUrl !== null) {
					await browser.tabs.update(tab.id, options);
				}
				return tab;	// doesn't actually create a tab, just returns the active one

			case OpenResultBehaviour.NewTab:
				options["index"] = lastTabIndex + 1;
				return browser.tabs.create(options);

			case OpenResultBehaviour.NewBgTab:
				options["index"] = lastTabIndex + 1;
				options["active"] = false;
				return browser.tabs.create(options);

			case OpenResultBehaviour.NewTabNextToThis:
				options["index"] = tab.index + 1 + tabIndexOffset;
				return browser.tabs.create(options);

			case OpenResultBehaviour.NewBgTabNextToThis:
				options["index"] = tab.index + 1 + tabIndexOffset;
				options["active"] = false;
				return browser.tabs.create(options);

			case OpenResultBehaviour.NewWindow:
				return browser.windows.create(options).then(window => window.tabs[0]);

			case OpenResultBehaviour.NewBgWindow:
				// options["focused"] = false;	// fails because it's unsupported by Firefox
				return browser.windows.create(options).then(window => window.tabs[0]);
		}
	}

	function getActiveTab(): Promise<browser.tabs.Tab>
	{
		return browser.tabs.query({currentWindow: true, active: true}).then(tabs => tabs[0]);
	}
}
