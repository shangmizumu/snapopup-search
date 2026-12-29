browser.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== browser.runtime.id || message.target !== "offscreen") return;

    if (message.type === "copyText") {
        const textarea = document.createElement("textarea");
        textarea.value = message.text;
        document.body.appendChild(textarea);
        textarea.select();
        try {
            // Chrome's offscreen clipboard sample uses execCommand; the response is synchronous.
            // https://github.com/GoogleChrome/chrome-extensions-samples/tree/main/functional-samples/cookbook.offscreen-clipboard-write
            if (!document.execCommand("copy")) throw new Error("Clipboard copy was denied");
            respond({ ok: true });
        } catch (error) {
            respond({ ok: false, error: String(error) });
        } finally {
            textarea.remove();
        }
        return;
    }

    if (message.type === "parseSearchResults") {
        try {
            const results = SearchResults.parseHtml(message.providerId, message.html || "", message.maxResults || 10);
            respond({ ok: true, results });
        } catch (error) {
            respond({ ok: false, error: String(error) });
        }
        return;
    }
});
