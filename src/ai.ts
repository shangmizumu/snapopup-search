/*

Snapopup Search - one-shot AI provider layer.

Runs in the background page (Firefox) or the MV3 service worker (Chrome). Every provider speaks the
OpenAI chat-completions format. Free no-login community gateways are offered out of the box; official
brand APIs (OpenAI, Gemini, Mistral, Doubao, GLM, Qwen) require the user's own API key. Requests are
stateless: the selected text and the configured prompt are sent once and nothing is remembered.
*/

namespace AIAPI
{
	export type AiMode = "left" | "right" | "middle";

	export interface ProviderDefinition
	{
		id: string;
		name: string;
		kind: "free" | "official" | "custom";
		endpoint: string;
		defaultModel: string;
		requiresKey: boolean;
		note: string;
		keyUrl?: string;
	}

	export interface AiSettings
	{
		provider: string;
		apiKey: string;
		model: string;
		baseUrl: string;
		promptLeft: string;
		promptRight: string;
		promptMiddle: string;
	}

	export interface AiProviderInfo
	{
		id: string;
		name: string;
		model: string;
		kind: string;
		requiresKey: boolean;
	}

	export interface AiPayload
	{
		text: string;
		answer: string;
		mode: AiMode;
		modeLabel: string;
		provider: AiProviderInfo;
		prompt: string;
		oneShot: boolean;
		tookMs: number;
		error?: string;
		loading?: boolean;
	}

	export const modeList: { id: AiMode; label: string }[] = [
		{ id: "left", label: "Explain" },
		{ id: "right", label: "Summarize" },
		{ id: "middle", label: "Translate" },
	];

	export const defaultPrompts = {
		left: "请解释下面选中内容的含义（名词解释），用简洁清晰的语言回答：\n\n{{text}}",
		right: "请用要点总结下面选中内容的核心意思：\n\n{{text}}",
		middle: "请翻译下面选中内容：如果原文是中文，翻译成英文；否则翻译成中文。只给出译文：\n\n{{text}}",
	};

	export const providerList: ProviderDefinition[] = [
		{
			id: "free-qwen",
			name: "Free Qwen gateway (free.ai, no login)",
			kind: "free",
			endpoint: "https://api.free.ai/v1/chat/completions",
			defaultModel: "qwen7b",
			requiresKey: false,
			note: "No login or API key. Free.ai aliases such as qwen7b route to an anonymous Qwen model with a small daily token quota."
		},
		{
			id: "free-kilo",
			name: "Free router (Kilo AI Gateway, no login)",
			kind: "free",
			endpoint: "https://api.kilo.ai/api/gateway/v1/chat/completions",
			defaultModel: "kilo-auto/free",
			requiresKey: false,
			note: "No login or API key. Kilo auto-routes to whichever community free model is available, so the underlying brand is not guaranteed."
		},
		{
			id: "free-pollinations",
			name: "Free gateway (Pollinations, no login)",
			kind: "free",
			endpoint: "https://text.pollinations.ai/openai",
			defaultModel: "openai-fast",
			requiresKey: false,
			note: "No login or API key. Anonymous access currently exposes the openai-fast model and can be rate-limited."
		},
		{
			id: "free-flm",
			name: "Free community gateway (flm, no login)",
			kind: "free",
			endpoint: "https://flm.stonech.at/v1/chat/completions",
			defaultModel: "auto",
			requiresKey: false,
			note: "No login; uses the public anonymous token. A community-run gateway with modest rate limits."
		},
		{
			id: "openai",
			name: "OpenAI",
			kind: "official",
			endpoint: "https://api.openai.com/v1/chat/completions",
			defaultModel: "gpt-4o-mini",
			requiresKey: true,
			note: "OpenAI official API. Paste your OpenAI API key.",
			keyUrl: "https://platform.openai.com/api-keys"
		},
		{
			id: "gemini",
			name: "Google Gemini (OpenAI-compatible endpoint)",
			kind: "official",
			endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
			defaultModel: "gemini-2.0-flash",
			requiresKey: true,
			note: "Google Gemini official API key. Uses Google's OpenAI-compatible endpoint.",
			keyUrl: "https://aistudio.google.com/apikey"
		},
		{
			id: "mistral",
			name: "Mistral AI",
			kind: "official",
			endpoint: "https://api.mistral.ai/v1/chat/completions",
			defaultModel: "mistral-small-latest",
			requiresKey: true,
			note: "Mistral official API. Paste your Mistral API key.",
			keyUrl: "https://console.mistral.ai/api-keys/"
		},
		{
			id: "doubao",
			name: "豆包 Doubao (Volcengine Ark)",
			kind: "official",
			endpoint: "https://ark.cn-beijing.volces.com/api/v3/chat/completions",
			defaultModel: "doubao-1-5-pro-32k-250115",
			requiresKey: true,
			note: "Volcengine Ark API key. The model can be a model name or your Ark endpoint ID.",
			keyUrl: "https://console.volcengine.com/ark"
		},
		{
			id: "glm",
			name: "智谱 GLM (Z.ai / BigModel)",
			kind: "official",
			endpoint: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
			defaultModel: "glm-4-flash",
			requiresKey: true,
			note: "Zhipu BigModel API key. Free models such as glm-4-flash are available after registering a key.",
			keyUrl: "https://open.bigmodel.cn/usercenter/apikeys"
		},
		{
			id: "qwen",
			name: "通义千问 Qwen (DashScope)",
			kind: "official",
			endpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
			defaultModel: "qwen-turbo",
			requiresKey: true,
			note: "Alibaba Cloud DashScope API key. Uses the OpenAI-compatible mode.",
			keyUrl: "https://bailian.console.aliyun.com/"
		},
		{
			id: "custom",
			name: "Custom OpenAI-compatible endpoint",
			kind: "custom",
			endpoint: "",
			defaultModel: "",
			requiresKey: false,
			note: "Any OpenAI-compatible /chat/completions endpoint. Fill in the Base URL (for example https://host/v1) and model; API key is optional."
		}
	];

