/*

Snapopup Search - lightweight runtime localization.

The manifest name/description and browser command labels are localized through _locales. For the
settings page, popup and in-page panels, the extension has a lot of dynamic UI, so a small runtime
dictionary translates exact English UI strings when the browser UI language is Chinese. Untranslated
strings simply fall back to English.

*/

namespace I18n
{
	const zh: { [key: string]: string } = {
		// extension identity
		"Snapopup Search": "闪弹快搜",
		"Saved!": "已保存！",
		"Save failed. Check storage space or permissions.": "保存失败，请检查存储空间或权限。",
		"Retry": "重试",
		"Show": "显示",
		"Hide": "隐藏",
		"Request target": "请求目标",
		"Request target:": "请求目标：",
		"Invalid Base URL:": "Base URL 无效：",
		"(not set — enter a Base URL for this provider)": "（未设置，请为该服务商填写 Base URL）",
		"Free providers never receive your saved API key.": "免费服务商不会收到你保存的 API Key。",
		"Your API key will be sent only to this host.": "你的 API Key 只会发送到该域名。",
		"Include API keys in exports and sync": "在导出和同步中包含 API Key",
		"Snapopup Search Options": "闪弹快搜设置",
		"Options": "设置",
		"Quick search via popup: a modern glass popup, in-page search, in-page translation and in-page AI chat, plus custom favourite search engines!": "通过弹窗快速搜索：现代玻璃弹窗、页内搜索/页内翻译/页内AI对话，还可自定义你喜爱的搜索引擎！",

		// navigation and section titles
		"Instructions": "使用说明",
		"Search engines": "搜索引擎",
		"Actions & animation": "操作与动画",
		"Appearance": "外观",
		"Context menu": "右键菜单",
		"Search, AI & Translate Panel": "搜索、AI 与翻译面板",
		"Search & Translate Panel": "搜索与翻译面板",
		"Storage & backup": "存储与备份",
		"Developer options": "开发者选项",
		"Reset": "重置",

		// instructions
		"Quick setup": "快速上手",
		"Credits & thanks": "致谢",
		"Problems?": "遇到问题？",
		"I don't know how to add a particular site...": "不知道怎么添加某个网站……",
		"Advanced usage": "高级用法",
		"[Press to expand/collapse]": "[点击展开/收起]",
		"[Press to see examples]": "[点击查看示例]",

		// search engines section
		"Shortcut syntax": "快捷键语法",
		"Single key or double-tap": "单键或双击连续按键",
		"Import browser search engines": "导入浏览器搜索引擎",
		"Import": "导入",
		"Reset search engines": "重置搜索引擎",
		"Reset engines": "重置引擎",
		"Source for automatic icon URLs": "自动图标地址来源",
		"None": "无",
		"Google (google.com/s2/favicons)": "Google（google.com/s2/favicons）",
		"Add engine": "添加引擎",
		"Add group": "添加分组",
		"Add separator": "添加分隔符",
		"Popup": "弹窗",
		"Name": "名称",
		"Search URL": "搜索 URL",
		"Icon URL": "图标 URL",
		"Shortcut": "快捷键",
		"Copy to clipboard": "复制到剪贴板",
		"Open as link": "以链接打开",
		"Search Panel": "搜索面板",
		"Translate Panel": "翻译面板",
		"AI Panel": "AI 面板",
		"Multi-engine search": "多引擎搜索",
		"Separator": "分隔符",

		// popup behaviour
		"Opening behaviour": "弹出方式",
		"Off (never)": "关闭（从不弹出）",
		"Auto (opens on text selection)": "自动（选中文本时弹出）",
		"Hold Alt (hold the Alt key [Option on Mac] when selecting)": "按住 Alt（Mac 上为 Option）选择文本",
		"Keyboard-only (press the keyboard shortcut after text is selected)": "仅键盘（选中文本后按快捷键）",
		"Middle mouse button (press the middle button on the selected text)": "鼠标中键（在选中文本上按中键）",
		"Middle mouse click margin": "鼠标中键点击边距",
		"Minimum selected characters": "最少选中字符数",
		"Maximum selected characters": "最多选中字符数",
		"Popup delay": "弹窗延迟",
		"Popup location": "弹窗位置",
		"Bottom right corner of selection \"rectangle\"": "选区矩形右下角",
		"At cursor location": "鼠标位置",
		"Left mouse button click": "鼠标左键点击",
		"Right mouse button click": "鼠标右键点击",
		"Middle mouse button click": "鼠标中键点击",
		"When using a shortcut": "使用快捷键时",
		"Open in this tab": "在当前标签页打开",
		"Open in new tab": "在新标签页打开",
		"Open in new background tab": "在后台新标签页打开",
		"Open in new tab (next to current tab)": "在新标签页打开（当前标签页旁）",
		"Open in new background tab (next to current tab)": "在后台新标签页打开（当前标签页旁）",
		"Open in new window": "在新窗口打开",
		"Allow popup on editable fields": "允许在可编辑区域弹出",
		"Hide popup on page scroll": "页面滚动时隐藏弹窗",
		"Hide popup on right click": "右键点击时隐藏弹窗",
		"Hide popup on search engine click": "点击搜索引擎时隐藏弹窗",
		"Allow search engine shortcuts without popup": "弹窗未显示时也允许引擎快捷键",
		"Shortcut to open popup": "打开弹窗的快捷键",
		"Shortcut to toggle auto popup opening": "切换自动弹出方式的快捷键",
		"Popup animation duration": "弹窗动画时长",
		"Popup animation easing": "弹窗缓动曲线",
		"Ease out quint (default)": "Ease out quint（默认）",
		"Ease out expo": "Ease out expo",
		"Ease out cubic": "Ease out cubic",
		"Ease out back (overshoot)": "Ease out back（回弹）",
		"Material 3 emphasized": "Material 3 强调曲线",
		"Linear": "线性",
		"Custom": "自定义",
		"Custom easing function": "自定义缓动函数",
		"Popup maximum lifetime": "弹窗最长存留时间",
		"Auto copy to clipboard": "自动复制到剪贴板",
		"Off": "关闭",
		"Always": "总是",
		"Only for non-editable text": "仅非可编辑文本",
		"Website blocklist": "网站黑名单",

		// popup look
		"Visual style": "视觉风格",
		"Material 3 + Glass": "Material 3 + 玻璃",
		"Material 3": "Material 3",
		"Classic + Glass": "经典 + 玻璃",
		"Dark mode": "深色模式",
		"Auto (follow system)": "自动（跟随系统）",
		"Off (always light)": "关闭（始终浅色）",
		"On (always dark)": "开启（始终深色）",
		"Dark mode in settings page": "设置页深色模式",
		"Popup drop shadow": "弹窗投影",
		"Popup border width": "弹窗勾线粗细",
		"Match border color to page theme": "弹窗勾线跟随页面主题色",
		"Popup border color": "弹窗勾线颜色",
		"Match highlight color to page theme": "高亮颜色适配页面主题",
		"Display text box": "显示文本输入框",
		"Text box location": "输入框位置",
		"Top": "顶部",
		"Bottom": "底部",
		"Display in a single row": "单行显示",
		"Number of icons per row in grid": "网格每行图标数",
		"Icon alignment in grid": "网格图标对齐",
		"Left": "左",
		"Middle": "中",
		"Right": "右",
		"Icon size": "图标大小",
		"Separator width": "分隔符宽度",
		"Icon horizontal padding": "图标水平内边距",
		"Icon vertical padding": "图标垂直内边距",
		"Icon hover behaviour": "图标悬停效果",
		"Nothing (no hover effect)": "无（无悬停效果）",
		"Highlight-only": "仅高亮",
		"Highlight & Move": "高亮并移动",
		"Scale": "缩放",
		"Icon roundness": "图标圆角",
		"Popup background color": "弹窗背景色",
		"Popup highlight color": "弹窗高亮色",
		"Popup horizontal padding": "弹窗水平内边距",
		"Popup vertical padding": "弹窗垂直内边距",
		"Popup horizontal offset": "弹窗水平偏移",
		"Popup vertical offset": "弹窗垂直偏移",
		"Popup roundness": "弹窗圆角",
		"Use custom CSS formatting (experimental)": "使用自定义 CSS（实验性）",
		"Custom CSS": "自定义 CSS",

		// context menu
		"Is the context menu enabled?": "启用右键菜单？",
		"Context menu left click behaviour": "右键菜单左键点击行为",
		"Context menu right click behaviour": "右键菜单右键点击行为",
		"Context menu middle click behaviour": "右键菜单中键点击行为",
		"Context menu title": "右键菜单标题",

		// storage
		"Storage size": "存储占用",
		"Sync options (upload)": "同步选项（上传）",
		"Save to Sync": "保存到同步",
		"Sync options (download)": "同步选项（下载）",
		"Load from Sync": "从同步加载",
		"Export options to file": "导出选项到文件",
		"Export to file": "导出文件",
		"Import options from file": "从文件导入选项",
		"Import from file": "从文件导入",
		"Reset to default": "恢复默认",
		"Reset options": "重置选项",
		"Reset all options": "重置所有选项",

		// panels
		"Glass blur amount": "玻璃模糊度",
		"Image search": "图片搜索",
		"Pre-warm Search Panel": "预启动搜索面板",
		"After a page loads, creates the hidden Search Panel and loads its stylesheet while the browser is idle, so the first open is faster. When turned off, no panel preparation happens during page load, which reduces page overhead, but the first open may take longer. Pre-warming only runs in the top-level page, never in subframes.": "页面加载完成后，在浏览器空闲时提前创建隐藏的搜索面板并加载其样式，让首次打开搜索面板更快。关闭后，页面加载时不会做任何面板准备，可以减少页面开销，但首次打开搜索面板可能需要更长时间。预启动仅在最顶层页面执行，不会注入到子框架。",
		"Enable image search": "启用图片搜索",
		"Image search engines": "识图引擎",
		"Google Lens": "Google 识图（Lens）",
		"Baidu Image Search": "百度识图",
		"Yahoo Images": "Yahoo 识图",
		"Bing Visual Search": "Bing 识图",
		"Yandex Images": "Yandex 识图",
		"TinEye": "TinEye 识图",
		"SauceNAO": "SauceNAO 识图",

		// settings page attributes and dynamic labels
		"Switch between Dark/Light options page": "在深色/浅色设置页之间切换",
		"Options sections": "设置分区",
		"Show this engine in the selection popup.": "在选中文本弹窗中显示此引擎。",
		"Show this engine in the browser's right-click context menu.": "在浏览器右键菜单中显示此引擎。",
		"One character (e.g. G) triggers on a single key press. The same character twice (e.g. GG) triggers only when the key is pressed twice within 350 ms.": "输入一个字符（如 G）时按一次键触发；输入相同字符两次（如 GG）时仅在 350 毫秒内连按两次触发。",
		"Show in popup": "在弹窗中显示",
		"Show in context menu": "在右键菜单中显示",
		"Delete": "删除",
		"Type one character for a single-key shortcut (for example G), or the same character twice for a double-tap shortcut (for example GG). Shortcuts work when the popup is visible, or anywhere when 'Allow search engine shortcuts without popup' is enabled.": "输入一个字符（例如 G）设置单键快捷键，或输入相同字符两次（例如 GG）设置双击快捷键。快捷键在弹窗可见时生效；启用“弹窗未显示时也允许引擎快捷键”后，在任意位置都生效。",
		"Copy as plain-text": "以纯文本复制",
		"Text encoding": "文本编码",
		"Discard on open (Advanced)": "打开后丢弃（高级）",
		"If this is a search engine for non-latin alphabets, like Cyrillic, Chinese, Japanese, etc, it might use a different text encoding. You can change it here.": "如果这是用于西里尔文、中文、日文等非拉丁字符语言的搜索引擎，它可能使用不同的文本编码，你可以在这里修改。",
		"Opens the search but discards the resulting page. Useful if this is a \"non-http\" search engine that opens outside the browser, because that would generate an empty tab/page.": "打开搜索后丢弃结果页面。适用于会在浏览器外部打开的“非 http”搜索引擎，否则会生成一个空的标签页/页面。",
		"Remove this engine from the group": "从分组中移除此引擎",
		"Choose the engines that will belong to this group:": "选择要加入此分组的引擎：",
		"New Search Engine": "新搜索引擎",
		"Group": "分组",
		"Group name": "分组名称",
		"Engine": "引擎",
		"No enabled engines": "没有已启用的引擎",
		"Open all in group": "在分组中全部打开",
		"Native": "原生编码",
		"ISO codepages": "ISO 代码页",
		"Cyrillic (Russia, Ukraine)": "西里尔文（俄罗斯、乌克兰）",
		"Chinese (China)": "中文（中国大陆）",
		"Chinese (Taiwan, Hong Kong)": "中文（台湾、香港）",

		// settings page dialogs
		"No new engines were added.": "没有添加新的引擎。",
		"Revert to the default icon?": "恢复为默认图标？",
		"Adding this group engine would create an infinite cycle, since it contains (directly or indirectly) the group you're currently editing. You can't do that! ;)": "添加此分组引擎会造成无限循环，因为它（直接或间接）包含了你正在编辑的分组。不能这样做！;)",
		"Really import your browser's search engines?": "确定要导入浏览器的搜索引擎吗？",
		"Sorry, you cannot export your file without the \"Downloads\" permission! I know it's weird, but it's really needed. :(": "抱歉，没有“下载”权限就无法导出文件！我知道这有点奇怪，但确实需要它。:(",
		"Sorry, the website blocklist won't work without the \"Tabs\" permission!": "抱歉，没有“标签页”权限就无法使用网站黑名单！",
		"Really reset all options in \"{section}\" to their default values?": "确定要将“{section}”中的所有选项恢复为默认值吗？",
		"Saving to sync failed. Your previously synced data was not changed. Check that you are under the 100KB size limit and that your browser's sync is available.": "保存到同步失败，之前已同步的数据未被更改。请检查存储大小是否低于 100KB，以及浏览器同步是否可用。",
		"Really reset search engines to the default ones?": "确定要将搜索引擎恢复为默认值吗？",
		"Really reset all settings to their default values?": "确定要将所有设置恢复为默认值吗？",
		"Really load all settings from {provider}?": "确定要从 {provider} 加载所有设置吗？",
		"browser sync": "浏览器同步",
		"Firefox Sync": "Firefox 同步",
		"This shortcut is already assigned to \"{name}\"! Override?": "此快捷键已分配给“{name}”！要覆盖吗？",
		"This engine will also be removed from the following group(s): \n\n{groups}\n\nAre you sure?": "此引擎也会从以下分组中移除：\n\n{groups}\n\n确定吗？",
		"Chrome: add search engines using URL templates. Firefox browser-managed engines are preserved in backups but cannot run here.": "Chrome：请使用 URL 模板添加搜索引擎。由 Firefox 浏览器管理的引擎会保留在备份中，但无法在此运行。",
		"Title for the Snapopup Search submenu in the context menu. If you use %s somewhere in the title, it will be replaced by whatever text is selected when the context menu opens.": "右键菜单中闪弹快搜子菜单的标题。若标题中包含 %s，会在打开菜单时替换为当前选中的文本。",
		"Resets search engines to the defaults.": "将搜索引擎恢复为默认值。",
		"Resets all options except search engines to their defaults.": "将除搜索引擎外的所有选项恢复为默认值。",
		"Downloads previously saved Snapopup Search options and engines from Firefox Sync. This will override all existing options and engines!": "从浏览器同步下载之前保存的闪弹快搜选项和引擎，这会覆盖现有全部选项和引擎！",
		"Downloads previously saved Snapopup Search options and engines from browser sync. This will override all existing options and engines!": "从浏览器同步下载之前保存的闪弹快搜选项和引擎，这会覆盖现有全部选项和引擎！",
		"Saves all Snapopup Search options and engines in Firefox Sync. This does not force upload, so you may have to wait for Firefox to sync or force the sync yourself from Firefox's menu. Beware that storage size should be below 100KB for this to work. If above the limit, start by deleting any \"data:image\" URLs in your engines, or any other extremely long URLs. Estimate size is not exact, so it may still work if above the limit, or fail if below it.": "将所有闪弹快搜选项和引擎保存到 Firefox Sync。这不会强制上传，你可能需要等待 Firefox 同步，或在 Firefox 菜单中手动同步。注意：存储大小需低于 100KB 才能正常工作。如果超出限制，请先删除引擎中任何 \"data:image\" URL 或其他极长的 URL。估算值并不精确，因此略超限时仍可能成功，低于限制时也可能失败。",
		"Exports all Snapopup Search options and engines to a file.": "将所有闪弹快搜选项和引擎导出为文件。",
		"Imports Snapopup Search options and engines from a file (previously exported). This will override all existing options and engines!": "从之前导出的文件导入闪弹快搜选项和引擎。这会覆盖现有全部选项和引擎！",
		"Search provider": "搜索服务商",
		"Results per search": "每次搜索结果数",
		"DuckDuckGo (HTML)": "DuckDuckGo（HTML）",
		"Bing": "Bing",
		"Baidu": "百度",
		"AI provider": "AI 服务商",
		"Free, no login (community gateways)": "免费免登录（社区网关）",
		"Official APIs (your own API key)": "官方 API（需自备 API Key）",
		"Free Qwen gateway (free.ai, no login)": "免费 Qwen 网关（free.ai，免登录）",
		"Free router (Kilo AI Gateway, no login)": "免费路由（Kilo AI Gateway，免登录）",
		"Free gateway (Pollinations, no login)": "免费网关（Pollinations，免登录）",
		"Free community gateway (flm, no login)": "免费社区网关（flm，免登录）",
		"OpenAI": "OpenAI",
		"Google Gemini (OpenAI-compatible endpoint)": "Google Gemini（OpenAI 兼容端点）",
		"Mistral AI": "Mistral AI",
		"豆包 Doubao (Volcengine Ark)": "豆包 Doubao（火山方舟）",
		"智谱 GLM (Z.ai / BigModel)": "智谱 GLM（BigModel）",
		"通义千问 Qwen (DashScope)": "通义千问 Qwen（DashScope）",
		"Custom OpenAI-compatible endpoint": "自定义 OpenAI 兼容端点",
		"How AI Panel works": "AI 面板工作方式",
		"AI API key": "AI API Key",
		"Model": "模型",
		"Base URL (optional override)": "Base URL（可选覆盖）",
		"Left click prompt (Explain)": "左键 Prompt（名词解释）",
		"Right click prompt (Summarize)": "右键 Prompt（总结）",
		"Middle click prompt (AI Translate)": "中键 Prompt（AI 翻译）",
		"Selected provider notes": "当前服务商说明",
		"Translation engine": "翻译引擎",
		"Google Translate": "Google 翻译",
		"Microsoft Bing Translator": "微软 Bing 翻译",
		"DeepL (API key required)": "DeepL（需要 API Key）",
		"MyMemory": "MyMemory",
		"Target language": "目标语言",
		"Chinese (Simplified)": "中文（简体）",
		"Chinese (Traditional)": "中文（繁体）",
		"English": "英语",
		"Japanese": "日语",
		"Korean": "韩语",
		"French": "法语",
		"German": "德语",
		"Spanish": "西班牙语",
		"Russian": "俄语",
		"Portuguese": "葡萄牙语",
		"Italian": "意大利语",
		"Arabic": "阿拉伯语",
		"DeepL API key": "DeepL API 密钥",
		"DeepL API Key": "DeepL API 密钥",
		"Unlock selection and copying on restricted sites (experimental)": "在限制网站解锁选中与复制（实验性）",
		"Save": "保存",
		"Cancel": "取消",

		// settings descriptions (plain-text nodes)
		"Defines the origin of automatic search engine icons when you add a new engine. Change this option if you have privacy concerns or would prefer to add all icons yourself.": "定义添加新引擎时自动获取图标的来源。如果你在意隐私或希望全部填写图标，可以修改此项。",
		"When to open the popup.": "何时弹出搜索弹窗。",
		"Adds a margin in pixels so you can middle-click near the selection as well as on it.": "以像素为单位增加边距，让你在选区附近（而不只是选区上）按鼠标中键也能触发。",
		"In \"Auto\" opening behaviour, only shows popup if you have at least this number of characters selected (discarding surrounding spaces). Setting to 0 always shows.": "在“自动”弹出方式下，选中的字符数至少达到该值才显示弹窗（不计首尾空格）。设为 0 表示总是显示。",
		"In \"Auto\" opening behaviour, only shows popup if you have a maximum of this number of characters selected (discarding surrounding spaces). Setting to 0 always shows.": "在“自动”弹出方式下，选中的字符数不超过该值才显示弹窗（不计首尾空格）。设为 0 表示不限制。",
		"Number of milliseconds to delay the popup when selecting text. It can avoid wrong clicks if you usually triple click to select paragraphs.": "选中文本后延迟弹出弹窗的毫秒数。如果你习惯三击选中整段文字，可以借此避免误触。",
		"Where the popup should appear after selecting text.": "选中文本后弹窗出现的位置。",
		"What to do when searching via shortcut. Also applies when selecting the engine with the TAB key.": "通过快捷键搜索时的打开方式，使用 Tab 键选择引擎时同样适用。",
		"Show the popup when text is selected with the mouse on an editable text field, such as a login form, a search bar, or an email composing window. NOTE: \"Shortcut to open popup\" ignores this option and always works on editable fields.": "在可编辑文本框（如登录表单、搜索框、写邮件窗口）中用鼠标选中文本时也弹出弹窗。注意：“打开弹窗的快捷键”不受此项限制，在可编辑区域始终有效。",
		"Hides the popup when the page moves.": "页面滚动或移动时隐藏弹窗。",
		"Hides the popup when the right mouse button is pressed outside of the popup. NOTE: Left or middle clicks always hide it regardless.": "在弹窗外部按鼠标右键时隐藏弹窗。注意：左键或中键点击弹窗外部始终会隐藏弹窗。",
		"Hides the popup when a search engine is clicked. This also applies when using shortcuts.": "点击搜索引擎时隐藏弹窗，使用快捷键时同样适用。",
		"Duration of popup animation, in milliseconds. Use 0 to make the popup show instantly.": "弹窗动画时长（毫秒）。设为 0 则立即显示，无动画。",
		"Easing curve used by the popup entrance animation. The built-in ease-out curves are from easings.net. \"Ease out quint\" is the default.": "弹窗出现动画使用的缓动曲线。内置的 ease-out 曲线来自 easings.net，默认是 Ease out quint。",
		"Any CSS timing function: cubic-bezier(...), steps(...), linear(...) or keywords such as ease-out. Invalid values fall back to cubic-bezier(0.22, 1, 0.36, 1).": "任意 CSS 时间函数：cubic-bezier(...)、steps(...)、linear(...) 或 ease-out 等关键字。无效值会回退为 cubic-bezier(0.22, 1, 0.36, 1)。",
		"Maximum time (in seconds) the popup stays on screen before it closes itself, even when triggered on pages that try to block selection/copy changes. Use 0 for no limit. Default: 30 seconds.": "弹窗在自动关闭前最多停留的秒数，即使在试图阻止选区/复制变更的页面上触发也遵守。设为 0 表示不限制。默认 30 秒。",
		"Automatically copy selected text to clipboard when popup opens.": "弹窗打开时自动将选中文本复制到剪贴板。",
		"Uses the dark theme on this options page. This is the same switch as the 🌓 button in the top-right corner.": "在此设置页使用深色主题，与右上角 🌓 按钮是同一个开关。",
		"Shows a drop shadow behind the popup. Turn off for a flat look without any shadow.": "在弹窗后方显示投影。关闭后为无阴影的扁平风格。",
		"When enabled, hover/active tint, focus ring and text caret use the page's declared theme color (meta name=\"theme-color\", respecting its media query, or msapplication-TileColor). Pages without a theme color fall back to the highlight color below.": "启用后，悬停/激活色、焦点环和文本光标会使用页面声明的主题色（meta name=\"theme-color\"，遵循其媒体查询，或 msapplication-TileColor）。页面没有主题色时回退到下方的高亮色。",
		"Shows a text box with the current text selection in the popup. Useful to make edits to the text before searching with one of the engines.": "在弹窗中显示包含当前选中文本的输入框，便于在搜索前先编辑内容。",
		"Location of the text field in the popup, above or below the search engines.": "输入框在弹窗中的位置：搜索引擎上方或下方。",
		"Places all search engines in a single row, instead of a grid.": "将所有搜索引擎排成一行，而不是网格。",
		"Max number of search engines per row in grid display.": "网格显示时每行最多的搜索引擎数量。",
		"Specifies how to align icons when a row is not full in grid display.": "网格显示时，若某行未填满，图标的对齐方式。",
		"Search engine icon size in pixels.": "搜索引擎图标大小（像素）。",
		"Separator icon width as a percentage of icon size.": "分隔符宽度占图标大小的百分比。",
		"Search engine icon horizontal padding (left and right) in pixels.": "搜索引擎图标水平内边距（左右，像素）。",
		"Search engine icon vertical padding (top and bottom) in pixels.": "搜索引擎图标垂直内边距（上下，像素）。",
		"What happens to hovered search engine icons.": "鼠标悬停在搜索引擎图标上时的效果。",
		"Icon border radius in pixels. Makes icons more or less round. NOTE: this will likely be unnoticeable on icons without a background.": "图标圆角（像素），数值越大越圆。注意：没有背景色的图标上通常看不出变化。",
		"Color for the popup background. Supports transparency using #rrggbbaa.": "弹窗背景色，支持 #rrggbbaa 透明色。",
		"Color for the popup highlight. Supports transparency using #rrggbbaa.": "弹窗高亮色，支持 #rrggbbaa 透明色。",
		"Popup left/right padding, in pixels.": "弹窗左右内边距（像素）。",
		"Popup top/bottom padding, in pixels.": "弹窗上下内边距（像素）。",
		"Popup horizontal offset from the default position, in pixels (positive values move right).": "弹窗相对默认位置的水平偏移（像素，正值向右）。",
		"Popup vertical offset from the default position, in pixels (positive values move up).": "弹窗相对默认位置的垂直偏移（像素，正值向上）。",
		"Popup border radius in pixels. Makes popup more or less round.": "弹窗圆角（像素），数值越大越圆。",
		"Enables a \"Search for...\" context menu with your search engines. Appears when you right click the page while having text selected.": "启用包含搜索引擎的“搜索……”右键菜单，在选中文本后右键点击页面时出现。",
		"Provider used by the built-in \"Search Panel\" icon. Results are fetched directly by the extension and shown as styled cards inside the current page, without loading the full search page or opening a new tab. If a provider blocks automated requests or changes its markup, use \"Open full results\" in the panel.": "内置“搜索面板”图标使用的搜索服务商。结果由扩展直接获取并以卡片样式显示在当前页面内，无需加载完整搜索页或打开新标签页。若服务商拦截自动请求或更改页面结构，请使用面板中的“打开完整结果”。",
		"Maximum number of results to fetch and display (1 to 20).": "每次获取并显示的最大结果数（1 到 20）。",
		"Choose a free no-login community gateway for instant use, or an official brand API with your own key. Free gateways are public shared services: they may be rate-limited, change models or go offline, and the brand of the underlying model is not always guaranteed. The official APIs of Gemini, Mistral, 豆包, GLM and Qwen all require registering for an API key — their anonymous interfaces are not public. Immersive Translate's no-login GLM relies on its own partnership proxy and shared quota, which third-party extensions cannot reuse.": "可选择开箱即用的免费免登录社区网关，或填写自己的 Key 使用品牌官方 API。免费网关是公共共享服务，可能被限速、更换模型或下线，且不保证底层模型品牌。Gemini、Mistral、豆包、GLM、Qwen 的官方 API 都需要注册获取 API Key，不存在公开的匿名接口。沉浸式翻译的免登录 GLM 依赖其自有合作代理与共享额度，第三方扩展无法复用。",
		"Used only for official APIs or a custom endpoint. The key is stored locally in the extension settings and sent only to the base URL shown below.": "仅用于官方 API 或自定义端点。密钥仅保存在扩展本地设置中，并且只会发送到下方显示的 Base URL。",
		"Prompt used to summarize the selection when the AI Panel icon is right-clicked. Same placeholder rules as above.": "右键点击 AI 面板图标时用于总结选中内容的 Prompt，占位符规则同上。",
		"Prompt used to translate the selection when the AI Panel icon is middle-clicked. Same placeholder rules as above.": "中键点击 AI 面板图标时用于翻译选中内容的 Prompt，占位符规则同上。",
		"Engine used by the built-in \"Translate Panel\" icon. These are the same kind of engines commonly offered by Immersive Translate: Google, Microsoft/Bing, DeepL and MyMemory. The translation is fetched by the extension and expanded directly inside the page.": "内置“翻译面板”图标使用的翻译引擎，与沉浸式翻译常用的引擎类型相同：Google、微软 Bing、DeepL 和 MyMemory。译文由扩展获取并直接在当前页面内展开。",
		"Language to translate the selected text into. The source language is detected automatically.": "将选中文本翻译成的目标语言，源语言会自动检测。",
		"Leave empty for the provider default": "留空则使用服务商默认值",
		"Model name": "模型名称",
		"Paste your API key": "粘贴你的 API Key",
		"Optional API key": "API Key（可选）",
		"No extra options.": "无额外选项。",
		"[Browser] Engine imported from the browser.": "[浏览器] 从浏览器导入的引擎。",
		"[Unsupported in Chrome] Firefox browser-managed engine. Preserved for export; use a URL engine instead.": "[Chrome 不支持] 由 Firefox 管理的浏览器引擎。仅为导出保留；请改用 URL 引擎。",
		"Click to edit this group": "点击编辑此分组",

		// built-in icon descriptions ([SP] prefix)
		"[SP] Copy the selection to the clipboard as rich text.": "[SP] 将选中内容以富文本形式复制到剪贴板。",
		"[SP] Open the selection as a link.": "[SP] 将选中内容作为链接打开。",
		"[SP] Show search results inside the current page.": "[SP] 在当前页内显示搜索结果。",
		"[SP] Translate the selection inside the current page.": "[SP] 在当前页内翻译选中内容。",
		"[SP] Ask the configured AI model about the selection in the current page.": "[SP] 在当前页内向配置的 AI 模型提问。",
		"[SP] Open all enabled search engines at once. Can be configured in Actions & animation.": "[SP] 同时打开所有已启用的搜索引擎。可在操作与动画中设置。",
		"[SP] Separator.": "[SP] 分隔符。",

		// AI provider notes
		"No login or API key. Free.ai aliases such as qwen7b route to an anonymous Qwen model with a small daily token quota.": "无需登录或 API Key。free.ai 的 qwen7b 等别名会路由到匿名 Qwen 模型，每日 token 额度较小。",
		"No login or API key. Kilo auto-routes to whichever community free model is available, so the underlying brand is not guaranteed.": "无需登录或 API Key。Kilo 会自动路由到当前可用的社区免费模型，因此不保证底层模型品牌。",
		"No login or API key. Anonymous access currently exposes the openai-fast model and can be rate-limited.": "无需登录或 API Key。匿名访问目前提供 openai-fast 模型，可能被限速。",
		"No login; uses the public anonymous token. A community-run gateway with modest rate limits.": "无需登录，使用公开匿名 token。这是社区运行的网关，速率限制较严格。",
		"OpenAI official API. Paste your OpenAI API key.": "OpenAI 官方 API，请填写你的 OpenAI API Key。",
		"Google Gemini official API key. Uses Google's OpenAI-compatible endpoint.": "Google Gemini 官方 API Key，使用 Google 提供的 OpenAI 兼容端点。",
		"Mistral official API. Paste your Mistral API key.": "Mistral 官方 API，请填写你的 Mistral API Key。",
		"Volcengine Ark API key. The model can be a model name or your Ark endpoint ID.": "火山方舟 API Key。模型可填写模型名称或你的方舟推理接入点 ID。",
		"Zhipu BigModel API key. Free models such as glm-4-flash are available after registering a key.": "智谱 BigModel API Key。注册并获取 Key 后可使用 glm-4-flash 等免费模型。",
		"Alibaba Cloud DashScope API key. Uses the OpenAI-compatible mode.": "阿里云百炼 DashScope API Key，使用 OpenAI 兼容模式。",
		"Any OpenAI-compatible /chat/completions endpoint. Fill in the Base URL (for example https://host/v1) and model; API key is optional.": "任意 OpenAI 兼容的 /chat/completions 端点。填写 Base URL（如 https://host/v1）和模型，API Key 可选。",

		// AI panel runtime
		"One-shot answer: no context is kept. Every click sends only the current selection and your prompt.": "即用即走：不保留上下文。每次点击只发送当前选中内容和你的 Prompt。",
		"All prompts": "全部 Prompt",
		"No enabled search engines": "没有已启用的搜索引擎",
		"Selected text": "选中内容",
		"Answer": "回答",
		"Copy": "复制",
		"Copied": "已复制",
		"Explain": "名词解释",
		"Summarize": "总结",
		"Translate": "翻译",
		"Couldn’t get an answer": "无法获取回答",
		"No answer returned": "未返回回答",
		"The AI provider returned an empty result. Try another provider or model in settings.": "AI 服务商返回了空结果。请在设置中尝试其他服务商或模型。",

		// results panel runtime
		"Snapopup Search results": "闪弹快搜搜索结果",
		"Close (Esc)": "关闭（Esc）",
		"Close": "关闭",
		"Open full results ↗": "打开完整结果 ↗",
		"↑↓ select · Enter open · Esc close": "↑↓ 选择 · Enter 打开 · Esc 关闭",
		"Couldn’t load results": "无法加载搜索结果",
		"No results found": "未找到结果",
		"The search engine returned nothing this time. Try opening the full results page.": "搜索引擎这次没有返回任何结果，可以尝试打开完整结果页面。",

		// translate panel runtime
		"Original": "原文",
		"Translation": "译文",
		"Couldn’t translate": "翻译失败",
		"No translation returned": "未返回译文",
		"The translation engine returned an empty result. Try another provider in settings.": "翻译引擎返回了空结果。请在设置中尝试其他翻译服务。",
		"Open in provider ↗": "在服务商页面打开 ↗",
		"Esc close": "Esc 关闭",
	};

