/*
Snapopup Search - inline search results provider layer.

This file is shared by:
- the Firefox background page (can fetch and parse HTML directly),
- the Chrome MV3 service worker (can fetch, but has no DOMParser, so parsing is delegated
  to the offscreen document through parseHtmlInBackground),
- the Chrome offscreen document (parses HTML with DOMParser).
*/

namespace SearchResults
{
	export interface ResultItem
	{
		title: string;
		url: string;
		snippet: string;
		source?: string;
	}

	export interface EngineInfo
	{
		id: string;
		name: string;
		searchUrl: string;
	}

	export interface SearchPayload
	{
		query: string;
		engine: EngineInfo;
		results: ResultItem[];
		tookMs: number;
		error?: string;
		loading?: boolean;
		multi?: boolean;
		providers?: EngineInfo[];
	}

	interface Provider
	{
		id: string;
		name: string;
		searchUrlPrefix: string;
		buildUrl(query: string, maxResults: number): string;
		parse(doc: Document, maxResults: number): ResultItem[];
	}

	export const providerList: { id: string; name: string }[] = [
		{ id: "duckduckgo", name: "DuckDuckGo" },
		{ id: "bing", name: "Bing" },
		{ id: "baidu", name: "Baidu" },
	];

	const REQUEST_TIMEOUT_MS = 12000;
	const MAX_HTML_BYTES = 2 * 1024 * 1024;
	const RESULT_CACHE_TTL_MS = 60 * 1000;
	const RESULT_CACHE_MAX_ENTRIES = 32;
	const resultCache = new Map<string, { expiresAt: number; payload: SearchPayload }>();
	const inflightRequests = new Map<string, Promise<SearchPayload>>();

	function clonePayload(payload: SearchPayload): SearchPayload
	{
		return {
			...payload,
			engine: payload.engine ? { ...payload.engine } : payload.engine,
			results: Array.isArray(payload.results) ? payload.results.map(result => ({ ...result })) : []
		};
	}

	function getCachedResult(key: string): SearchPayload | null
	{
		const entry = resultCache.get(key);
		if (!entry) return null;
		if (entry.expiresAt <= Date.now()) {
			resultCache.delete(key);
			return null;
		}
		// Refresh insertion order so the oldest unused entry is evicted first.
		resultCache.delete(key);
		resultCache.set(key, entry);
		return clonePayload(entry.payload);
	}

	function storeCachedResult(key: string, payload: SearchPayload): void
	{
		resultCache.set(key, { expiresAt: Date.now() + RESULT_CACHE_TTL_MS, payload: clonePayload(payload) });
		while (resultCache.size > RESULT_CACHE_MAX_ENTRIES) {
			const oldestKey = resultCache.keys().next().value;
			if (oldestKey === undefined) break;
			resultCache.delete(oldestKey);
		}
	}

	export function clearCache(): void
	{
		resultCache.clear();
		inflightRequests.clear();
	}

	function cleanText(text: string): string
	{
		return (text || "").replace(/\s+/g, " ").trim();
	}

	function decodeBase64Url(value: string): string
	{
		let normalized = value.replace(/-/g, "+").replace(/_/g, "/");
		while (normalized.length % 4 !== 0) normalized += "=";
		const binary = atob(normalized);
		if (typeof TextDecoder !== "undefined") {
			const bytes = new Uint8Array(binary.length);
			for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
			return new TextDecoder("utf-8").decode(bytes);
		}
		try { return decodeURIComponent(escape(binary)); } catch (e) { return binary; }
	}

