# 闪弹快搜（Snapopup Search）4.0.1 交接文档

> 本文档面向后续合并多个 Firefox 体验优化的开发者与 statesman 协调 agent。  
> 文档描述的是当前源码与构建产物的真实状态，**不是需求提案**。合并新功能时，请以本文档中的设计约束、生命周期、术语和注意事项为统一基线；新增或修改文档时请沿用同一套术语和风格。

---

## 1. 项目定位与当前基线

- **产品名**：闪弹快搜（英文：Snapopup Search）
- **形态**：Firefox MV2 与 Chrome MV3 共用 TypeScript 源码的浏览器扩展，不是独立用户脚本。
- **当前版本**：`4.0.1`（`src/manifest.json` 与 `package.json` 同步；最近一次仅修正文案空格，未升版本）。
- **Firefox 扩展 ID**：`snapopup-search@snapopup.dev`
- **最低版本**：Firefox 128（MV2），Chrome/Chromium 116（MV3）
- **发布状态**：尚未上架 AMO / Chrome Web Store。
- **来源关系**：基于 haukist 的 Snappy Selection Search fork（其本身基于 Daniel Lobo 的 Swift Selection Search），MIT 许可，是独立扩展，不隶属于上游。
- **核心能力一句话**：划词后在玻璃弹窗中快速搜索；提供页内搜索、页内翻译与页内 AI 对话面板；支持多引擎/长按多搜、图片搜索、快捷键、右键菜单、一致剪贴板复制，以及完整的 Material 3 设置页。
- **仓库状态**：工作目录没有 Git 仓库；源码在 `snapopup-search/src`，构建产物在 `snapopup-search/dist`（不要手改 `dist`）。

### 最近一次基线变更（必须保持）

- 扩展简介中的中文文案为：`通过弹窗快速搜索：现代玻璃弹窗、页内搜索/页内翻译/页内AI对话，还可自定义你喜爱的搜索引擎！`
- 注意：**“页内AI对话”没有空格**，不要写成“页内AI 对话”。
- 文案修改同步位置：`src/i18n.ts`、`src/_locales/zh_CN/messages.json`、`README.md`；英文为 `Quick search via popup: a modern glass popup, in-page search, in-page translation and in-page AI chat, plus custom favourite search engines!`

### 4.0.1 已包含的关键主题

1. 9 项 beta3.5 安全/稳定性审计修复（见第 8 节）。
2. 设置页 Material 3 Expressive 风格、顶部保存成功 Toast（“已保存！”，1.5 秒后消失，失败可重试）。
3. 搜索引擎表格排版统一：表格内所有可见文本元素计算字号统一为 14px、`line-height` 统一为 24px；列宽 `Popup` 56px、`Context menu` 68px。
4. 打包文件名直接使用版本号：`snapopup-search-firefox-4.0.1.zip`、`snapopup-search-chrome-4.0.1.zip`（不再追加 beta 后缀）。
5. 版本规则：每完成一轮代码修复/更新同步更新版本号（例如 4.0.1 → 4.0.2）；如果用户明确要求仅改文案/不升版本，则保持版本号。

---

## 2. 术语表（统一口径）

后续所有 README、设置页文案、注释、提交说明和协调文档都应优先使用以下术语。

