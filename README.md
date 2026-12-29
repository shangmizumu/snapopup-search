# Snapopup Search

Snapopup Search is a Firefox and Chrome extension that lets you search for selected text with a modern glass popup, an inline results panel and a clean clipboard copy that matches what the browser itself would copy.

It is a fork of [Snappy Selection Search](https://github.com/haukist/snappy-selection-search) by haukist, which is itself a fork of [Swift Selection Search](https://github.com/CanisLupus/swift-selection-search) by Daniel Lobo. All three are released under the MIT license (see `LICENSE`). Snapopup Search is a separate add-on with its own name and add-on ID and is not affiliated with either upstream project. The original project's development is on an indefinite break and it does not accept pull requests; see [issue #230](https://github.com/CanisLupus/swift-selection-search/issues/230).

## Version roadmap

**4.0.1 (this build)**

4.0.1 fixes the nine beta3.5 security/stability audit items and polishes the settings page; all earlier features are included below.

1. **Per-provider AI settings** — API keys, models and Base URLs are stored per provider in `aiProviderProfiles`, so switching providers no longer leaks one provider's key to another; free providers never receive a saved key, custom Base URLs must use HTTPS (localhost HTTP allowed), and the settings page previews the exact request target.
2. **Panel request lifecycle** — every in-page Search / Translate / AI panel request carries a document token and request id; background requests are cancellable, new requests cancel old ones, navigation/tab close cancels pending work, and stale responses are dropped before they render.
3. **Offscreen document queue** — Chrome clipboard and DOM-parser offscreen tasks share one serialized queue, removing concurrent create/close races.
4. **Bounded network requests** — search, translation and AI requests share a helper whose timeout and abort signal cover the response body too, with a 2 MB response limit.
5. **Secrets stay out of content scripts and backups** — content scripts receive an explicit non-secret settings allow-list; API keys are exported/synced only when the new *Include API keys in exports and sync* switch is enabled (off by default), and key fields are password inputs with show/hide buttons.
6. **Selective settings updates** — changing a menu, popup or activation setting only triggers the affected rebuild/tab update; settings page saves are debounced and coalesced.
7. **Popup delay cleanup** — deactivation clears the delayed popup timer and stale timers are ignored.
8. **Lower hidden panel cost** — hidden panels remove their document listeners, clear their rendered content, dispose cleanly on deactivation, and an unused pre-warmed Search Panel expires after 30 seconds.
9. **Save feedback** — saving settings waits for storage completion and shows a top Material 3 toast “已保存！” that disappears after 1.5 seconds; failures stay visible with a Retry action.
10. **Engines table typography** — every visible text element in the Search engines table now computes to one font size with a uniform 24px line-height and balanced spacing.
11. **Packaging** — manifest version is `4.0.1`; packages are named directly `snapopup-search-chrome-4.0.1.zip` and `snapopup-search-firefox-4.0.1.zip`.

**beta3.5 (previous build, 4.0.0)**

beta3.5 is a Firefox AMO signing fix on top of beta3.4; all earlier features are included below.

1. **Firefox data-collection declaration** — replaced the deprecated `applications` manifest key with `browser_specific_settings.gecko` and added `data_collection_permissions.required: ["searchTerms", "websiteContent"]`. This declares that selected text is transmitted to the user-configured search, translation and AI providers when the user triggers a search/translation/AI action, and resolves the AMO validation error `The "data_collection_permissions" property is missing.` The Chrome build strips the gecko-specific key as before.
2. **Lint parity** — `web-ext lint` now reports 0 errors and the `APPLICATIONS_DEPRECATED` warning is gone; Firefox integration tests read the extension ID from either the new or old manifest location.

**beta3.4 (previous build, 4.0.0)**

beta3.4 is a settings-page polish build on top of beta3.3; all earlier features are included below.

1. **Search engines table header spacing** — the *Popup* and *Context menu* checkbox columns are widened slightly from 32px/56px to **44px/64px**, so the *弹窗 ?* / *Popup ?* and *菜单 ?* header labels and their help badges stay neatly laid out instead of wrapping into each other. *Search URL* remains the widest column (60% flex basis), and the middle option alignment is updated to match.
2. **Renamed settings sections** — old *Popup/icons behaviour* is now **Actions & animation** (Chinese: **操作与动画**) and old *Popup/icons look* is now **Appearance** (Chinese: **外观**) in the navigation, section headings and cross-references in the context-menu notes and Quick setup instructions.
3. **Multi-engine description** — the built-in Multi-engine search description now reads `[SP] 同时打开所有已启用的搜索引擎。可在操作与动画中设置。` (English: `[SP] Open all enabled search engines at once. Can be configured in Actions & animation.`), matching the renamed section.
4. **Consistency pass** — removed the last stale “behaviour settings” wording and “Popup/icons behaviour” cross-references in the Quick setup and context-menu descriptions, and updated the runtime dictionary keys so Chinese and English stay in sync.

**beta3.3 (previous build, 4.0.0)**

beta3.3 focuses on the first-run welcome page, credits, extension description, a wider search-URL column and five optional AI search engines on top of beta3.2; all earlier features are included below.

1. **Localized welcome page and restart hint** — `res/msg-pages/sss-intro.html` now ships an external `sss-intro.js` that switches every heading, paragraph, list item, link and the document title to Chinese when the browser UI language is Chinese. A highlighted note tells users that because the extension needs to inject scripts into web pages, a browser restart may be required before everything works.
2. **Cleaner image-search copy** — removed the sentence explaining that each image engine uses its own reverse-image favicon and an independent `{imageUrl}` search URL (the existing placeholder explanation above the list remains).
3. **Reset descriptions** — removed the “equivalent to running Snapopup Search for the first time” wording from both reset buttons; they now simply say that defaults are restored.
4. **Credits update** — the Chinese and English credits now read “闪弹快搜基于原版 SSS（Swift Selection Search）扩展及其搜索引擎框架重新构建…” and add a second paragraph: “本插件部分文本继续沿用SSS，感谢Daniel Lobo。” / “Some text in this extension continues to be used from SSS; thank you, Daniel Lobo.”
5. **New extension description** — `_locales` and the runtime dictionary now describe Snapopup Search as “通过弹窗快速搜索：现代玻璃弹窗、页内搜索/页内翻译/页内AI对话，还可自定义你喜爱的搜索引擎！” with a matching English description.
6. **AI search engines** — five new engines are appended to the defaults, disabled by default, each with a bundled real-favicon SVG: **ChatGPT** (`https://chatgpt.com/?q={searchTerms}`), **Claude** (`https://claude.ai/new?q={searchTerms}`), **Grok** (`https://grok.com/?q={searchTerms}`), **Mistral** (`https://chat.mistral.ai/chat?q={searchTerms}`) and **DeepSeek** (`https://chat.deepseek.com/?q={searchTerms}&autosend=1`). Existing installations receive them once via the `beta33AiEnginesAdded` migration marker, so deleting one later is permanent. A new `H3` note under the *Search engines* heading states that these AI engines are disabled by default and some require signing in first.
7. **Search engines table layout** — the *Popup* and *Context menu* checkbox columns are halved (32px / 56px), freeing space for the primary *Search URL* column, which grows from 50% to 60% of the remaining row (Name 13%, Icon URL 27%, with the uneditable description widths aligned). Header labels wrap neatly at the narrower widths.

**beta3.2 (previous build, 4.0.0)**

beta3.2 polishes the long-press, panel, engine and popup appearance behaviour on top of beta3.1; all earlier features are included below.

1. **Long-press controls** — a *Long-press multi-search* switch (default on) turns the gesture off completely when disabled, including image-search icons. Duration is customisable from 0.3 to 10 seconds with a **1.5-second default** (and matching progress-ring animation). Under *Engines searched on long press*, checkboxes choose which enabled engines participate, while the icon actually pressed always takes part first. Default is all enabled engines.
2. **Group and AI long press** — long-pressing a Group searches only every engine inside that Group. Long-pressing AI Panel runs all three configured prompts (Explain / Translate / Summarize) concurrently and shows each answer or error in its own card, with the combined text copied by the Copy button.
3. **Input field color** — *Appearance → Input field color* customises the selection input background (`#rrggbbaa` supported); the default is now the deeper lavender-grey `#DEDDEB` so it stands out clearly from the popup background. The old "ignored when following the page theme color" note on the border color option was removed.
4. **Cleaner AI Panel and instructions** — removed the "One-shot · no context" line at the top of AI Panel (only "Esc close" remains). *Instructions → Quick setup* now introduces long-press multi-search (switch, duration and participating engines, Group/image/Search Panel/AI behaviour) and the in-page Search / Translate / AI panels.
5. **Updated defaults** — popup separator width defaults to **30**; Search Panel provider defaults to **Bing**; **Translate to EN is disabled by default**. Default names for the merged academic engines are now English: *Google Scholar*, *Google Scholar mirror site*, *Baidu Scholar (百度学术)* and *Yuanbao Search (元宝搜索)*. Existing installations are migrated once (old default 60px separator, DuckDuckGo provider, enabled Translate to EN, and old Chinese engine names); user choices made after the migration persist.

**beta3.1 (previous build, 4.0.0)**

beta3.1 adds the second multi-search interaction, popup outline styling and the merged search-engine collection; all earlier features are included below. Defaults changed later in beta3.2 (long-press duration, enabled engines, separator width and Search Panel provider) are listed above.

1. **Multi-engine search action icon** — a built-in action icon (multi-engine search) is placed with the other actions on the left. One click opens every enabled text search engine using the configured click behaviour for the first engine and background tabs for the rest; the 3-second long-press interactions from beta3 remain available on every engine, image-search and Search Panel icon.
2. **Popup outline (border)** — configurable border width and color in Popup appearance. Width is clamped to 0–20px and **0px turns the border off**; the default color is the plugin theme purple `#7E3FF1`, supports `#rrggbbaa` transparency, and can optionally follow the page's declared theme color while keeping the color option visible (falling back to the configured color when the page declares none).
3. **Merged SSS backup engines & layout** — unique engines from the user's SSS backup were merged into the right-hand search-engine module: 元宝搜索 (renamed from 搜狗微信), Qwen, 百度学术, PubMed (renamed from PBMSerach), 学术搜索 (renamed from the old 谷歌学术), 谷歌学术 (real Google Scholar, appended), SciHub (renamed and pointed to `sci-hub.jp`), CNKI, DOI and PMID. Their bundled local SVG icons are reproduced from real favicons instead of schematic drawings. Default enabled engines are Google, Bing, DuckDuckGo, YouTube, IMDB, Wikipedia (en), Amazon.com, Translate to EN and 谷歌学术; all other engines are disabled by default. The default layout keeps panels/actions on the left, copy/open in the centre and search engines on the right, separated by dividers; existing installations are migrated automatically, and old SCIHUB/PBMSerach/谷歌学术/搜狗微信 names and URLs are normalised.
4. **Purple brand refresh & full icon set** — the add-on icon is now the purple layered speech-bubble + magnifier design. Toolbar sizes 16px and 32px use the simplified line-only artwork for legibility, while 48px, 96px and 128px use the full "Snap" artwork; all five PNG sizes are declared in the manifest. The plugin theme color (highlight, popup border default, settings accents and intro page) is now the icon's purple `#7E3FF1`, with a one-time migration for stored old-blue defaults (`#3399FF`) that preserves later user choices.

**beta3 (previous build, 4.0.0)**

beta3 adds simultaneous multi-engine search and Chrome MV3 parity checks on top of beta2.1; all earlier features are included below.

1. **Multi-engine search by long press** — press and hold any search engine icon (including group icons, image-search icons and the Search Panel icon) for 3 seconds. A circular progress ring appears around the icon; releasing earlier still performs the normal click, and releasing after the trigger suppresses that click. Text searches open every enabled custom/browser search engine with the long-pressed engine first (the first uses the configured click behaviour, the rest open as background tabs with next-to-this ordering preserved). Image searches open all enabled image-search engines with the long-pressed one first. Long-pressing Search Panel queries DuckDuckGo, Bing and Baidu concurrently, deduplicates URLs and labels each result with its provider; a single provider failure does not hide the others' results.
2. **Chrome MV3 parity** — long-press multi-search, Search Panel aggregation, image search, panels and settings use the same MV3 service-worker/offscreen paths; Chrome/Edge integration checks cover the packaged build.
3. **Polish** — removed the AI Panel one-shot notice line from the in-page panel, and fixed the Instructions "how to add a particular site" label container so the Chinese label stays on one line.

**beta2.1 (previous build, 4.0.0)**

beta2.1 adds two Search Panel performance improvements on top of beta2; all beta2 features are included below.

- **Search Panel pre-warm** — after a page loads, the extension waits for browser idle time in the top-level frame only, creates a hidden Search Panel host and starts loading its stylesheet, so the first open reuses a ready panel. Under *Search, AI & Translate Panel → Search Panel → Pre-warm Search Panel* this can be switched off (default on): disabling it avoids page-load preparation work, at the cost of a potentially slower first open. Pre-warming never runs in subframes.
- **Search result cache** — the background keeps up to 32 successful results per provider/query/limit combination for 60 seconds in memory and deduplicates identical concurrent requests (errors are not cached). Both caches are lightweight and bounded.

**beta2 (included in beta2.1, 4.0.0)**

1. **Single-key and double-tap engine shortcuts** — in the Search engines table, the *S.* field accepts either one character (for example `G`) for a single-key shortcut or the same character twice (for example `GG`) for a double-tap shortcut. A double-tap shortcut fires when the same key is pressed twice within 350 ms; a first press with no second press does nothing when no single-key engine shares that letter. If both `G` and `GG` are assigned, the single-key action waits for the double-tap window to expire, so both triggers can coexist. Shortcuts work while the popup is visible and, when *Allow search engine shortcuts without popup* is enabled, anywhere a selection exists.
2. **Popup group dropdowns with submenus and animation** — left-clicking a group engine icon (or focusing it and pressing Enter) opens a dropdown menu instead of immediately launching every engine in the group. Each row shows the child engine icon, name and shortcut; nested groups open a flyout submenu on hover (120 ms intent delay) or click, with left-side flipping near the right viewport edge. A footer row can still *Open all in group*. Right/middle clicks keep their previous group behaviour. Dropdown and submenu openings use the configured popup animation duration and easing (fade + slide + scale, disabled for `prefers-reduced-motion`), and Escape closes an open menu before closing the popup.
3. **Translate Panel** — a new built-in action icon alongside *Search Panel*. Clicking it (or using its shortcut, context menu item or *Open all*) translates the selected text with the configured engine and expands a styled panel directly in the page: original text, loading skeleton, translation result or an actionable error, a Copy button, and a link to open the provider page. Engines: **Google Translate** (default), **Microsoft Bing Translator** (uses the translator page's short-lived token and session cookies), **DeepL** (requires an API key; `:fx` keys use the free endpoint) and **MyMemory** — the same kinds of web engines commonly offered by Immersive Translate. Source language is detected automatically and the target language is selectable (12 languages, default Chinese Simplified). The panel follows the popup dark-mode setting and keeps its shadow host attached between openings. Translation requests are made by the background script/service worker, not the visited page.
4. **Search & Translate Panel settings** — the former *Results panel* section is now **Search & Translate Panel**, with *Search Panel* (the old RP, renamed), *AI Panel* and *Translate Panel* subsections, plus a one-line intro on how to enable and use the panels. SP keeps its DuckDuckGo/Bing/Baidu provider and result count; TP adds engine, target language and DeepL API key. The built-in action icon is now named *Search Panel*, and the new *Translate Panel* icon sits next to it.
5. **Dark mode setting** — under *Appearance → Dark mode*: **Auto (follow system)**, **Off (always light)** or **On (always dark)**. This controls the popup, dropdown menus and both in-page panels (also honoured by custom popup background colours when forced). *Dark mode in settings page* is now an explicit checkbox bound to the same state as the top-right 🌓 button.
6. **AI Panel (AP)** — a new one-shot (即用即走, **no context support**) built-in action icon. Each click sends only the current selection plus the prompt bound to the mouse button: left = Explain / noun explanation, right = Summarize, middle = AI Translate. Prompts are editable with `{{text}}` / `{text}` placeholders. Providers: OpenAI-compatible chat-completions APIs including official OpenAI, Gemini, Mistral, Doubao, GLM and Qwen (own API key required, optional Base URL override and custom endpoint), plus free no-login community gateways (free.ai Qwen alias, Kilo free router, Pollinations, flm anonymity token). The research finding is stated honestly in settings: Immersive Translate's no-login GLM depends on its own partnership proxy and shared quota and cannot be reused by third-party extensions.
7. **Search, AI & Translate Panel** — the merged settings section with *Search Panel*, *AI Panel* and *Translate Panel*. Built-in action descriptions are cleaned to the `[SP]` prefix; the SSS acknowledgement now lives in *Instructions → Credits & thanks*. TP now uses the rounded-panel + `T` icon, while the old `A/T` style icon belongs to AI Panel.
8. **Group bug fix** — group dropdown membership is independent of the per-engine "Popup" enable checkbox: disabled engines are delivered separately from `searchEngines` and still appear inside group menus (also verified by Chrome integration).
9. **Chinese localization** — manifest name/description/commands are localized through `_locales` (`zh_CN` name: **闪弹快搜**); settings page, popup tooltips and in-page panels have a lightweight runtime Chinese dictionary.
10. **Search engines table headers** — abbreviated `P. / C. / S.` columns are now full labels *Popup / Context menu / Shortcut* with `?` tooltips, spaced so Chinese labels and the help badges are never clipped.
11. **Image search** — when the selection contains an image or an image URL (`jpg`, `png`, `webp`, etc.), the popup shows an extra top row with its own divider, dedicated image-search favicons and an enable switch. Google Lens, Baidu Image Search and Yahoo Images are enabled by default; Bing Visual Search, Yandex Images, TinEye and SauceNAO can be toggled on. Templates use the `{imageUrl}` placeholder rather than `%s`.
12. **Glass blur amount** — Material 3 + Glass and Classic + Glass popups expose an adjustable blur amount (0–64 px, default 24).
13. **Complete Chinese localization and cleanup** — settings descriptions, dynamic rows, dialogs, attributes and instructions are translated; legacy SSS/SP/TP copy is removed; the credits acknowledge the original SSS project in Chinese and English.
14. **Credits update** — 闪弹快搜基于原版 SSS（Swift Selection Search / Snapopup）扩展及其搜索引擎框架重新构建，感谢原作者 Daniel Lobo 及所有贡献者。
15. **Search Panel pre-warm and result cache (beta2.1)** — idle pre-warming of the hidden Search Panel host and stylesheet in top-level pages only, with a *Pre-warm Search Panel* switch (default on; off reduces page overhead but may slow the first open), plus a 60-second, 32-entry result cache and concurrent-request deduplication in the background. Neither feature runs in subframes or caches failed searches.

**beta1.1 (previous build, 4.0.0)**

1. **Three popup visual styles** — *Appearance → Visual style* offers **Material 3 + Glass** (default), **Material 3** (solid opaque surface) and **Classic + Glass**. Stored values from earlier builds (`expressive` → `m3-glass`, `classic` → `glass`) are migrated automatically. Popup CSS is injected through CSSOM so strict page CSPs do not need to be modified. Optional **popup drop shadow**, optional **match highlight color to page theme**, non-linear **popup animation easing** (easings.net curves, Material 3 emphasized, linear, custom timing function), **popup maximum lifetime** (default 30 s, `0` = no limit), per-button **context menu click behaviours**, correctly centred 1.2× **icon hover highlight layer** behind icons (no container transform or stretching), and new-tab-next defaults for popup icon left/right clicks with a one-time migration.
2. **Inline results panel** — now *Search Panel (SP)*: fetches results from DuckDuckGo HTML, Bing or Baidu in the background/offscreen document, shows styled cards in the page with a rounded panel + magnifier badge icon, open/close animation, persistent shadow host and full-results fallback.
3. **Restricted-site copy unlock (developer option)** — off by default; restores text selection with a constructed stylesheet and routes Ctrl/Cmd+C through the extension's clipboard writer without page scripts or `document_start` injection.
4. **Consistent rich-text copy** — serializes the selection itself (structure, whitelisted computed styles, absolute links, safe attributes) and writes `text/html` + `text/plain` through the async Clipboard API.

## Privacy

Snapopup Search is an international, all-audiences extension. It has no developer-operated servers, no analytics and no ads. When you trigger a search, translation or AI action, your selected text (and, where that action requires it, page content or an image URL) is sent directly to the third-party provider you configured; settings and API keys stay in local browser storage. See [PRIVACY.md](./PRIVACY.md) for the full policy, also published at <https://shangmizumu.github.io/privacy/snapopup-search/>.

## Build

Use Node.js 20.11 or newer. From the project root:

```sh
npm ci
npm run build:firefox
npm run package:firefox
npm run package:chrome
```

The builds share TypeScript sources and write only to `dist/firefox` and `dist/chrome`. Packages are `dist/snapopup-search-firefox-<version>.zip` and `dist/snapopup-search-chrome-<version>.zip`, both with `manifest.json` at their root. Generated JavaScript, dependencies and build output are not committed. Always load the built extension from `dist/firefox` (Firefox) or `dist/chrome` (Chrome/Chromium): loading `src/` directly (it only contains TypeScript sources) or loading `dist/chrome` into Firefox installs a package with no runnable background script, so no popup or options page can work.

- **Chrome/Chromium**: open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `dist/chrome`. Chrome uses Manifest V3 and requires Chrome 116 or later. Chrome's context menu does not display per-engine icons; background DOM work (clipboard, search result HTML parsing) uses a short-lived offscreen document.
- **Firefox**: open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select the packaged `dist/snapopup-search-firefox-4.0.1.zip` (loading `manifest.json` directly is not reliable; always test with the zip). The Firefox build uses Manifest V2 (Firefox 128 or newer) and the add-on ID `snapopup-search@snapopup.dev`.

Neither build is published on Mozilla Add-ons or the Chrome Web Store yet.

### Verification

```sh
npm test
npm run package:chrome
npm run test:chrome
```

`npm test` runs the background VM tests plus real-DOM checks for provider parsing, redirect unwrapping, fetch error handling and selection serialization using a headless Chromium-based browser. `npm run test:chrome` drives the packaged extension in an installed Chromium-based browser (Chrome by default; set `CHROME_PATH` to another executable if needed), covering popup rendering under strict CSP, dark/light themes, copy, backups, result opening modes and service worker restarts. Results are written to `test-results/chrome.json`.

Firefox checks require Python, Selenium and geckodriver:

```sh
npx tsc
python tests/security-firefox.py --firefox <firefox.exe> --geckodriver <geckodriver.exe>
npm run build:firefox
python tests/firefox-integration.py --firefox <firefox.exe> --geckodriver <geckodriver.exe>
```

## Architecture notes

- Sources are TypeScript compiled into classic scripts (no modules). Shared namespaces are loaded by `swift-selection-search.html` (Firefox background page), `chrome-worker.js` (`importScripts`) and `offscreen.html`.
- Content scripts injected by `BrowserCompat.inject`: `i18n.js`, `selectionchange.js`, `clipboard-writer.js`, `results-panel.js`, `translate-panel.js`, `ai-panel.js`, `page-script.js`. The Chrome build bundles the same files into `content-scripts/entry.js`.
- `src/search-results.ts` holds search provision parsing and fetching; `src/translate.ts` holds translation provider adapters; `src/ai.ts` holds the one-shot OpenAI-compatible AI provider layer; `src/i18n.ts` holds the runtime Chinese dictionary. Firefox background pages have `DOMParser`; the Chrome MV3 service worker delegates HTML parsing to `offscreen.html`.
- Popup, results panel, translate panel and AI panel styles are loaded from empty extension stylesheets and filled through CSSOM (`insertRule`) so pages with `style-src` restrictions keep working without rewriting their CSP.

## Credits

- Original Swift Selection Search by Daniel Lobo (MIT).
- Snappy Selection Search fork by haukist (MIT), which added the Chrome MV3 build, offscreen support and the Material 3 Expressive options page this project builds upon.
- Snapopup Search beta1 changes: visual style option, inline results panel, clipboard writer and restricted-site copy unlock.
- Snapopup Search beta1.1 changes: three-tier visual styles, optional popup shadow, page-theme highlight adaptation, non-linear popup animation easing with custom timing function, popup maximum lifetime, results panel crash fix and open/close animation, context menu button behaviour fixes, new results panel icon (rounded panel + magnifier badge), 1.2× centered hover highlight layer behind icons (no container transform / stretching), and new-tab-next defaults for popup icon left/right clicks with a one-time migration.
- Snapopup Search beta2 changes: single-key and double-tap (`G` / `GG`) engine shortcuts, animated group dropdowns with nested submenus and keyboard support, inline Translate Panel with Google/Bing/DeepL/MyMemory engines, merged Search, AI & Translate Panel settings (RP renamed to Search Panel), Auto/Off/On dark-mode control covering popups, menus and in-page panels, one-shot AI Panel with configurable prompts and mouse-button modes, free no-login and official OpenAI-compatible providers, disabled engines in group menus, Chinese localization (闪弹快搜), full table headers with `?` tooltips, image search with a dedicated top row and `{imageUrl}` templates, adjustable glass blur, complete Chinese translation/SSS cleanup and updated credits.
- Snapopup Search beta2.1 changes: Search Panel idle pre-warm in the top-level page with a *Pre-warm Search Panel* toggle (default on; disabled means no page-load preparation and a potentially slower first open), plus a bounded 60-second in-memory search result cache and concurrent-request deduplication (errors are not cached).
- Snapopup Search beta3 changes: 3-second long-press multi-engine search (with progress ring) for text, image and Search Panel icons; concurrent multi-provider Search Panel results with URL deduplication and source labels; Chrome MV3 parity verification; removal of the AI Panel one-shot notice line; single-line Instructions label fix.
- Snapopup Search beta3.1 changes: built-in multi-engine search action icon; configurable popup border (width, color, optional page-theme follow, 0px off, default theme-blue border, color option stays visible when following the page theme); merged unique SSS backup engines with requested renames (`元宝搜索`, `PubMed`, `学术搜索`, `SciHub`) and URL fixes, real-favicon-based local SVG icons, requested default enabled engine set, and module layout (panels left, copy/open centre, engines right, separators between modules); automatic migration for existing installations; removed “(one-shot, no context)” from the AI Panel description.
- Snapopup Search beta3.2 changes: long-press enable switch, customisable 1.5s duration and participating-engine selection; coordinated Group and AI Panel long press; customisable deeper `#DEDDEB` input-field color; 30px separator default; Bing Search Panel default; Translate to EN disabled by default; English default names for academic engines; removal of the AI Panel one-shot notice and old border-color note; expanded Quick setup instructions.
- Snapopup Search beta3.3 changes: Chinese-localized welcome page with a browser-restart hint; removed the image-search favicon/URL note and the first-run reset wording; updated credits with a second paragraph acknowledging continued SSS text; new extension description; five optional AI search engines (ChatGPT, Claude, Grok, Mistral, DeepSeek) with bundled real-favicon SVGs, disabled by default and added once via migration, plus an H3 sign-in note; halved Popup/Context menu column widths so Search URL gets 60% of the row.
- Snapopup Search beta3.4 changes: Popup/Context menu columns adjusted to 44px/64px so their headers and help badges no longer collide; renamed Popup/icons behaviour to Actions & animation (操作与动画) and Popup/icons look to Appearance (外观) across English and Chinese; updated the Multi-engine search description to point to Actions & animation; cleaned up remaining cross-references.
- Snapopup Search beta3.5 changes: migrated the Firefox manifest from `applications` to `browser_specific_settings.gecko` and declared `data_collection_permissions` (`searchTerms`, `websiteContent`) to satisfy AMO signing validation for selected-text transmission to user-configured search/translation/AI providers.
- Popup easing presets use the `cubic-bezier` curves published on [easings.net](https://easings.net) (MIT).
