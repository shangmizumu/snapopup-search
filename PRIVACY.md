# 隐私政策 / Privacy Policy

**最后更新 / Last updated: 2026-12-29**

在线版本 / Online copy: <https://shangmizumu.github.io/privacy/snapopup-search/>

---

## English

**In short:** Snapopup Search has no developer-operated servers, no analytics and no ads. When you trigger a search, translation or AI action, your selected text (and, where required by that action, page content or an image URL) is sent directly to the third-party provider you configured.

### 1. Data the extension processes

- **Search terms — selected text.** The text you select (or type into the popup) is processed when you trigger a search, translation, in-page panel or AI action, or when you enable automatic popup on selection.
- **Website content.** Depending on the action you trigger: the rich-text/HTML serialization of your selection is used to copy it consistently to the clipboard; the page's `meta[name="theme-color"]` value is read to match the popup to the page; the URL of a selected image or the current page may be included in an image-search or panel request; result HTML returned by a search provider is parsed to display the Search Panel.
- **Settings and API keys.** Your preferences, custom search engines, AI provider profiles and any API keys or custom Base URLs you enter are stored only in the browser's local extension storage (`storage.local`). Keys are kept per provider and are never sent to content scripts.

### 2. Where data is sent

- Requests are sent **only to the providers you configure or select**: search engines (for example Google, Bing, DuckDuckGo, Baidu and other engines in your list), translation providers (for example Google Translate, Microsoft Bing Translator, DeepL, MyMemory), and AI providers (OpenAI-compatible APIs, including any custom Base URL you supply, or the free community gateways listed in settings).
- Requests go directly from the extension's background context to those providers. The developer does not operate servers that receive, store or process your searches, selections or AI prompts.
- Each provider handles data under its own privacy policy and terms. If you configure a custom endpoint, that endpoint receives your requests and your API key.
- Core features that summarize, translate or answer do not work without sending the selected text to a provider — that transmission is the feature itself, and it only happens when you trigger it.

### 3. What the extension does NOT do

- No analytics, telemetry, tracking pixels, advertising or profiling.
- No developer account system and no collection of browsing history.
- No selling, renting or sharing of personal data with third parties for their own purposes.
- No background transmission: nothing is sent unless you trigger an action or enable automatic popup for a selection.
- API keys are excluded from exports and sync by default; they are included only if you explicitly enable *Include API keys in exports and sync*.

### 4. Permissions explained

- **Access to all sites / host permissions** — to show the selection popup and in-page panels on pages you visit, and to retrieve the search, translation or AI responses you request.
- **Storage** — to save your settings and provider profiles locally.
- **Clipboard** — used only when you invoke a copy action, to write the selected text/HTML you chose to copy.
- **Context menus, search, web navigation** — to provide context-menu actions, browser search integration and reliable activation after page navigation.
- **Downloads** and **tabs** are optional permissions requested only when you use features that need them.

### 5. Local data, retention and deletion

- Settings, provider profiles and keys remain in your browser's extension storage until you clear them, reset the extension or uninstall it.
- An in-memory search result cache (at most 32 entries for 60 seconds) lives only in the background context and disappears when the context ends.
- On Chrome, a temporary offscreen document is used for clipboard writing and HTML parsing; it does not transmit data anywhere except the provider requests described above.
- Uninstalling the extension removes its local storage. To revoke access to a provider, remove your key in settings and/or revoke it on the provider's site.

### 6. Data collection declaration

For Firefox, Snapopup Search declares `data_collection_permissions.required: ["searchTerms", "websiteContent"]`. This describes the selected text and page content transmitted to the user-configured search, translation and AI providers when the user triggers a search, translation or AI action — as described above.

### 7. Changes to this policy

If this policy changes, the updated date at the top of this page will be revised, and material changes will be noted in the project's release notes.

### 8. Contact

Questions or privacy requests: <https://github.com/shangmizumu/snapopup-search/issues>

---

## 中文

