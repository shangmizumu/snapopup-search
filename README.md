# Snapopup Search

[中文](./README.zh-CN.md) / [English](./README.md)

Snapopup Search is a Firefox and Chrome extension that lets you search for selected text with a modern glass popup, an inline results panel and a clean clipboard copy that matches what the browser itself would copy.

It is a fork of [Snappy Selection Search](https://github.com/haukist/snappy-selection-search) by haukist, which is itself a fork of [Swift Selection Search](https://github.com/CanisLupus/swift-selection-search) by Daniel Lobo. All three are released under the MIT license (see `LICENSE`). Snapopup Search is a separate add-on with its own name and add-on ID and is not affiliated with either upstream project. The original project's development is on an indefinite break and it does not accept pull requests; see [issue #230](https://github.com/CanisLupus/swift-selection-search/issues/230).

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
- Popup easing presets use the `cubic-bezier` curves published on [easings.net](https://easings.net) (MIT).