| 中文 | 英文 / 代码标识 | 含义与边界 |
|---|---|---|
| 闪弹快搜 | Snapopup Search | 产品名；中文宣传名，代码与管理页面使用英文名。 |
| 弹窗 | popup / `SSSPopup` | 划词后在页面内出现的玻璃搜索弹窗，不是浏览器工具栏 popup。 |
| 弹窗动作与动画 | Actions & animation | 原“Popup/icons behaviour”，设置导航改名；包含弹窗触发、图标点击、长按、多搜等。 |
| 外观 | Appearance | 原“Popup/icons look”，设置导航改名；包含视觉样式、模糊、边框、颜色、动画缓动、暗色模式等。 |
| 搜索引擎 | search engine | 广义项，包含自定义 URL 引擎、浏览器搜索 API 引擎、SSS 内置动作、分组、图片搜索、AI 引擎。 |
| 内置动作 | SSS action icon / built-in action | `SearchEngine_SSS` 一类：复制、打开链接、Search Panel、Translate Panel、AI Panel、Multi-engine search、Separator 等。 |
| 分组 | Group / `SearchEngine_Group` | 弹窗内显示为可展开菜单的引擎组；分组菜单包含被单独禁用的子引擎。 |
| 图片搜索 | Image search | 针对选中图片或图片 URL 的顶部独立行，模板占位符为 `{imageUrl}`，不是 `%s`。 |
| 搜索面板 | Search Panel (SP) / `results-panel` | 页内搜索结果面板；内部代码/历史名仍为 `results-panel`、`ResultsPanel`。 |
| 翻译面板 | Translate Panel (TP) / `translate-panel` | 页内翻译结果面板。 |
| AI 面板 | AI Panel (AP) / `ai-panel` | 页内一次性 AI 回答面板，无多轮上下文。 |
| 页内搜索 / 页内翻译 / 页内AI对话 | Search Panel / Translate Panel / AI Panel | 用户文案统一写“页内搜索”“页内翻译”“页内AI对话”。 |
| 长按多搜 | long-press multi-search | 按住图标触发多引擎搜索；默认开启，默认时长 1.5 秒，可调 0.3–10 秒。 |
| 多引擎搜索动作 | Multi-engine search action | 独立内置动作图标，单击即可按已启用引擎同时搜索。 |
| 双按快捷键 | double-tap shortcut | 同一按键 350ms 内按两次触发；可写 `G`（单键）或 `GG`（双按）。 |
| 激活设置 | ActivationSettings | 发送给内容脚本的最小触发配置，决定监听器与自动弹窗行为。 |
| 内容脚本设置 | ContentScriptSettings | 发送给内容脚本的白名单设置，**不含** API Key、Provider Profile、Base URL 等敏感字段。 |
| 服务商配置 | `aiProviderProfiles` | 按 providerId 隔离保存 `{apiKey, model, baseUrl}` 的结构。 |
| 免费服务商 | free provider | 永不接收用户保存的密钥；请求时 `apiKey` 强制为空（free-flm 的匿名 token 由后端逻辑单独提供）。 |
| 离屏文档 | offscreen document | Chrome MV3 中承担剪贴板写入与搜索 HTML 解析的隐藏页面；Firefox 不需要。 |
| 后台页 / Service Worker | background page / `chrome-worker.js` | Firefox MV2 用后台页；Chrome MV3 用 service worker，可通过 `importScripts` 共享脚本。 |
| 内容脚本 | content script / `page-script.ts` | 注入网页的脚本，负责选择监听、弹窗与三个页内面板；Chrome 会打包成 `entry.js`。 |
| 文档令牌 | `documentToken` | 内容脚本实例唯一 ID，用于拒绝旧文档的面板消息。 |
| 请求序号 | `requestId` | 后台递增的面板请求序号，用于丢弃过期响应。 |
| 预热 | prewarm | 页面空闲时在顶层 frame 预先创建隐藏 Search Panel host 并加载样式；未使用会在 30 秒后自动销毁。 |
| 关闭事件 | `sss-panel-closed` | 面板被用户关闭时派发的 window CustomEvent，page-script 据此取消后台请求。 |
| 结果缓存 | Search result cache | 后台内存缓存，最多 32 条、60 秒，按 provider/查询/数量键隔离；失败不缓存。 |
| 影子宿主 | shadow host | 面板挂载到 `document.documentElement` 的自定义元素，内部使用 shadow DOM。 |
| CSSOM 注入 | CSSOM injection | 通过空扩展样式表 + `insertRule` 填充规则，避免改写页面 CSP。 |
| 保存 Toast | save toast / `.save-toast` | 设置页顶部居中的 M3 提示条，成功显示“已保存！”1.5 秒后消失，失败保留并可重试。 |
| 迁移标记 | migration marker | 形如 `betaXX...Migrated`/`betaXX...Added` 的布尔字段，保证一次性默认值迁移不覆盖用户后续选择。 |
| 运行时词典 | runtime dictionary | `src/i18n.ts` 中的轻量中英文映射，用于动态文案；静态 manifest/扩展名走 `_locales`。 |
| 页面文案页 | welcome / intro page | `src/res/msg-pages/sss-intro.html` + `sss-intro.js`，中文按浏览器 UI 语言切换。 |
| 打包产物 | package / ZIP | `dist/snapopup-search-<browser>-<version>.zip`，根目录直接是 `manifest.json`。 |

---

## 3. 设计风格与统一约定

### 3.1 设置页：Material 3 Expressive

- 样式来源：`@kyralabs/m3e-tokens`、`@kyralabs/m3e-css`，主题种子色为品牌紫 `#7E3FF1`，主题文件 `src/settings/m3e-theme.css`。
- `src/settings/m3e.css` 使用三层 CSS Cascade Layer：
  1. `legacy`：`settings.html` 内联的原始样式，最低优先级；
  2. `m3e`：第三方组件样式；
  3. `page`：当前设置页版式，覆盖前两层。
- 版式：顶部 sticky app bar（64px）+ 左侧 drawer 导航（窄屏变图标栏/横向 chips）+ 右侧内容区；最大宽度 1320px，内容区 960px。
- 组件语言：圆角卡片式设置行、pill 导航、M3 开关、文本输入、focus ring、状态层；Google Sans Flex 字体随包分发。
- 暗色模式：`toggleDarkMode` 绑定 `useDarkModeInOptionsPage`，顶部按钮与设置项状态一致。
- 保存反馈：顶部固定居中 `.save-toast`，使用 M3 inverse-surface/on-surface 语义色，带图标；成功自动收起，失败为 error 样式并附带 Retry 按钮。
- 响应式断点：`1023px` 将导航变为图标栏，`639px` 将导航变为横向滚动 chips。

### 3.2 搜索引擎表格排版（硬约束）

- `#engines-table` 内所有可见文本必须保持统一计算样式：**字号 14px、`line-height: 24px`**。
- 表头、输入框、下拉框、不可编辑字段、拖拽手柄、帮助徽标都必须继承该字号/行高；帮助徽标允许通过 `transform: scale()` 做视觉缩小，但不要重新引入不同的 `font-size` 或 `line-height`。
- 列宽 token：`--sss-engine-popup-cell: 56px`、`--sss-engine-menu-cell: 68px`；`Search URL` 仍为最宽列（60%）。
- 不要用 `!important` 与旧 `legacy` 层对抗：层叠顺序中旧层的 `!important` 会反向取得优势；应修改旧规则或让 `page` 层正常覆盖。
- Chrome 集成测试已加入断言：`#engines-table` 字体变体必须严格等于 `['14px|24px']`。

### 3.3 弹窗视觉

