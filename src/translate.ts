/*
Snapopup Search - inline translation provider layer.

Runs in the background page (Firefox) or the MV3 service worker (Chrome). Every provider uses
a public web endpoint with no OAuth setup; DeepL additionally supports a user-supplied API key.
*/

namespace TranslateAPI
{
	export interface ProviderDefinition
	{
		id: string;
		name: string;
	}

	export interface ProviderInfo
	{
		id: string;
		name: string;
		targetLanguage: string;
		openUrl: string;
	}

	export interface TranslatePayload
	{
		text: string;
		provider: ProviderInfo;
		translation: string;
		detectedSource?: string;
		tookMs: number;
		error?: string;
		loading?: boolean;
	}

	export const providerList: ProviderDefinition[] = [
		{ id: "google", name: "Google Translate" },
		{ id: "bing", name: "Microsoft Bing Translator" },
		{ id: "deepl", name: "DeepL (API key required)" },
		{ id: "mymemory", name: "MyMemory" },
	];

	export const targetLanguageList: { id: string; name: string }[] = [
		{ id: "zh-CN", name: "Chinese (Simplified)" },
		{ id: "zh-TW", name: "Chinese (Traditional)" },
		{ id: "en", name: "English" },
		{ id: "ja", name: "Japanese" },
		{ id: "ko", name: "Korean" },
		{ id: "fr", name: "French" },
		{ id: "de", name: "German" },
		{ id: "es", name: "Spanish" },
		{ id: "ru", name: "Russian" },
		{ id: "pt", name: "Portuguese" },
		{ id: "it", name: "Italian" },
		{ id: "ar", name: "Arabic" },
	];

	const REQUEST_TIMEOUT_MS = 12000;
	const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

	interface BingSession
	{
		key: string;
		token: string;
		ig: string;
		iid: string;
		origin: string;
		expiresAt: number;
	}

	let cachedBingSession: BingSession = null;

	function normalizeProviderId(providerId: string): string
	{
		return providerList.some(provider => provider.id === providerId) ? providerId : "google";
	}

	export function normalizeTargetLanguage(language: string): string
	{
		return targetLanguageList.some(entry => entry.id === language) ? language : "zh-CN";
	}

	function getProviderDefinition(providerId: string): ProviderDefinition
	{
		const id = normalizeProviderId(providerId);
		return providerList.find(provider => provider.id === id) || providerList[0];
	}

	function deeplTargetLanguage(language: string): string
	{
		if (language === "zh-CN") return "ZH";
		if (language === "zh-TW") return "ZH-HANT";
		if (language === "en") return "EN-US";
		if (language === "pt") return "PT-PT";
		return language.toUpperCase();
	}

	function bingTargetLanguage(language: string): string
	{
		if (language === "zh-CN") return "zh-Hans";
		if (language === "zh-TW") return "zh-Hant";
		return language;
	}

	function buildOpenUrl(providerId: string, text: string, targetLanguage: string): string
	{
		const encodedText = encodeURIComponent(text || "");
		const encodedTarget = encodeURIComponent(targetLanguage || "");
		switch (normalizeProviderId(providerId)) {
			case "bing": return "https://www.bing.com/translator?to=" + encodeURIComponent(bingTargetLanguage(targetLanguage)) + "&text=" + encodedText;
			case "deepl": return "https://www.deepl.com/translator#auto/" + encodeURIComponent(deeplTargetLanguage(targetLanguage)) + "/" + encodedText;
			case "mymemory": return "https://mymemory.translated.net/?q=" + encodedText + "&langpair=auto|" + encodedTarget;
			default: return "https://translate.google.com/?sl=auto&tl=" + encodedTarget + "&op=translate&text=" + encodedText;
		}
	}

	export function getProviderInfo(providerId: string, text: string, targetLanguage: string): ProviderInfo
	{
		const definition = getProviderDefinition(providerId);
		const target = normalizeTargetLanguage(targetLanguage);
		return {
			id: definition.id,
			name: definition.name,
			targetLanguage: target,
			openUrl: buildOpenUrl(definition.id, text, target)
		};
	}