	export function isZh(): boolean
	{
		try {
			let language = "";
			if (typeof browser !== "undefined" && browser.i18n && typeof browser.i18n.getUILanguage === "function") {
				language = browser.i18n.getUILanguage() || "";
			}
			if (!language && typeof navigator !== "undefined") language = navigator.language || "";
			return /^zh/i.test(language);
		} catch (e) {
			return false;
		}
	}

	export function t(text: string): string
	{
		if (!text || !isZh()) return text;
		return Object.prototype.hasOwnProperty.call(zh, text) ? zh[text] : text;
	}

	export function translateTextNodeValue(raw: string): string
	{
		const match = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
		if (!match) return raw;
		let key = match[2];
		if (!key) return raw;
		if (!Object.prototype.hasOwnProperty.call(zh, key)) {
			const collapsed = key.replace(/\s+/g, " ");
			if (collapsed !== key && Object.prototype.hasOwnProperty.call(zh, collapsed)) key = collapsed;
			else return raw;
		}
		return match[1] + zh[key] + match[3];
	}

	const translatedAttributes = ["title", "placeholder", "aria-label", "alt"];

	function translateElement(element: Element): void
	{
		const tag = element.tagName ? element.tagName.toLowerCase() : "";
		if (tag === "script" || tag === "style" || tag === "code" || tag === "pre") return;
		for (const attribute of translatedAttributes) {
			const value = element.getAttribute(attribute);
			if (value && Object.prototype.hasOwnProperty.call(zh, value)) {
				element.setAttribute(attribute, zh[value]);
			}
		}
		if (tag === "input") {
			const type = (element.getAttribute("type") || "").toLowerCase();
			if (type === "button" || type === "submit" || type === "reset") {
				const value = (element as HTMLInputElement).value;
				if (value && Object.prototype.hasOwnProperty.call(zh, value)) (element as HTMLInputElement).value = zh[value];
			}
		}
		if (tag === "optgroup") {
			const label = element.getAttribute("label");
			if (label && Object.prototype.hasOwnProperty.call(zh, label)) element.setAttribute("label", zh[label]);
		}
	}