- 三种视觉样式：`m3-glass`（默认 Material 3 + Glass）、`m3`（实心 M3）、`glass`（Classic + Glass）；旧值会迁移：`expressive → m3-glass`、`classic → glass`。
- 品牌紫 `#7E3FF1` 为默认高亮/边框/设置强调色；透明度支持 `#rrggbbaa`。
- 玻璃模糊默认 24，范围 0–64px；边框宽度 0–20px（0 关闭），默认跟随页面主题色可选。
- 图标 hover 使用居中的 1.2× 高亮层，不缩放或拉伸容器。
- 动画支持 easings.net 曲线、M3 emphasized、linear、自定义 cubic-bezier；尊重 `prefers-reduced-motion`。
- 弹窗最大存活默认 30 秒，0 表示不限。
- 弹窗、下拉菜单和两个页内面板共享暗色模式设置（Auto / Off / On）。

### 3.4 页内面板视觉与隔离

- Search / Translate / AI 面板使用 Shadow DOM，挂载在自定义 shadow host 上。
- 样式通过空扩展样式表（`results-panel.css` 等）加载后经 CSSOM `insertRule` 注入，适配严格 `style-src` CSP。
- 面板 host 隐藏时保持 attached，避免重复加载 shadow 样式导致崩溃；停用/关闭功能时才 `dispose()` 移除。
- 中文与英文文案成对同步；本项目是面向所有用户的国际化扩展，不设“中文优先/中文为主”的定位；错误信息要可行动（网络、Key、Base URL、超时等）。

### 3.5 文案与本地化风格

- 英文是源 key 与默认回退语言，中文（`zh_CN`）为完整对等翻译，两者地位对等；中文文案中英文产品词之间遵循现有习惯，但专用短语“页内AI对话”不要加空格。
- Manifest 名称、描述、命令走 `_locales/en` 与 `_locales/zh_CN`；动态 UI 走 `I18n.t()`。
- 欢迎页/致谢页单独由 `sss-intro.js` 按浏览器 UI 语言在中英文之间整体切换。
- 中英文要成对修改，避免只改一边；设置项改名时必须同步更新导航、章节标题、右键菜单说明、Quick setup 交叉引用和运行时词典。

---

## 4. 源码结构与构建架构

```text
snapopup-search/
├─ src/
│  ├─ manifest.json                 Firefox MV2 源 manifest，构建时改写为 Chrome MV3
│  ├─ swift-selection-search.ts     后台主体：设置、迁移、右键、消息、面板调度、AI 调度
│  ├─ swift-selection-search.html   Firefox 后台页脚本加载顺序
│  ├─ browser-compat.ts             跨浏览器版本、注入、离屏任务串行队列
│  ├─ network.ts                    统一 fetchText（超时/取消/2MB 上限/正文限流）
│  ├─ search-results.ts             搜索提供方解析、抓取、缓存、Chrome 离屏解析
│  ├─ translate.ts                  翻译提供方适配（Google/Bing/DeepL/MyMemory）
│  ├─ ai.ts                         AI Provider、请求、Prompt、Base URL 校验
│  ├─ offscreen.ts / offscreen.html Chrome MV3 离屏任务
│  ├─ settings/                     settings.ts / settings.html / m3e.css / m3e-theme.css
│  ├─ content-scripts/
│  │  ├─ page-script.ts             内容脚本激活、选择监听、弹窗创建、消息与面板分发
│  │  ├─ results-panel.ts           Search Panel
│  │  ├─ translate-panel.ts         Translate Panel
│  │  ├─ ai-panel.ts                AI Panel
│  │  ├─ popup.css                  弹窗 CSSOM 源
│  │  ├─ *-panel.css                面板 CSSOM 源
│  │  ├─ selectionchange.ts         受信任选择变更事件
│  │  └─ clipboard-writer.ts        受限站点复制解锁与写入
│  ├─ i18n.ts                       运行时中英文词典
│  ├─ res/                          默认图标、欢迎页、内置动作 SVG
│  └─ _locales/                     manifest/静态文案本地化
├─ scripts/build.mjs                TS 编译 + 复制 + m3e CSS 打包 + Chrome 改写 + ZIP
├─ tests/
│  ├─ background.test.mjs           后台 VM 单测 + 真实 DOM/Playwright 测试
│  ├─ chrome-integration.mjs        加载最终 ZIP 的 Chrome/Edge 集成测试
│  ├─ firefox-integration.py        Firefox 实际浏览器集成测试
│  └─ security-firefox.py           Firefox 安全 harness（历史脚本，见注意）
├─ README.md                        版本路线与构建说明
└─ dist/                            构建产物（不要手改）
```

### 4.1 共享全局命名空间与加载顺序

- 源码是 TypeScript 编译出的经典脚本，无 ES Module；共享对象挂在全局 `SSS`、`SSS_Settings`、`ContentScript`、`PopupCreator`、`ResultsPanel`、`TranslatePanel`、`AiPanel`、`SearchResults`、`TranslateAPI`、`AIAPI`、`Network`、`BrowserCompat` 等。
- **加载顺序硬约束**：`network.js` 必须在 `search-results.js`、`translate.js`、`ai.js` 之前加载。
  - Firefox 后台页：`src/swift-selection-search.html`
  - Chrome worker：`scripts/build.mjs` 生成的 `chrome-worker.js` 的 `importScripts(...)`
  - 离屏页：`src/offscreen.html`
  - 单元测试 VM：`tests/background.test.mjs` 的脚本列表
  - Chrome 集成测试的 provider 解析页面脚本
- Chrome 内容脚本由构建脚本把 `browser-polyfill.js`、`i18n.js`、`selectionchange.js`、`clipboard-writer.js`、`results-panel.js`、`translate-panel.js`、`ai-panel.js`、`page-script.js` 串成 `content-scripts/entry.js`，并带 `__sssContentInstalled` 防重复注入。
- Firefox 内容脚本由 `BrowserCompat.inject` 按同样顺序逐个注入。