	function decodeHtmlEntities(value: string): string
	{
		return (value || "")
			.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
			.replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
			.replace(/&quot;/g, '"')
			.replace(/&#39;|&apos;/g, "'")
			.replace(/&lt;/g, "<")
			.replace(/&gt;/g, ">")
			.replace(/&amp;/g, "&");
	}

	async function fetchJson(url: string, init: any = {}, signal?: AbortSignal): Promise<any>
	{
		const fetched = await Network.fetchText(url, Object.assign({ credentials: "omit", cache: "no-store" }, init), {
			timeoutMs: REQUEST_TIMEOUT_MS,
			maxBytes: MAX_RESPONSE_BYTES,
			signal,
			timeoutMessage: "Translation request timed out",
			tooLargeMessage: "Translation response exceeded the 2 MB limit"
		});
		if (!fetched.ok) {
			throw new Error("Translation provider answered HTTP " + fetched.status);
		}
		try {
			return JSON.parse(fetched.text);
		} catch (error) {
			throw new Error("Translation provider returned an unexpected response");
		}
	}

	async function translateWithGoogle(text: string, targetLanguage: string, signal?: AbortSignal): Promise<{ text: string; detected: string }>
	{
		const url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl="
			+ encodeURIComponent(targetLanguage) + "&dt=t&q=" + encodeURIComponent(text);
		const data = await fetchJson(url, { headers: { "Accept": "application/json" } }, signal);
		if (!Array.isArray(data) || !Array.isArray(data[0])) {
			throw new Error("Google Translate returned an unexpected response");
		}
		let translation = "";
		for (const segment of data[0]) {
			if (Array.isArray(segment) && typeof segment[0] === "string") translation += segment[0];
		}
		translation = translation.trim();
		if (!translation) throw new Error("Google Translate returned an empty translation");
		return { text: translation, detected: typeof data[2] === "string" ? data[2] : "" };
	}

	async function fetchWithTimeout(url: string, init: any = {}, signal?: AbortSignal): Promise<{ ok: boolean; status: number; url: string; text: string }>
	{
		return Network.fetchText(url, Object.assign({ cache: "no-store" }, init), {
			timeoutMs: REQUEST_TIMEOUT_MS,
			maxBytes: MAX_RESPONSE_BYTES,
			signal,
			timeoutMessage: "Translation request timed out",
			tooLargeMessage: "Translation response exceeded the 2 MB limit"
		});
	}

	// Bing's public edge token endpoint was retired; the translator website itself issues a short-lived
	// abuse-prevention token plus its session cookies, which are used for the ttranslatev3 XHR endpoint.
	async function getBingSession(forceRefresh: boolean = false, signal?: AbortSignal): Promise<BingSession>
	{
		if (!forceRefresh && cachedBingSession && Date.now() < cachedBingSession.expiresAt) return cachedBingSession;
		const response = await fetchWithTimeout("https://www.bing.com/translator", {
			method: "GET",
			credentials: "include",
			headers: {
				"Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
				"Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
			}
		}, signal);
		if (!response.ok) throw new Error("Bing Translator page answered HTTP " + response.status);
		const html = response.text;
		const helper = html.match(/params_AbusePreventionHelper\s*=\s*\[(\d+),"([^"]+)",(\d+)\]/);
		const ig = html.match(/IG:"([^"]+)"/);
		const iid = html.match(/data-iid="([^"]+)"/);
		if (!helper || !ig || !iid) {
			throw new Error("Bing Translator page did not include translation tokens");
		}
		let origin = "https://www.bing.com";
		try { origin = new URL(response.url || origin).origin; } catch (e) { /* keep default */ }
		const lifetime = Math.max(60000, parseInt(helper[3], 10) || 3600000);
		cachedBingSession = {
			key: helper[1],
			token: helper[2],
			ig: ig[1],
			iid: iid[1],
			origin: origin,
			expiresAt: Date.now() + lifetime - 60000
		};
		return cachedBingSession;
	}

	async function translateWithBing(text: string, targetLanguage: string, signal?: AbortSignal): Promise<{ text: string; detected: string }>
	{
		let lastError: Error = null;
		for (let attempt = 0; attempt < 2; attempt++) {
			const session = await getBingSession(attempt > 0, signal);
			const body = new URLSearchParams({
				fromLang: "auto-detect",
				to: bingTargetLanguage(targetLanguage),
				text: text,
				token: session.token,
				key: session.key
			}).toString();
			const url = session.origin + "/ttranslatev3?isVertical=1&&IG=" + encodeURIComponent(session.ig)
				+ "&IID=" + encodeURIComponent(session.iid) + ".1";
			const response = await fetchWithTimeout(url, {
				method: "POST",
				credentials: "include",
				headers: {
					"Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
					"Accept": "application/json"
				},
				body: body
			}, signal);
			const raw = response.text;
			if (!response.ok || !raw.trim()) {
				lastError = new Error("Bing Translator answered HTTP " + response.status + (raw.trim() ? "" : " with an empty response"));
				continue;
			}
			let data: any;
			try { data = JSON.parse(raw); } catch (e) {
				lastError = new Error("Bing Translator returned an unexpected response");
				continue;
			}
			const first = Array.isArray(data) ? data[0] : null;
			const translation = first && first.translations && first.translations[0] && first.translations[0].text;
			if (typeof translation !== "string" || !translation.trim()) {
				lastError = new Error("Bing Translator returned an empty translation");
				continue;
			}
			return {
				text: translation.trim(),
				detected: first.detectedLanguage && first.detectedLanguage.language ? first.detectedLanguage.language : ""
			};
		}
		throw lastError || new Error("Bing Translator failed");
	}

	async function translateWithMyMemory(text: string, targetLanguage: string, signal?: AbortSignal): Promise<{ text: string; detected: string }>
	{
		const baseUrl = "https://api.mymemory.translated.net/get?q=" + encodeURIComponent(text) + "&langpair=";
		// MyMemory needs the source language; its Autodetect mode reports the detected language but
		// returns the text untranslated, so detect first and then request the actual language pair.
		const detectData = await fetchJson(baseUrl + encodeURIComponent("Autodetect|" + targetLanguage), { headers: { "Accept": "application/json" } }, signal);
		const detected = detectData && detectData.responseData && detectData.responseData.detectedLanguage
			? String(detectData.responseData.detectedLanguage)
			: "";
		let data = detectData;
		if (detected && detected.toLowerCase() !== targetLanguage.toLowerCase()) {
			data = await fetchJson(baseUrl + encodeURIComponent(detected + "|" + targetLanguage), { headers: { "Accept": "application/json" } }, signal);
		}
		const translation = data && data.responseData && data.responseData.translatedText;
		if (typeof translation !== "string" || !translation.trim()) {
			const detail = data && data.responseDetails ? String(data.responseDetails) : "MyMemory returned an empty translation";
			throw new Error(detail);
		}
		if (data && data.responseStatus && Number(data.responseStatus) >= 400) {
			throw new Error(String(data.responseDetails || "MyMemory rejected the request"));
		}
		return { text: decodeHtmlEntities(translation).trim(), detected: detected };
	}

	async function translateWithDeepL(text: string, targetLanguage: string, apiKey: string, signal?: AbortSignal): Promise<{ text: string; detected: string }>
	{
		const key = (apiKey || "").trim();
		if (!key) throw new Error("DeepL requires an API key. Add one under Search & Translate Panel in settings, or choose another provider.");
		const endpoint = key.endsWith(":fx") ? "https://api-free.deepl.com/v2/translate" : "https://api.deepl.com/v2/translate";
		const body = "text=" + encodeURIComponent(text) + "&target_lang=" + encodeURIComponent(deeplTargetLanguage(targetLanguage));
		const data = await fetchJson(endpoint, {
			method: "POST",
			headers: {
				"Authorization": "DeepL-Auth-Key " + key,
				"Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
				"Accept": "application/json"
			},
			body: body
		}, signal);
		const first = data && Array.isArray(data.translations) ? data.translations[0] : null;
		if (!first || typeof first.text !== "string" || !first.text.trim()) {
			throw new Error("DeepL returned an empty translation");
		}
		return {
			text: first.text.trim(),
			detected: typeof first.detected_source_language === "string" ? first.detected_source_language.toLowerCase() : ""
		};
	}

	export async function fetchTranslation(text: string, providerId: string, targetLanguage: string, apiKey: string = "", signal?: AbortSignal): Promise<TranslatePayload>
	{
		const cleanText = (text || "").trim();
		const definition = getProviderDefinition(providerId);
		const target = normalizeTargetLanguage(targetLanguage);
		const provider = getProviderInfo(definition.id, cleanText, target);
		const started = Date.now();
		if (!cleanText) {
			throw new Error("There is no text to translate");
		}

		let result: { text: string; detected: string };
		switch (definition.id) {
			case "bing": result = await translateWithBing(cleanText, target, signal); break;
			case "deepl": result = await translateWithDeepL(cleanText, target, apiKey, signal); break;
			case "mymemory": result = await translateWithMyMemory(cleanText, target, signal); break;
			default: result = await translateWithGoogle(cleanText, target, signal); break;
		}

		return {
			text: cleanText,
			provider,
			translation: result.text,
			detectedSource: result.detected,
			tookMs: Date.now() - started
		};
	}
}