	export function translateDocument(root: ParentNode): void
	{
		if (!root || !isZh()) return;
		if (typeof document !== "undefined" && document.title && Object.prototype.hasOwnProperty.call(zh, document.title)) {
			document.title = zh[document.title];
		}
		const start: Node = (root as Document).body || (root as any) as Node;
		if (!start) return;
		const walk = (node: Node): void => {
			if (node.nodeType === 3) {
				const translated = translateTextNodeValue(node.nodeValue || "");
				if (translated !== node.nodeValue) node.nodeValue = translated;
				return;
			}
			if (node.nodeType !== 1) return;
			const element = node as Element;
			if (element.id === "storage-size" || element.classList.contains("engine-in-group-name")) return;
			translateElement(element);
			const zhHtml = element.getAttribute("data-i18n-zh");
			if (zhHtml && isZh()) {
				element.innerHTML = zhHtml;
				element.removeAttribute("data-i18n-zh");
				return;
			}
			for (let child = element.firstChild; child; child = child.nextSibling) walk(child);
		};
		walk(start);
	}

	let observer: MutationObserver = null;

	export function autoTranslate(root: Node): void
	{
		if (!root || !isZh()) return;
		translateDocument(root as any);
		if (observer || typeof MutationObserver === "undefined") return;
		observer = new MutationObserver(mutations => {
			for (const mutation of mutations) {
				if (mutation.type === "characterData") {
					const translated = translateTextNodeValue(mutation.target.nodeValue || "");
					if (translated !== mutation.target.nodeValue) mutation.target.nodeValue = translated;
				} else if (mutation.type === "attributes" && mutation.target.nodeType === 1) {
					translateElement(mutation.target as Element);
				} else if (mutation.type === "childList") {
					for (const added of Array.from(mutation.addedNodes)) {
						if ((added.nodeType === 1 || added.nodeType === 3) && added.parentNode) translateDocument(added.parentNode as any);
					}
				}
			}
		});
		observer.observe(document.body || root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: translatedAttributes.concat(["label"]) });
	}
}