### 4.2 构建与产物

- 构建命令：`npm run build:firefox` / `npm run build:chrome`；打包：`npm run package:firefox` / `npm run package:chrome`。
- 构建脚本先执行 TypeScript 类型检查，再 emit 到 `dist/<browser>`，复制非 TS 资源，esbuild 打包设置页 `m3e.css` 与字体/License，最后按目标改写 manifest。
- Chrome 改写：MV3、`minimum_chrome_version: 116`、`background.service_worker: chrome-worker.js`、`host_permissions` 保留 `<all_urls>`、增加 `scripting` 与 `offscreen`、去掉 `search` 与 `downloads` 可选权限、删除 `applications`/`browser_specific_settings`/`browser_style`。
- Firefox 保留 MV2 与 `browser_specific_settings.gecko`，含 `data_collection_permissions.required: ["searchTerms", "websiteContent"]`；构建时移除 `offscreen.html` / `offscreen.js`。
- ZIP 命名直接取 manifest version，不带 beta 后缀：`dist/snapopup-search-<target>-<version>.zip`。

---

## 5. 生命周期

### 5.1 后台（Firefox 后台页 / Chrome Service Worker）

1. 顶层先同步注册事件监听器（消息、命令、右键菜单、tab/导航/启动监听），再开始异步 `initializeBackground()`，避免 worker 唤醒丢事件。
2. `ready` Promise 表示初始化完成；`waitForReady()` 会在首次失败后共享一次重试，所有消息与事件通过 `afterReady`/`waitForReady` 排队。
3. `initializeBackground` 读取 `browserVersion` 与 `browser.storage.local.get()`，进入 `onSettingsAcquired`。
4. `onSettingsAcquired(settings, changedKeys?)`：
   - 空设置回退 `defaultSettings` 并保存；
   - 仅首次加载执行 `runBackwardsCompatibilityUpdates(settings)`（按顺序执行一次性迁移，返回是否有改动）；
   - 重建 `uniqueIdToEngineDictionary`；
   - 生成 `sss.activationSettingsForContentScript`、`sss.settingsForContentScript`（白名单投影）和 `sss.blockedWebsitesCache`；
   - 首次/全量：`setup_ContextMenu()` + `setup_Popup()`；
   - 非首次按变更 key 分流：
     - `MENU_SETTING_KEYS` → 仅重建右键菜单；
     - `ACTIVATION_SETTING_KEYS` → `updateSettingsOnAllTabs()` 重新激活所有标签页；
     - `POPUP_SETTING_KEYS` → `updatePopupSettingsOnAllTabs()` 轻量发送 `updatePopupSettings`。
5. `browser.storage.onChanged`（仅 `local` 区域）收集 `changedKeys` 后链入 `ready`，重新读取设置并选择性应用。
6. `browser.webNavigation.onDOMContentLoaded` → 向 tab/所有 frame 注入内容脚本并按需激活；`onHistoryStateUpdated`/`onReferenceFragmentUpdated` 处理 SPA/锚点导航并重新检查屏蔽名单；`onBeforeNavigate` 取消该 frame 面板请求；`tabs.onRemoved` 取消整个 tab 的面板请求。
7. 右键菜单点击、命令快捷键、打开弹窗命令等均在 `afterReady` 后执行，使用当前设置与引擎字典。

### 5.2 设置页

1. 页面脚本加载后向后台发送 `getDataForSettingsPage` 获取 `DEBUG`、`browserVersion`、`sssIcons`、`defaultSettings`。
2. 并行等待 `storage.local.get()` 与 DOMContentLoaded；两者都完成后初始化 UI。
3. `updateUIWithSettings()` 填充设置、构建搜索引擎表格、图片搜索列表、长按多选列表等；构建动态行时可抓取并缩放缓存图标（`searchEnginesCache`）。
4. 用户修改控件 → `saveElementValueToSettings()` / `updateSetting()` → 更新本地 `settings` 与相关 UI（例如 `switchAiProvider` 会同步当前 flat 字段、profiles、Endpoint 预览）。
5. `saveSettings(obj)` 走 120ms 防抖队列 `flushPendingSettingsSave()`，等待 `storage.local.set(batch)`：
   - 成功：resolve waiters，页面顶部显示“已保存！”Toast，1.5 秒后移除 `.visible` 并隐藏；
   - 失败：`console.warn`，显示失败 Toast 和 Retry 按钮（常驻）；
   - `pagehide` 时 flush 待写入批次。
6. 导出、导入、同步、重置、导入浏览器引擎、添加/删除/拖拽排序引擎都在设置页完成；导出/同步经 `runActionOnDietSettings(..., includeSecrets)` 清洗。
7. AI Provider 切换：旧服务商当前字段写入旧 profile，加载目标 profile，免费服务商强制清空 key，更新输入框、密码框与请求目标预览。

### 5.3 内容脚本（page-script）

1. 注入后生成唯一 `DOCUMENT_ID`（`crypto.randomUUID()`，回退时间戳+随机数）。
2. 后台发送 `activate` → `activate(activationSettings, isPageBlocked)`：
   - 记录激活设置与屏蔽状态；
   - 按需启用受限选区复制解锁；
   - 仅在非屏蔽且对应行为开启时注册 mousemove/mouseenter、keydown、selectionchange、mousedown/mouseup 监听器；
   - 顶层 frame 且 `prewarmResultsPanel` 为真时在 idle 时调度 Search Panel 预热；屏蔽或关闭时取消预热并 `ResultsPanel.dispose()`。