	function unwrapRedirect(rawHref: string, baseUrl: string, providerId: string): string
	{
		if (!rawHref) return "";
		try {
			const url = new URL(rawHref, baseUrl);
			if (providerId === "duckduckgo" && /(^|\.)duckduckgo\.com$/i.test(url.hostname) && url.pathname.indexOf("/l/") === 0) {
				const target = url.searchParams.get("uddg");
				if (target && /^https?:\/\//i.test(target)) return target;
			}
			if (providerId === "bing" && /(^|\.)bing\.com$/i.test(url.hostname)) {
				const encoded = url.searchParams.get("u");
				if (url.pathname.indexOf("/ck/") === 0 && encoded && encoded.indexOf("a1") === 0) {
					const decoded = decodeBase64Url(encoded.slice(2));
					if (/^https?:\/\//i.test(decoded)) return decoded;
				}
			}
			return url.href;
		} catch (e) {
			return "";
		}
	}

	function pickElement(root: Element, selectors: string[]): Element | null
	{
		for (const selector of selectors) {
			const found = root.querySelector(selector);
			if (found) return found;
		}
		return null;
	}

	function parseDuckDuckGo(doc: Document, maxResults: number): ResultItem[]
	{
		const items: ResultItem[] = [];
		const blocks = doc.querySelectorAll("div.result");
		const candidates = blocks.length > 0 ? Array.from(blocks) : Array.from(doc.querySelectorAll("div.results_links, div.web-result"));

		for (const block of candidates) {
			if (block.classList.contains("result--ad") || block.classList.contains("result--sponsored")) continue;
			const anchor = pickElement(block, ["a.result__a", "h2 a", "a.result__url"]) as HTMLAnchorElement;
			if (!anchor) continue;
			const snippetEl = pickElement(block, [".result__snippet", ".result__snippet *", ".result__body"]);
			const rawHref = anchor.getAttribute("href") || "";
			items.push({
				title: cleanText(anchor.textContent || ""),
				url: unwrapRedirect(rawHref, "https://duckduckgo.com/", "duckduckgo"),
				snippet: cleanText(snippetEl ? snippetEl.textContent || "" : "")
			});
			if (items.length >= maxResults) break;
		}
		return items;
	}

	function parseBing(doc: Document, maxResults: number): ResultItem[]
	{
		const items: ResultItem[] = [];
		const blocks = Array.from(doc.querySelectorAll("li.b_algo"));
		for (const block of blocks) {
			const anchor = pickElement(block, ["h2 a", "h2 a.tilk", "a[href]"]) as HTMLAnchorElement;
			if (!anchor) continue;
			const snippetEl = pickElement(block, [".b_caption p", ".b_caption", ".b_lineclamp2", ".b_lineclamp3", ".b_lineclamp4", ".b_lineclamp5"]);
			const rawHref = anchor.getAttribute("href") || "";
			items.push({
				title: cleanText(anchor.textContent || ""),
				url: unwrapRedirect(rawHref, "https://www.bing.com/", "bing"),
				snippet: cleanText(snippetEl ? snippetEl.textContent || "" : "")
			});
			if (items.length >= maxResults) break;
		}
		return items;
	}

	function parseBaidu(doc: Document, maxResults: number): ResultItem[]
	{
		const items: ResultItem[] = [];
		const blocks = Array.from(doc.querySelectorAll("div.result, div.c-container"));
		for (const block of blocks) {
			const anchor = pickElement(block, ["h3 a", "h3 a.t", "a.t", "h3 a[href]"]) as HTMLAnchorElement;
			if (!anchor) continue;
			const snippetEl = pickElement(block, [".c-abstract", ".content-right_8Zs40", ".c-span-last", ".c-color-text"]);
			const rawHref = anchor.getAttribute("href") || "";
			items.push({
				title: cleanText(anchor.textContent || ""),
				url: unwrapRedirect(rawHref, "https://www.baidu.com/", "baidu"),
				snippet: cleanText(snippetEl ? snippetEl.textContent || "" : "")
			});
			if (items.length >= maxResults) break;
		}
		return items;
	}

	const providers: { [id: string]: Provider } = {
		duckduckgo: {
			id: "duckduckgo",
			name: "DuckDuckGo",
			searchUrlPrefix: "https://duckduckgo.com/?q=",
			buildUrl: (query, maxResults) => "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query),
			parse: parseDuckDuckGo
		},
		bing: {
			id: "bing",
			name: "Bing",
			searchUrlPrefix: "https://www.bing.com/search?q=",
			buildUrl: (query, maxResults) => "https://www.bing.com/search?q=" + encodeURIComponent(query) + "&count=" + Math.max(1, Math.min(20, maxResults)),
			parse: parseBing
		},
		baidu: {
			id: "baidu",
			name: "Baidu",
			searchUrlPrefix: "https://www.baidu.com/s?wd=",
			buildUrl: (query, maxResults) => "https://www.baidu.com/s?wd=" + encodeURIComponent(query) + "&rn=" + Math.max(1, Math.min(20, maxResults)),
			parse: parseBaidu
		}
	};

	function getProvider(providerId: string): Provider
	{
		return providers[providerId] || providers.duckduckgo;
	}

	export function getProviderInfo(providerId: string, query: string): EngineInfo
	{
		const provider = getProvider(providerId);
		return {
			id: provider.id,
			name: provider.name,
			searchUrl: provider.searchUrlPrefix + encodeURIComponent(query || "")
		};
	}

	function finalizeItems(items: ResultItem[], maxResults: number): ResultItem[]
	{
		const seen: { [url: string]: boolean } = {};
		const output: ResultItem[] = [];
		for (const item of items) {
			const title = cleanText(item.title);
			const url = (item.url || "").trim();
			if (!title || !/^https?:\/\//i.test(url)) continue;
			const key = url.replace(/#.*$/, "");
			if (seen[key]) continue;
			seen[key] = true;
			output.push({ title, url, snippet: cleanText(item.snippet) });
			if (output.length >= maxResults) break;
		}
		return output;
	}

	export function parseHtml(providerId: string, html: string, maxResults: number = 10): ResultItem[]
	{
		if (typeof DOMParser === "undefined") {
			throw new Error("DOMParser is unavailable in this context");
		}
		const limit = Math.max(1, Math.min(20, maxResults || 10));
		const doc = new DOMParser().parseFromString(html || "", "text/html");
		return finalizeItems(getProvider(providerId).parse(doc, limit), limit);
	}

	async function parseHtmlInBackground(providerId: string, html: string, maxResults: number): Promise<ResultItem[]>
	{
		if (typeof DOMParser !== "undefined") {
			return parseHtml(providerId, html, maxResults);
		}

		// Chrome MV3 service workers have no DOM parser, so delegate to the shared offscreen document.
		const response = await BrowserCompat.runOffscreenTask<{ results: ResultItem[] }>({
			reasons: ["DOM_PARSER"],
			justification: "Parse search result HTML for the inline results panel."
		}, { type: "parseSearchResults", providerId, html, maxResults });
		return response.results;
	}

	export async function fetchResults(query: string, providerId: string, maxResults: number = 8, signal?: AbortSignal): Promise<SearchPayload>
	{
		const provider = getProvider(providerId);
		const limit = Math.max(1, Math.min(20, maxResults || 8));
		const cacheKey = provider.id + "\u0000" + limit + "\u0000" + query;
		const cached = getCachedResult(cacheKey);
		if (cached) return cached;

		const running = !signal ? inflightRequests.get(cacheKey) : null;
		if (running) return running.then(clonePayload);

		const request = (async (): Promise<SearchPayload> => {
			const started = Date.now();
			const url = provider.buildUrl(query, limit);
			const fetched = await Network.fetchText(url, {
				method: "GET",
				credentials: "omit",
				redirect: "follow",
				cache: "no-store",
				headers: { "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" }
			}, {
				timeoutMs: REQUEST_TIMEOUT_MS,
				maxBytes: MAX_HTML_BYTES,
				signal,
				timeoutMessage: "Search request timed out",
				tooLargeMessage: "Search provider response exceeded the 2 MB limit"
			});

			if (!fetched.ok) {
				throw new Error("Search provider answered HTTP " + fetched.status);
			}
			const results = await parseHtmlInBackground(provider.id, fetched.text, limit);
			if (signal && signal.aborted) {
				const cancelled = new Error("Request cancelled");
				cancelled.name = "AbortError";
				throw cancelled;
			}
			return {
				query,
				engine: getProviderInfo(provider.id, query),
				results,
				tookMs: Date.now() - started
			};
		})();

		if (!signal) inflightRequests.set(cacheKey, request);
		try {
			const payload = await request;
			storeCachedResult(cacheKey, payload);
			return clonePayload(payload);
		} finally {
			if (inflightRequests.get(cacheKey) === request) inflightRequests.delete(cacheKey);
		}
	}
}
