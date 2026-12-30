# Snapopup Search

[中文](./README.zh-CN.md) / [English](./README.md)

Snapopup Search 是一个 Firefox 与 Chrome 扩展：划词即可在现代化玻璃弹窗中搜索，并提供页内结果面板，以及与浏览器自身复制结果一致的干净剪贴板复制。

它是 haukist 的 [Snappy Selection Search](https://github.com/haukist/snappy-selection-search) 的 fork，而后者本身又是 Daniel Lobo 的 [Swift Selection Search](https://github.com/CanisLupus/swift-selection-search) 的 fork。三者均以 MIT 许可证发布（见 `LICENSE`）。Snapopup Search 是独立附加组件，拥有自己的名称与附加组件 ID，与上述上游项目均无关联。原项目已无限期停止开发，且不接受 Pull Request，见 [issue #230](https://github.com/CanisLupus/swift-selection-search/issues/230)。

## 隐私

Snapopup Search 是面向全球所有用户的国际化扩展。它没有开发者运营的服务器、没有统计分析、没有广告。当你触发搜索、翻译或 AI 操作时，所选文本（以及该操作所需的页面内容或图片 URL）会直接发送到你配置的第三方服务商；设置与 API 密钥仅保存在本地浏览器存储中。完整政策见 [PRIVACY.md](./PRIVACY.md)，同步发布于 <https://shangmizumu.github.io/privacy/snapopup-search/>。

## 构建

需要 Node.js 20.11 或更高版本。在项目根目录执行：

```sh
npm ci
npm run build:firefox
npm run package:firefox
npm run package:chrome
```

两个构建共用 TypeScript 源码，只写入 `dist/firefox` 与 `dist/chrome`。打包产物为 `dist/snapopup-search-firefox-<version>.zip` 和 `dist/snapopup-search-chrome-<version>.zip`，两者根目录均为 `manifest.json`。生成的 JavaScript、依赖与构建输出不提交到仓库。请始终从 `dist/firefox`（Firefox）或 `dist/chrome`（Chrome/Chromium）加载构建后的扩展：直接加载 `src/`（其中只有 TypeScript 源码），或把 `dist/chrome` 加载进 Firefox，都会得到一个没有可运行后台脚本的包，弹窗与设置页都无法工作。

- **Chrome/Chromium**：打开 `chrome://extensions`，开启开发者模式，选择 **加载已解压的扩展程序**，选中 `dist/chrome`。Chrome 使用 Manifest V3，需要 Chrome 116 或更高版本。Chrome 的右键菜单不显示各搜索引擎图标；后台 DOM 工作（剪贴板、搜索结果 HTML 解析）通过一个短生命周期的 offscreen document 完成。
- **Firefox**：打开 `about:debugging#/runtime/this-firefox`，选择 **临时载入附加组件**，选中已打包的 `dist/snapopup-search-firefox-4.0.1.zip`（直接加载 `manifest.json` 并不可靠，请始终用 zip 测试）。Firefox 构建使用 Manifest V2（Firefox 128 或更高版本），附加组件 ID 为 `snapopup-search@snapopup.dev`。

两个构建目前均尚未发布到 Mozilla Add-ons 或 Chrome Web Store。

### 验证

```sh
npm test
npm run package:chrome
npm run test:chrome
```

`npm test` 运行后台 VM 测试，并使用无头 Chromium 浏览器对服务商解析、重定向解包、抓取错误处理与选区序列化做真实 DOM 检查。`npm run test:chrome` 在已安装的 Chromium 浏览器中驱动打包后的扩展（默认 Chrome；如需其他可执行文件可设置 `CHROME_PATH`），覆盖严格 CSP 下的弹窗渲染、深色/浅色主题、复制、备份、结果打开方式以及 service worker 重启。结果写入 `test-results/chrome.json`。

Firefox 检查需要 Python、Selenium 与 geckodriver：

```sh
npx tsc
python tests/security-firefox.py --firefox <firefox.exe> --geckodriver <geckodriver.exe>
npm run build:firefox
python tests/firefox-integration.py --firefox <firefox.exe> --geckodriver <geckodriver.exe>
```

## 架构说明

- 源码为 TypeScript，编译为经典脚本（非模块）。共享命名空间由 `swift-selection-search.html`（Firefox 后台页）、`chrome-worker.js`（`importScripts`）与 `offscreen.html` 加载。
- 由 `BrowserCompat.inject` 注入的内容脚本：`i18n.js`、`selectionchange.js`、`clipboard-writer.js`、`results-panel.js`、`translate-panel.js`、`ai-panel.js`、`page-script.js`。Chrome 构建把相同文件打包进 `content-scripts/entry.js`。
- `src/search-results.ts` 负责搜索服务解析与请求；`src/translate.ts` 负责翻译服务商适配；`src/ai.ts` 负责单次 OpenAI 兼容 AI 服务商层；`src/i18n.ts` 负责运行时中文词典。Firefox 后台页有 `DOMParser`；Chrome MV3 的 service worker 将 HTML 解析委托给 `offscreen.html`。
- 弹窗、结果面板、翻译面板与 AI 面板的样式从空的扩展样式表加载，并通过 CSSOM（`insertRule`）填充，使带有 `style-src` 限制的页面无需改写 CSP 也能正常工作。

## 致谢

- 原始 Swift Selection Search：Daniel Lobo（MIT）。
- Snappy Selection Search fork：haukist（MIT），新增了 Chrome MV3 构建、offscreen 支持以及本项目所基于的 Material 3 Expressive 设置页。
- 弹窗缓动预设使用 [easings.net](https://easings.net) 公布的 `cubic-bezier` 曲线（MIT）。