3. 内容脚本消息：
   - `getPopupSettings`：返回白名单设置与图标；首次加载后 `ensureReady`；
   - `updatePopupSettings`：仅当已激活时更新本地 `settings` / `sssIcons`，不重建弹窗；
   - `engineClick` / `imageSearchClick`：构造 `EngineClickMessage` / `ImageSearchClickMessage`，带 `documentToken`；发送前按动作打开/搜索；
   - 面板消息：`showResultsPanel` / `showTranslatePanel` / `showAiPanel`，先过 `acceptPanelMessage()` 校验；
   - `cancelPanelRequest`：后台侧取消对应 tab/frame/documentToken 请求。
4. 面板消息校验规则：
   - 若 `msg.documentToken` 存在且不等于本脚本 `DOCUMENT_ID` → 丢弃；
   - 若 `msg.requestId` 为数字：`payload.loading === true` 时设为当前 `activePanelRequestId`；最终消息必须等于当前序号才展示，否则丢弃，展示后序号归零。
5. 用户关闭面板（关闭按钮、Escape、点击外部）→ 面板派发 `sss-panel-closed` → `onPanelClosed()` 发送 `cancelPanelRequest`，后台中止正在进行的网络请求。
6. 弹窗延迟自动显示：定时器记录 `activationGeneration`；触发时若 generation 改变、activationSettings 为空或页面被屏蔽则忽略；`deactivate()` 清理 `popupShowTimeout` 与 pending shortcut。
7. `deactivate()`：递增 generation、移除所有监听器、销毁 popup、取消预热、清理剪贴板解锁、隐藏并销毁三个面板、清空激活设置/设置缓存。

### 5.4 弹窗

- 展示触发：选词自动、Alt 键、中键选词、快捷键、右键菜单、popup 内动作、长按多搜等。
- 弹窗创建后使用 CSSOM 注入样式；支持 visual style、暗色模式、页面主题色适配、阴影、边框、玻璃模糊、动画缓动、最大存活定时器。
- 隐藏原因包括：页面滚动、右键、执行搜索、点击外部、Escape、最大存活到期；隐藏时取消动画与最大存活定时器。
- 分组左键/Enter 打开带动画的下拉菜单；嵌套分组 hover 120ms 或点击打开子菜单；靠近右边缘自动翻转；Escape 先关菜单再关弹窗。
- 长按进度环、长按触发后释放不执行普通点击。
- 快捷键：单键立即或在双按窗口后触发；`G` 与 `GG` 共存时单键等待 350ms 窗口；是否允许无弹窗快捷键由 `useEngineShortcutWithoutPopup` 控制。
- 合成事件不被信任；`selectionchange` 别名/可信鼠标键盘事件才触发动作。

### 5.5 三个页内面板（SP / TP / AP）

统一模式：

1. 内容脚本发 `engineClick`（带 `documentToken`），后台 `beginPanelRequest`：
   - key 为 `tabId:frameId`，全局递增 `requestId`；
   - 若同一 tab/frame 已有请求，先 abort 并替换；
   - 生成 `AbortController` 与 `ActivePanelRequest`。
2. 后台先发 loading 消息（带 `requestId`、`documentToken`；sendMessage 选项带 `documentId`，且 `allowInject: false`，禁止向新文档注入），再抓取/调用 Provider；每个 await 后校验 `isPanelRequestCurrent` 与 `signal.aborted`。
3. 最终消息再次校验请求仍为当前后才发送；`finally` 清理请求记录（若仍是当前）。
4. 抓取/翻译/AI/解析全部支持 `AbortSignal`；`Network.fetchText` 超时与取消覆盖正文读取，搜索/AI/翻译响应上限 2MB。
5. 面板展示：
   - `ResultsPanel`：顶部 query 栏、引擎徽标、结果卡片、键盘上下选择/Enter 打开、全量结果链接；Chrome 的 HTML 解析走离屏文档。
   - `TranslatePanel`：原文、加载骨架、译文/错误、复制按钮、打开提供方页面链接。
   - `AiPanel`：一次性回答、支持三按钮 Prompt 模式（Explain / Translate / Summarize）、安全 Markdown 渲染、复制；长按 AI Panel 并发跑三种 Prompt 分卡片展示。
6. 面板隐身：移除 document/window 监听器，动画结束后清空填充的文本/结果/链接；保留 shadow host 与样式表。
7. 面板 `dispose()`：清定时器、移除监听器、清空内容、从 DOM 移除 host；停用或关闭预热时调用。
8. `ResultsPanel.prewarm()` 仅顶层 frame：空闲时创建隐藏 host 并加载样式；30 秒内未被使用自动 `dispose()`；真正打开时会取消该回收定时器。
9. 缓存：SearchResults 在后台内存保留最多 32 条成功结果、60 秒；带 `signal` 的请求不复用/不写入 inflight 去重表；错误不缓存。

### 5.6 离屏文档生命周期（Chrome MV3）

- 所有离屏任务经 `BrowserCompat.runOffscreenTask<T>(createOptions, message)` 进入模块级 Promise 队列，同一时刻只存在/使用/关闭一个 offscreen document。
- 流程：等待前一个任务完成 → `chrome.runtime.getContexts` 检查是否已存在 → 不存在则 `createDocument` → `sendMessage({target:"offscreen", ...})` → `finally` 仅关闭本次自己创建的文档 → 返回响应。
- 剪贴板写入 `copyText` 与 DOM 解析 `parseSearchResults` 都使用该队列，禁止绕过队列直接创建文档。
- Firefox 使用后台页的 `DOMParser` 与原生剪贴板路径，不加载 offscreen 脚本。