	const REQUEST_TIMEOUT_MS = 45000;
	const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

	export function normalizeProviderId(providerId: string): string
	{
		return providerList.some(provider => provider.id === providerId) ? providerId : "free-qwen";
	}

	export function getProviderDefinition(providerId: string): ProviderDefinition
	{
		const id = normalizeProviderId(providerId);
		return providerList.find(provider => provider.id === id) || providerList[0];
	}

	export function getModeLabel(mode: AiMode): string
	{
		const entry = modeList.find(item => item.id === mode);
		return entry ? entry.label : "Explain";
	}

	function isLocalHostname(hostname: string): boolean
	{
		const host = (hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
		return host === "localhost" || host === "127.0.0.1" || host === "::1";
	}

	export function validateBaseUrl(baseUrl: string): string
	{
		const rawBase = (baseUrl || "").trim();
		if (!rawBase) return "";
		let parsed: URL;
		try
		{
			parsed = new URL(rawBase);
		}
		catch (error)
		{
			throw new Error("Base URL is not a valid URL. Use https://host/v1 (or http://localhost for a local endpoint).");
		}
		if (parsed.username || parsed.password) throw new Error("Base URL must not contain a username or password.");
		if (parsed.protocol === "http:")
		{
			if (!isLocalHostname(parsed.hostname))
			{
				throw new Error("Plain HTTP Base URLs are blocked. Use https:// instead; http:// is only allowed for localhost, 127.0.0.1 or [::1].");
			}
		}
		else if (parsed.protocol !== "https:")
		{
			throw new Error("Base URL must use https:// (or http://localhost for a local endpoint).");
		}
		return rawBase;
	}

	export function getEffectiveEndpoint(providerId: string, baseUrl: string): string
	{
		return resolveEndpoint(getProviderDefinition(providerId), baseUrl);
	}

	function resolveEndpoint(provider: ProviderDefinition, baseUrl: string): string
	{
		const rawBase = validateBaseUrl(baseUrl);
		if (rawBase) {
			const trimmed = rawBase.replace(/\/+$/, "");
			if (/\/chat\/completions$/i.test(trimmed)) return trimmed;
			return trimmed + "/chat/completions";
		}
		return provider.endpoint;
	}

	function resolveModel(provider: ProviderDefinition, model: string): string
	{
		const custom = (model || "").trim();
		return custom || provider.defaultModel;
	}

	export function getProviderInfo(providerId: string, model: string = ""): AiProviderInfo
	{
		const provider = getProviderDefinition(providerId);
		return {
			id: provider.id,
			name: provider.name,
			model: resolveModel(provider, model),
			kind: provider.kind,
			requiresKey: provider.requiresKey
		};
	}

	export function normalizeMode(button: number): AiMode
	{
		if (button === 1) return "middle";
		if (button === 2) return "right";
		return "left";
	}

	export function getPromptForMode(settings: AiSettings, button: number): { mode: AiMode; template: string } {
		const mode = normalizeMode(button);
		let template = "";
		if (mode === "left") template = settings.promptLeft;
		else if (mode === "right") template = settings.promptRight;
		else template = settings.promptMiddle;
		if (typeof template !== "string" || !template.trim()) {
			template = mode === "left" ? defaultPrompts.left : mode === "right" ? defaultPrompts.right : defaultPrompts.middle;
		}
		return { mode, template };
	}

	export function buildPrompt(template: string, selectionText: string): string
	{
		const text = (selectionText || "").trim();
		const cleanTemplate = (template || "").trim();
		if (/\{\{\s*text\s*\}\}|\{\s*text\s*\}/.test(cleanTemplate)) {
			return cleanTemplate.replace(/\{\{\s*text\s*\}\}|\{\s*text\s*\}/g, () => text);
		}
		return (cleanTemplate ? cleanTemplate + "\n\n" : "") + text;
	}

	function extractMessageText(data: any): string
	{
		const choice = data && Array.isArray(data.choices) ? data.choices[0] : null;
		const message = choice && choice.message ? choice.message : null;
		if (!message) return "";
		const content = message.content;
		if (typeof content === "string") return content.trim();
		if (Array.isArray(content)) {
			let out = "";
			for (const part of content) {
				if (typeof part === "string") out += part;
				else if (part && typeof part.text === "string") out += part.text;
			}
			return out.trim();
		}
		if (typeof message.reasoning_content === "string") return message.reasoning_content.trim();
		return "";
	}

	export async function fetchAnswer(selectionText: string, button: number, settings: AiSettings, signal?: AbortSignal): Promise<AiPayload>
	{
		const text = (selectionText || "").trim();
		const provider = getProviderDefinition(settings.provider);
		const model = resolveModel(provider, settings.model);
		const providerInfo = getProviderInfo(provider.id, model);
		const { mode, template } = getPromptForMode(settings, button);
		const modeLabel = getModeLabel(mode);
		const prompt = buildPrompt(template, text);
		const started = Date.now();
		if (!text) throw new Error("There is no selected text to ask about");

		const endpoint = resolveEndpoint(provider, settings.baseUrl);
		if (!endpoint) throw new Error("This provider needs a Base URL in settings");
		// Free gateways never receive a user's saved API key.
		const apiKey = provider.kind === "free" ? "" : (settings.apiKey || "").trim();
		if (provider.requiresKey && !apiKey) {
			throw new Error(provider.name + " requires an API key. Add one under Search, AI & Translate Panel in settings, or choose a free no-login provider.");
		}

		const headers: { [key: string]: string } = {
			"Content-Type": "application/json",
			"Accept": "application/json"
		};
		if (apiKey) headers["Authorization"] = "Bearer " + apiKey;
		else if (provider.id === "free-flm") headers["Authorization"] = "Bearer flm_anonymous";

		const body: any = {
			model,
			messages: [
				{ role: "user", content: prompt }
			],
			temperature: 0.3,
			max_tokens: 900,
			stream: false
		};

		const fetched = await Network.fetchText(endpoint, { method: "POST", credentials: "omit", cache: "no-store", headers, body: JSON.stringify(body) }, {
			timeoutMs: REQUEST_TIMEOUT_MS,
			maxBytes: MAX_RESPONSE_BYTES,
			signal,
			timeoutMessage: "AI request timed out after " + Math.round(REQUEST_TIMEOUT_MS / 1000) + " seconds",
			tooLargeMessage: "AI response exceeded the 2 MB limit"
		});
		const raw = fetched.text;
		let data: any = null;
		try { data = raw ? JSON.parse(raw) : null; } catch (e) { data = null; }
		if (!fetched.ok) {
			let detail = "";
			if (data && data.error) detail = typeof data.error === "string" ? data.error : (data.error.message || "");
			if (!detail) detail = raw.trim().slice(0, 200);
			throw new Error("AI provider answered HTTP " + fetched.status + (detail ? ": " + detail : ""));
		}
		const answer = extractMessageText(data);
		if (!answer) throw new Error("The AI provider returned an empty answer");
		return {
			text,
			answer,
			mode,
			modeLabel,
			provider: providerInfo,
			prompt,
			oneShot: true,
			tookMs: Date.now() - started
		};
	}
}
