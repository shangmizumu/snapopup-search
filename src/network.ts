/*

Shared network helpers used by the background/options contexts.

fetchText applies one timeout budget and one cancellation signal to the whole request,
including reading the response body, and refuses responses larger than the configured limit.

*/

namespace Network
{
	export interface FetchTextOptions
	{
		timeoutMs: number;
		maxBytes: number;
		signal?: AbortSignal;
		timeoutMessage?: string;
		tooLargeMessage?: string;
	}

	export interface FetchedText
	{
		ok: boolean;
		status: number;
		url: string;
		text: string;
	}

	function makeAbortError(): Error
	{
		const error = new Error("Request cancelled");
		error.name = "AbortError";
		return error;
	}

	async function readLimitedText(response: Response, maxBytes: number, tooLargeMessage: string): Promise<string>
	{
		const body: any = (response as any).body;
		if (body && typeof body.getReader === "function")
		{
			const reader = body.getReader();
			const chunks: Uint8Array[] = [];
			let total = 0;
			while (true)
			{
				const part = await reader.read();
				if (part.done) break;
				const value: Uint8Array | undefined = part.value;
				if (!value) continue;
				total += value.byteLength;
				if (total > maxBytes)
				{
					try { await reader.cancel(); } catch (error) { /* already closed */ }
					throw new Error(tooLargeMessage);
				}
				chunks.push(value);
			}
			const merged = new Uint8Array(total);
			let offset = 0;
			for (const chunk of chunks)
			{
				merged.set(chunk, offset);
				offset += chunk.byteLength;
			}
			if (typeof TextDecoder !== "undefined")
			{
				return new TextDecoder("utf-8").decode(merged);
			}
			let binary = "";
			for (let i = 0; i < merged.length; i++) binary += String.fromCharCode(merged[i]);
			try { return decodeURIComponent(escape(binary)); } catch (error) { return binary; }
		}

		const text = await response.text();
		const byteLength = typeof TextEncoder !== "undefined"
			? new TextEncoder().encode(text).byteLength
			: text.length;
		if (byteLength > maxBytes)
		{
			throw new Error(tooLargeMessage);
		}
		return text;
	}

	export async function fetchText(url: string, init: any, options: FetchTextOptions): Promise<FetchedText>
	{
		const sizeMessage = options.tooLargeMessage || "Response exceeded the allowed size";
		const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
		const externalSignal = options.signal;
		let timedOut = false;
		let callerAborted = false;
		let timer: any = null;

		const onExternalAbort = () =>
		{
			callerAborted = true;
			if (controller) controller.abort();
		};

		if (externalSignal)
		{
			if (externalSignal.aborted) throw makeAbortError();
			externalSignal.addEventListener("abort", onExternalAbort);
		}

		try
		{
			if (controller)
			{
				timer = setTimeout(() =>
				{
					timedOut = true;
					controller.abort();
				}, options.timeoutMs);
			}

			const fetchOptions: any = Object.assign({}, init || {});
			if (controller) fetchOptions.signal = controller.signal;
			const response: Response = await fetch(url, fetchOptions);
			const text = await readLimitedText(response, options.maxBytes, sizeMessage);
			return {
				ok: !!response.ok,
				status: response.status,
				url: (response as any).url || url,
				text,
			};
		}
		catch (error)
		{
			if (error && error.message === sizeMessage) throw error;
			if (callerAborted) throw makeAbortError();
			if (timedOut || (error && error.name === "AbortError" && !(externalSignal && externalSignal.aborted)))
			{
				throw new Error(options.timeoutMessage || "Request timed out");
			}
			throw error;
		}
		finally
		{
			if (timer !== null) clearTimeout(timer);
			if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
		}
	}
}