### 5.7 网络与 Provider 生命周期

- `Network.fetchText(url, init, { timeoutMs, maxBytes, signal, timeoutMessage, tooLargeMessage })`：
  - 内部 AbortController + 计时器覆盖 fetch 与正文流式读取；
  - `response.body.getReader()` 流式累计字节，超限 `reader.cancel()` 并抛出指定错误；
  - 无 body 的 mock/旧环境回退 `response.text()` 并检查字节长度；
  - 外部 signal 取消抛 `AbortError`，超时抛 `timeoutMessage`。
- 搜索、翻译、AI 全部走该封装，不得重新写裸 `fetch` + 只包 headers 的超时。
- AI：
  - `resolveEndpoint(providerId, baseUrl)` 使用 `validateBaseUrl`：允许 `https:`；仅 `localhost`/`127.0.0.1`/`[::1]` 允许 `http:`；禁止 URL 中带用户名/密码；非法或缺失在自定义服务商时报错；
  - `getEffectiveEndpoint` 供设置页显示请求目标；
  - 免费服务商永远不发送保存的 Key；free-flm 的匿名 token 由提供方适配单独处理；
  - 请求 45 秒超时 + 2MB 上限 + 支持 signal。

---

## 6. 设置模型与安全边界

### 6.1 设置存储

- 主存储：`browser.storage.local` 中的一个扁平 `Settings` 对象；`Settings` 带索引签名 `[key:string]: any`，新增字段必须：
  1. 加进 `class Settings`；
  2. 加进 `defaultSettings`；
  3. 加进 `runBackwardsCompatibilityUpdates` 并注明首次出现版本；
  4. 如影响内容脚本触发前行为，加进 `ActivationSettings` / `getActivationSettingsForContentScript`；
  5. 如是内容脚本弹窗需要字段，加进 `CONTENT_SCRIPT_SETTING_KEYS`；
  6. 设置页 `settings.html` 建控件、`settings.ts` 的 `page` 对象与 `updateSetting` 接好；
  7. 如涉及菜单/激活/popup 独立生效，加入对应的 `MENU_SETTING_KEYS` / `ACTIVATION_SETTING_KEYS` / `POPUP_SETTING_KEYS`。
- 一次性迁移使用明确的版本标记字段（如 `beta33AiEnginesAdded`、`beta32...Migrated`）；迁移默认值后必须保留用户后续手动修改。
- 默认值修改不能直接覆盖老用户已存设置；必须通过迁移标记做一次。

### 6.2 密钥与内容脚本白名单

- 敏感字段：`aiApiKey`、`aiProviderProfiles`、`aiBaseUrl`（内部端点）、`translatePanelApiKey`、`includeSecretsInBackups` 等**不得**出现在 `getPopupSettings` 返回中。
- `CONTENT_SCRIPT_SETTING_KEYS` 是显式白名单；新增弹窗字段必须显式加入，禁止回到“浅拷贝全部设置”。
- `getPopupSettingsForContentScript` 还附加：
  - 启用的 `searchEngines`；
  - `groupChildEngines`（分组内被单独禁用的子引擎）；
  - `searchEnginesCache`（仅图标缓存）；
  - `sssIcons`。
- 导出/同步：
  - `runActionOnDietSettings(settings, onCleaned, includeSecrets=false)` 默认清洗密钥与 profiles；
  - 只有 `settings.includeSecretsInBackups === true` 才保留真实 Key，否则 `aiApiKey`/`translatePanelApiKey` 置空、profiles 只保留 `model`/`baseUrl` 且 `apiKey: ""`；
  - 导入后设置页重新触发迁移与 UI 更新。
- 密码输入：AI Key 与 DeepL Key 为 `type="password"`，包在 `.secret-field` 中，旁边 `.secret-toggle[data-secret-target]` 按钮切换显示并更新 `aria-pressed`。

### 6.3 AI Provider Profile 解析

- 读取优先级：`settings.aiProviderProfiles[activeProviderId]` → 回退旧扁平字段。
- 设置页写入时 `syncActiveAiProfile()` 把当前扁平字段写回 active profile 并随同保存；`switchAiProvider` 先存旧 provider 再载入新 provider。
- `aiProvider` 切到免费服务商时：页面 key 输入清空；后台 `requestAiPanel` 也强制 `apiKey=""`。
- 迁移首次运行时会清理免费 provider profile 中的 apiKey，并在 active 为免费 provider 时清空扁平三字段。

---

## 7. 难点与已踩过的坑

### 7.1 页面 CSP 与 CSS 注入

- 严格 CSP 页面可能禁止内联样式与外部 `style` 标签；popup/面板样式必须继续使用“空扩展 CSS 文件 + CSSOM `insertRule`”方案，不要为省事改成内联 `<style>`/style 属性。
- Shadow DOM 隔离样式，但 host 脱离再挂回会导致浏览器重新加载 shadow 样式表，而 `stylesApplied` 标志仍为 true → 出现无样式渲染崩溃。已修复方式：隐藏时只设 `display:none` 与 `data-open="false"`，保留 host attached；仅 `dispose()` 移除 host。
- 隐藏时立即移除监听器、动画结束清空内容；重新打开时 `show()` 需重新 `ensureListener(s)` 并取消 closeTimer。

### 7.2 CSS 层叠与旧样式