**简而言之：** 闪弹快搜（Snapopup Search）没有开发者自建的服务器，没有统计与广告。仅在你主动触发搜索、翻译或 AI 操作时，所选文本（以及该操作所需的页面内容或图片 URL）会直接发送给你自行配置的第三方服务商。

### 1. 扩展处理的数据

- **搜索词（所选文本）**：当你触发搜索、翻译、页内面板、AI 操作，或启用“划词自动弹窗”时，所选文本（或你在弹窗中输入的文字）会被处理。
- **网站内容**：根据你触发的操作，扩展可能读取：选区的富文本/HTML 序列化（用于以与浏览器一致的方式复制到剪贴板）、页面的 `meta[name="theme-color"]`（用于弹窗配色）、所选图片地址或当前页面 URL（用于图片搜索或面板请求），以及搜索服务商返回的结果 HTML（用于解析并展示搜索面板）。
- **设置与 API 密钥**：偏好设置、自定义搜索引擎、AI 服务商配置及你填写的 API Key / Base URL 仅保存在浏览器本地的扩展存储（`storage.local`）中；密钥按服务商隔离保存，不会发送给内容脚本。

### 2. 数据发送给谁

- 请求**只会发送给你配置或选择的服务商**：搜索引擎（如 Google、Bing、DuckDuckGo、百度及你列表中的其他引擎）、翻译服务（如 Google 翻译、微软 Bing 翻译、DeepL、MyMemory）以及 AI 服务（OpenAI 兼容接口，包括你填写的自定义 Base URL，或设置中列出的免费公共网关）。
- 请求由扩展后台直接发往上述服务商。开发者没有运营用于接收、存储或处理你的搜索词、选区或 AI 提示词的服务器。
- 各服务商按其自身的隐私政策与条款处理数据；若你配置了自定义端点，该端点会收到你的请求与 API Key。
- 搜索、翻译与 AI 回答等功能依赖将所选文本发送给服务商，这一传输本身就是功能的一部分，且仅在你触发时发生。

### 3. 扩展不会做的事

- 不做统计、遥测、跟踪像素、广告或用户画像。
- 没有开发者账号体系，不收集浏览历史。
- 不会为第三方自身目的出售、出租或共享个人数据。
- 没有后台传输：除非你主动触发操作或开启划词自动弹窗，否则不会发送任何内容。
- 导出与同步默认排除 API Key；只有你明确开启“在导出与同步中包含 API Key”时才会包含。

### 4. 权限说明

- **访问所有网站 / 主机权限**：用于在你访问的页面上显示划词弹窗与页内面板，并获取你请求的搜索、翻译或 AI 结果。
- **存储**：用于在本地保存设置与服务商配置。
- **剪贴板**：仅在你执行复制操作时写入你选择复制的文本/HTML。
- **右键菜单、搜索、Web 导航**：用于右键动作、浏览器搜索集成与页面导航后的可靠激活。
- **下载**与**标签页**为可选权限，仅在使用对应功能时申请。

### 5. 本地数据、保留与删除

- 设置、服务商配置与密钥保存在浏览器扩展存储中，直至你清除数据、重置扩展或卸载扩展。
- 内存中的搜索结果缓存最多 32 条、保留 60 秒，仅存在于后台上下文中，上下文结束后即消失。
- Chrome 端会使用临时离屏文档完成剪贴板写入与 HTML 解析，除上述服务商请求外不向任何地方传输数据。
- 卸载扩展会移除其本地存储。如需撤销对某服务商的访问，可在设置中删除密钥和/或在服务商网站撤销该密钥。

### 6. 数据收集声明

在 Firefox 端，闪弹快搜声明 `data_collection_permissions.required: ["searchTerms", "websiteContent"]`，用于说明：当你触发搜索、翻译或 AI 操作时，所选文本与页面内容会按上文所述传输给你自行配置的搜索、翻译与 AI 服务商。

### 7. 政策变更

若本政策有变更，将更新页面顶部的日期；重大变更会在项目的发布说明中注明。

### 8. 联系方式

如有疑问或隐私相关请求，请通过 <https://github.com/shangmizumu/snapopup-search/issues> 反馈。