- `@layer legacy, m3e, page` 中 `page` 层普通声明覆盖 `legacy`；但 `!important` 在层叠层中反向作用，旧 `legacy` 层里的 `!important` 可能压过新层。遇到覆盖无效先查旧规则是否有 `!important`。
- 搜索引擎表格排版的 `font-size: inherit` 必须确保能覆盖旧 `#engines-table * { font-size: 0.8rem }` 与旧 `.engine-header-help` 规则；Chrome 集成测试会严格断言唯一字体变体 `['14px|24px']`。
- 修改列宽需要同步检查 `tests/chrome-integration.mjs` 的宽度范围和表头单行高度断言。

### 7.3 面板请求竞态与消息校验

- 面板消息必须同时带 `requestId` 与 `documentToken`；新增面板消息路径或新面板类型必须复用 `panelMessageMeta(request)` 与 `acceptPanelMessage`，否则导航后旧结果可能渲染到新页面。
- 面板请求发送必须带 `allowInject: false`，防止页面跳转后被错误地注入到新文档；内容脚本还必须再校验 `documentToken`。
- 用户关闭面板必须派发 `sss-panel-closed` 或发送 `cancelPanelRequest`，否则后台 fetch 会继续占用直到完成/超时。
- 新请求会立即 abort 旧请求；旧 Promise 迟到的 resolve/reject 必须通过 `isPanelRequestCurrent` 丢弃，不能在 catch 里显示错误面板。
- `deactivate()` 要重置 `activePanelRequestId`，避免旧序号跨激活周期复用。

### 7.4 离屏文档并发

- Chrome 早期实现每次任务自行创建/关闭 offscreen document，两个并发任务（剪贴板复制 + 搜索解析）会互相关闭文档。现统一走 `BrowserCompat.runOffscreenTask` 串行队列；任何新离屏能力必须复用，不要直接调用 `chrome.offscreen.createDocument`。

### 7.5 网络封装

- 超时必须包住正文读取，不仅是响应头；否则服务端发送头后卡住正文会无限等待。
- 流式读取必须检查最大字节数并及时 `reader.cancel()`，否则大响应/恶意 HTML 会占满内存。
- 外部取消与内部超时要区分：外部取消抛 `AbortError`（用于区分用户切走/关闭），超时抛统一文案（用于提示用户）。
- `readLimitedText` 需要兼容没有 `TextEncoder` 的 mock 环境（按字符长度退化检查）。

### 7.6 设置保存防抖与 Toast

- 设置保存现在不是同步立即写，而是 120ms 防抖 + `storage.local.set` 等待结果；依赖“改完立即读 storage”的测试/流程必须等待保存完成或显示 Toast。
- `pagehide` 会 flush 未保存批次；不要在存在待写入 UI 批次时直接外部 `storage.local.set` 后立刻 reload，否则旧页面卸载时可能覆盖新写入（集成测试中通过等待保存完成规避并验证）。
- Toast 基础样式通过 `visibility: hidden` + `opacity: 0` 隐藏，`.visible` 时显示；移除 `.visible` 即不可见。失败 Toast 常驻并带 Retry；不要在保存失败时静默 catch。
- 一个批量里包含多个设置变更时要合并写入，waiters 统一在写成功/失败后 resolve。

### 7.7 AI / 密钥隔离

- 绝不能让不同服务商共享同一个 `aiApiKey`/`aiModel`/`aiBaseUrl`；所有读取都要优先走 active profile。
- 免费服务商即使 storage 中被写入恶意/残留 key，后台请求也必须强制清空后再传给 `AIAPI.fetchAnswer`。
- `validateBaseUrl` 只能放行 HTTPS，以及 localhost/127.0.0.1/[::1] 的 HTTP；同时拒绝带用户名密码的 URL，防止密钥被发送到非预期主机或泄漏到 URL 用户信息。
- 新增任何带密钥/私有端点的设置都必须同步更新内容脚本白名单排除、导出/同步清洗、设置页输入类型与 i18n。

### 7.8 弹窗/快捷键/停用竞态

- 延迟自动弹窗定时器必须存 generation；停用/重新激活后旧定时器即使触发也不能弹窗。
- 双按快捷键的 350ms pending 定时器同样要在停用时清理并校验 generation。
- `deactivate()` 后残留事件监听器、DOM 或定时器是高概率回归点；所有新增全局监听/计时器都要成对注册与清理。

### 7.9 Firefox / Chrome 差异

- Firefox 后台是持久的页面上下文，有 DOMParser；Chrome 是 service worker，会随时被终止，DOM 解析/剪贴板需离屏文档。
- Chrome 内容脚本合并为 `entry.js`，Firefox 逐个注入；新增内容脚本文件必须同时更新 `scripts/build.mjs` 的 Chrome 合并列表与 `BrowserCompat.inject` 的 Firefox 列表。
- Firefox 签名要求 manifest 使用 `browser_specific_settings.gecko`，并声明 `data_collection_permissions`；Chrome 构建会删除该字段。不要把字段写回旧的 `applications`。
- 不要在 Firefox 加载 `dist/chrome`，也不要在 Chrome 加载 `src` 或 `dist/firefox`；测试必须用对应 `dist/<target>` 或打包 ZIP。
- Chrome 集成测试读取的是**已打包 ZIP**：`dist/snapopup-search-chrome-<version>.zip`。改完源码后必须先 `npm run package:chrome` 再跑 `npm run test:chrome`，否则测试测的是旧包。
- Firefox 集成测试与后台单测/Chrome 测试不要并发运行，历史出现过 Firefox 窗口上下文被丢弃的 `NoSuchWindowError`。

### 7.10 测试与环境注意

- `npm test` 内含真实浏览器 DOM 测试；在某些沙箱环境启动 Chromium 会挂起或失败，需要脱离沙箱执行（本环境用 `dangerouslyDisableSandbox` 后正常）。
- Chrome 集成测试默认找 Chrome，可用环境变量 `CHROME_PATH` 指向 Edge/Chromium。
- Firefox 集成测试需要 Python、Selenium、geckodriver 与 Firefox 可执行文件；本机可用 Playwright 自带 Firefox 与缓存 geckodriver。
- 历史脚本 `tests/security-firefox.py` 读取 `src/content-scripts/*.js`，执行前通常需要 `npx tsc` 生成同目录 JS；注意这会在 `src` 下产生编译 JS，不要误提交/误纳入源码，验证后清理。
- `web-ext lint` 目前 0 errors；7 条 warning 为已知基线（`strict_min_version` 对 `data_collection_permissions` 的提示与历史 innerHTML 警告），新增代码不要引入新的 lint 错误。
- 回归基线（4.0.1）：单元/VM 测试 43/43；Chrome 集成全部 PASS；Firefox 集成 4/4；lint 0 errors。

---

## 8. 4.0.1 九项审计修复摘要（合并时不要回退）

1. **AI Provider 隔离**：`aiProviderProfiles` 按服务商保存 key/model/baseUrl；免费服务商强制空 key；Base URL 校验与请求目标预览；密码框。
2. **面板请求生命周期**：documentToken + requestId + AbortController + 导航/关闭取消 + 内容脚本过滤；禁止向新文档注入（`allowInject:false`）。
3. **离屏任务队列**：`BrowserCompat.runOffscreenTask` 串行化剪贴板与 DOM 解析。
4. **网络超时与响应大小**：统一 `Network.fetchText`，超时/取消覆盖正文流，2MB 上限。
5. **密钥保护**：内容脚本白名单；导出/同步默认排除 Key（可选开关）；密码框+显示切换。
6. **选择性设置更新**：菜单/激活/popup 三组 key 分流；设置页 120ms 防抖。
7. **延迟弹窗清理**：`deactivate()` 清 `popupShowTimeout`、`pendingShortcutTimer`；回调校验 generation/屏蔽状态。
8. **隐藏面板减负**：隐藏时移除监听器、清内容；停用时 dispose；预热 30 秒过期回收。
9. **保存反馈**：等待 storage 结果；顶部 M3 “已保存！”Toast 1.5s；失败常驻 Retry。

额外修复：设置页搜索表格字体/行高统一与列宽调整；扩展简介去掉“页内AI 对话”多余空格。

---

## 9. 关键文件导航

| 关注点 | 入口文件 |
|---|---|
| 设置默认值、迁移、消息路由、面板调度、AI 调度 | `src/swift-selection-search.ts` |
| 内容脚本激活/停用、弹窗、快捷键、面板消息校验 | `src/content-scripts/page-script.ts` |
| Search / Translate / AI 面板 | `src/content-scripts/{results,translate,ai}-panel.ts` |
| 设置页交互与保存/导出/同步/AI profiles | `src/settings/settings.ts` |
| 设置页结构与旧版样式 | `src/settings/settings.html` |
| M3 设计系统与搜索表格排版硬约束 | `src/settings/m3e.css`、`m3e-theme.css` |
| 跨浏览器差异与离屏队列 | `src/browser-compat.ts`、`src/offscreen.ts` |
| 统一网络封装 | `src/network.ts` |
| 搜索/翻译/AI Provider | `src/search-results.ts`、`src/translate.ts`、`src/ai.ts` |
| 运行时中英文词典 | `src/i18n.ts`、`src/_locales/*/messages.json` |
| 构建/打包/Chrome manifest 改写 | `scripts/build.mjs` |
| 版本说明与历史特性 | `README.md` |
| 回归测试 | `tests/background.test.mjs`、`tests/chrome-integration.mjs`、`tests/firefox-integration.py` |

---

## 10. 给后续合并与 statesman agent 的检查清单

- [ ] 新功能文案是否符合本文术语表（弹窗、搜索面板、翻译面板、AI 面板、页内AI对话等）。
- [ ] 新设置是否补齐 `Settings` / `defaultSettings` / 迁移 / 设置页控件 / `updateSetting`。
- [ ] 是否按需加入 `CONTENT_SCRIPT_SETTING_KEYS`、`ACTIVATION_SETTING_KEYS`、`MENU_SETTING_KEYS`、`POPUP_SETTING_KEYS`。
- [ ] 是否有任何密钥、profile、Base URL 被传入内容脚本、导出或同步（默认必须排除）。
- [ ] 新网络请求是否走 `Network.fetchText` 并支持 signal、超时、大小上限。
- [ ] 新面板/异步消息是否携带 `documentToken` 与 `requestId` 并校验当前性。
- [ ] 新 Chrome 离屏任务是否走 `runOffscreenTask`。
- [ ] 新监听器、定时器、面板资源是否在隐藏/停用/销毁路径清理。
- [ ] 新脚本是否加入所有运行加载顺序（Firefox html、Chrome worker、offscreen html、测试 VM）。
- [ ] 是否保持搜索引擎表格所有可见文本 `14px / 24px`，未破坏表头单行与列宽断言。
- [ ] 是否按版本规则更新 `src/manifest.json` 与 `package.json`（除非用户明确要求不升版），并重新 `package:*` 生成同版本命名 ZIP。
- [ ] 是否运行并通过：`npx tsc --noEmit`、`npm test`、`npm run package:chrome` + `npm run test:chrome`、`npm run build:firefox` + Firefox 集成、`npx web-ext lint --source-dir dist/firefox`。
- [ ] 是否同步更新 `README.md` 的版本/特性说明、根目录中英文文案与本地化词典；统一由 statesman agent 审核所有文档措辞。
