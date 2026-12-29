import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright';
import { unzipSync } from 'fflate';
import { setTimeout as delay } from 'node:timers/promises';

const root = path.resolve(import.meta.dirname, '..');
const results = path.join(root, 'test-results');
await fs.mkdir(results, { recursive: true });
const manifest = JSON.parse(await fs.readFile(path.join(root, 'dist/chrome/manifest.json'), 'utf8'));
const zip = unzipSync(await fs.readFile(path.join(root, 'dist', `snapopup-search-chrome-${manifest.version}.zip`)));
const unpacked = await fs.mkdtemp(path.join(results, 'unpacked-'));
for (const [name, bytes] of Object.entries(zip)) {
  const file = path.resolve(unpacked, name);
  if (!file.startsWith(unpacked + path.sep)) throw new Error('Unsafe ZIP path');
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, bytes);
}
const requests = [];
const largeIcon = await fs.readFile(path.join(root, 'src/res/default-engine-icons/imdb.png'));
const server = http.createServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
server.on('request', (req, res) => {
  requests.push(req.url);
  if (req.url === '/large-icon.png') {
    res.writeHead(200, { 'Content-Type': 'image/png', 'Access-Control-Allow-Origin': '*' });
    res.end(largeIcon);
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (req.url !== '/plain') res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'none'; img-src data:; frame-src 'self'");
  res.end(`<!doctype html><title>${req.url === '/native-menu' ? 'SSS native menu fixture' : 'SSS fixture'}</title><p id="selection">Chrome search 日本語</p><input id="editable" value="Editable selection"><p id="rich"><b>Bold</b> word <a href="/rich-link">link</a></p><div id="richpaste" contenteditable="true"></div>${req.url === '/' ? '<iframe src="/frame"></iframe>' : ''}`);
});
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'sss-chrome-'));
const checks = [];
const record = name => { checks.push(name); console.log(`PASS ${name}`); };
let context;
try {
  context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROME_PATH || 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    headless: false,
    deviceScaleFactor: 2,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--enable-unsafe-extension-debugging', '--enable-extension-targets', process.env.SSS_NATIVE_MENU ? '--window-position=50,50' : '--window-position=-2000,-2000'],
  });
  const cdp = await context.browser().newBrowserCDPSession();
  const runtimeErrors = [];
  context.on('console', msg => { if ((msg.type() === 'error' || msg.type() === 'warning') && !msg.text().startsWith('Page does not allow')) console.log(`BROWSER ${msg.type()}: ${msg.text()}`); });
  context.on('weberror', error => { runtimeErrors.push(error.error().message); console.log(`BROWSER ERROR: ${error.error().message}`); });
  const existing = await context.newPage();
  await existing.goto(origin);
  const { id } = await cdp.send('Extensions.loadUnpacked', { path: unpacked });
  record('unpacked ZIP loads in installed Chrome Stable with a fresh profile');
  const options = await context.newPage();
  const pageErrors = [];
  options.on('pageerror', error => { pageErrors.push(error.message); console.log(`OPTIONS ERROR: ${error.message}`); });
  await options.goto(`chrome-extension://${id}/settings/settings.html`);
  await options.waitForFunction(() => document.body.style.display !== 'none' && document.querySelector('#engines')?.children.length > 0);
  assert.deepEqual(pageErrors, []);
  record('options page initializes from worker and displays default engines');
  await options.locator('.nav-item[data-section="section_searchEngines"]').click();
  const beta33Table = await options.evaluate(() => {
    const note = document.querySelector('.search-engines-note');
    const row = Array.from(document.querySelectorAll('#engines > .engine-table-row')).find(item => item.querySelector('.engine-search-link input'));
    const width = selector => Math.round(row.querySelector(selector).getBoundingClientRect().width);
    const names = Array.from(document.querySelectorAll('#engines > .engine-table-row .engine-name input')).map(input => input.value);
    const disabledAi = ['ChatGPT', 'Claude', 'Grok', 'Mistral', 'DeepSeek'].every(name => {
      const aiRow = Array.from(document.querySelectorAll('#engines > .engine-table-row')).find(item => item.querySelector('.engine-name input')?.value === name);
      return aiRow && !aiRow.querySelector('.engine-is-enabled input').checked;
    });
    const multiSearch = Array.from(document.querySelectorAll('#engines > .engine-table-row')).find(item => /Multi-engine search|多引擎搜索|同时打开所有已启用|Open all enabled search engines/.test(item.textContent));
    const popupHeader = document.querySelector('#engines-table .static-row .engine-is-enabled');
    const menuHeader = document.querySelector('#engines-table .static-row .engine-is-enabled-in-context-menu');
    const range = element => { const range = document.createRange(); range.selectNodeContents(element); return range.getBoundingClientRect(); };
    const fontVariants = Array.from(new Set(Array.from(document.querySelectorAll('#engines-table *')).filter(element => {
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && Array.from(element.childNodes).some(node => node.nodeType === 3 && node.textContent.trim());
    }).map(element => getComputedStyle(element).fontSize + '|' + getComputedStyle(element).lineHeight)));
    return {
      noteTag: note?.tagName, noteText: note?.textContent || '', widthPopup: width('.engine-is-enabled'), widthMenu: width('.engine-is-enabled-in-context-menu'), widthSearch: width('.engine-search-link'), widthIcon: width('.engine-icon-link'), disabledAi,
      aiNames: names.slice(-5),
      navActions: document.querySelector('.nav-item[data-section="section_popupBehaviour"] .nav-item-label')?.textContent,
      navAppearance: document.querySelector('.nav-item[data-section="section_popupAppearance"] .nav-item-label')?.textContent,
      multiSearchDescription: multiSearch?.querySelector('.engine-uneditable-description, .engine-description-small, [class*="description"]')?.textContent || multiSearch?.textContent || '',
      popupHeaderHeight: Math.round(popupHeader.getBoundingClientRect().height),
      menuHeaderHeight: Math.round(menuHeader.getBoundingClientRect().height),
      popupHeaderRects: Math.round(range(popupHeader).height),
      fontVariants
    };
  });
  assert.equal(beta33Table.noteTag, 'H3');
  assert(/signing in|登录/.test(beta33Table.noteText));
  assert(beta33Table.widthPopup >= 48 && beta33Table.widthPopup <= 56 && beta33Table.widthMenu >= 60 && beta33Table.widthMenu <= 68, JSON.stringify(beta33Table));
  assert(beta33Table.widthSearch > beta33Table.widthIcon * 1.8, JSON.stringify(beta33Table));
  assert.equal(beta33Table.disabledAi, true);
  assert.deepEqual(beta33Table.aiNames, ['ChatGPT', 'Claude', 'Grok', 'Mistral', 'DeepSeek']);
  assert(/Actions & animation|操作与动画/.test(beta33Table.navActions || ''));
  assert(/Appearance|外观/.test(beta33Table.navAppearance || ''));
  assert(/可在操作与动画中设置|Can be configured in Actions & animation/.test(beta33Table.multiSearchDescription));
  assert(beta33Table.popupHeaderHeight <= 34 && beta33Table.menuHeaderHeight <= 34, JSON.stringify(beta33Table));
  assert.deepEqual(beta33Table.fontVariants, ['14px|24px'], 'engines table must use one font size and a 24px line-height everywhere');
  record('AI engines are added disabled, renamed sections are shown, and compact checkbox headers fit one line');
  const intro = await context.newPage();
  await intro.goto(`chrome-extension://${id}/res/msg-pages/sss-intro.html`);
  const introState = await intro.evaluate(() => {
    const localizable = Array.from(document.querySelectorAll('[data-i18n-zh]'));
    const firstParagraph = document.querySelector('.content p:not(.restart-note)');
    return {
      firstZh: firstParagraph?.getAttribute('data-i18n-zh'),
      restart: document.querySelector('.restart-note')?.getAttribute('data-i18n-zh'),
      script: document.querySelector('script[src="sss-intro.js"]')?.getAttribute('src'),
      zhTitle: document.querySelector('title')?.getAttribute('data-i18n-zh'),
      paragraphs: localizable.length
    };
  });
  assert(introState.paragraphs >= 10, JSON.stringify(introState));
  assert(/选中一些文本/.test(introState.firstZh || ''));
  assert.equal(introState.restart, '由于插件需要注入网页，可能需要重启浏览器才能正常使用。');
  assert.equal(introState.script, 'sss-intro.js');
  assert(introState.zhTitle && /欢迎/.test(introState.zhTitle));
  await intro.close();
  record('welcome page provides Chinese copy for every paragraph and the browser-restart hint');
  const send = (type, extra = {}) => options.evaluate(({ type, extra }) => browser.runtime.sendMessage({ type, ...extra }), { type, extra });
  options.on('dialog', dialog => dialog.accept());
  const data = await send('getDataForSettingsPage');
  const settings = structuredClone(data.defaultSettings);
  settings.popupDelay = 0;
  settings.popupAnimationDuration = 0;
  settings.shortcutBehaviour = 'new-bg-tab';
  settings.mouseLeftButtonBehaviour = 'new-bg-tab';
  settings.popupBorderWidth = 4;
  settings.popupBorderFollowThemeColor = false;
  settings.popupBorderColor = '#FF0000CC';
  settings.longPressMultiSearchEnabled = true;
  settings.longPressDurationSeconds = 0.7;
  settings.searchEngines = [
    { type: 'custom', uniqueId: 'local', name: 'Local', searchUrl: `${origin}/search?q={searchTerms}`, iconUrl: '', isEnabled: true, isEnabledInContextMenu: true, shortcut: 'G' },
    { type: 'browser-search-api', uniqueId: 'firefox', name: 'Firefox engine', iconUrl: '', isEnabled: true, isEnabledInContextMenu: true },
    { type: 'group', uniqueId: 'group', name: 'Mixed group', enginesUniqueIds: ['firefox', 'local'], iconUrl: '', isEnabled: true, isEnabledInContextMenu: true },
  ];
  await options.evaluate(settings => browser.storage.local.set(settings), settings);
  const popup = await send('getPopupSettings');
  assert.equal(popup.settings.searchEngines.some(engine => engine.uniqueId === 'firefox'), false);
  assert.equal((await options.evaluate(() => browser.storage.local.get('searchEngines'))).searchEngines.length, 3);
  record('unsupported Firefox engines are preserved in storage and excluded from popup');
  await options.reload();
  const unsupportedLocator = options.locator('text=/\\[Unsupported in Chrome\\]|\\[Chrome 不支持\\]/').first();
  await unsupportedLocator.waitFor({ state: 'attached' });
  await options.locator('.nav-item[data-section="section_searchEngines"]').click();
  assert.equal(await unsupportedLocator.isVisible(), true);
  assert.equal(await options.locator('[name="importBrowserEnginesButton"]').isVisible(), false);
  record('options explicitly label imported Firefox engines as unsupported');
  const syncText = await options.evaluate(() => document.querySelector('[name="saveSettingsToSyncButton"]')?.closest('.setting')?.textContent || '');
  assert(!syncText.includes('Firefox Sync') && !syncText.includes('Firefox 同步'), 'Expected options page to not mention Firefox Sync');
  assert(syncText.includes('browser sync') || syncText.includes('浏览器同步'), 'Expected options page to mention browser sync');
  record('options sync descriptions refer to browser sync instead of Firefox Sync');
  const borderColorRowState = await options.evaluate(() => {
    const checkbox = document.querySelector('input[name="popupBorderFollowThemeColor"]');
    const colorInput = document.querySelector('input[name="popupBorderColor"]');
    if (!checkbox || !colorInput) return { missing: true };
    const row = colorInput.closest('.setting');
    const isHidden = () => row.classList.contains('hidden') || getComputedStyle(row).display === 'none';
    const before = isHidden();
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    const after = isHidden();
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    return { missing: false, before, after };
  });
  assert.deepEqual(borderColorRowState, { missing: false, before: false, after: false });
  record('enabling page-theme border color keeps the border color option visible');
  const longPressOptions = await options.evaluate(() => {
    const toggle = document.querySelector('input[name="longPressMultiSearchEnabled"]');
    const duration = document.querySelector('input[name="longPressDurationSeconds"]');
    const options = Array.from(document.querySelectorAll('#multi-search-engines input[type="checkbox"]'));
    const row = duration?.closest('.setting');
    const hiddenWhenOff = (() => {
      if (!toggle || !row) return null;
      toggle.checked = false;
      toggle.dispatchEvent(new Event('change', { bubbles: true }));
      const hidden = row.classList.contains('hidden') || getComputedStyle(row).display === 'none';
      toggle.checked = true;
      toggle.dispatchEvent(new Event('change', { bubbles: true }));
      return hidden;
    })();
    return {
      checked: toggle?.checked,
      duration: duration?.value,
      labels: options.map(option => option.closest('label')?.textContent.trim()),
      hiddenWhenOff,
    };
  });
  assert.deepEqual(longPressOptions, { checked: true, duration: '0.7', labels: ['Local'], hiddenWhenOff: true });
  record('options expose the long-press switch, configured duration and selectable engines');
  const search = async (engine, selection = 'Chrome search 日本語', openingBehaviour = 'new-bg-tab') => {
    const count = requests.length;
    await send('engineClick', { engineId: engine.uniqueId, selection, href: origin, openingBehaviour });
    await options.waitForTimeout(200);
    assert(requests.slice(count).some(url => url.startsWith('/search?q=')), `Expected local search; requests: ${requests.slice(count)}`);
  };
  await search(settings.searchEngines[0]);
  record('custom URL search opens an actual local results tab');
  await search(settings.searchEngines[2]);
  record('mixed group skips unsupported engine and executes custom engine');
  await existing.bringToFront();
  const fixtureTab = await options.evaluate(async origin => (await chrome.tabs.query({})).find(tab => tab.url === origin + '/').id, origin);
  const select = async page => {
    const loc = page.locator('#selection');
    await loc.click({ position: { x: 110, y: 8 } });
    await loc.dblclick({ position: { x: 25, y: 8 } });
    const frames = await options.evaluate(tabId => chrome.webNavigation.getAllFrames({ tabId }), fixtureTab);
    const frameId = frames.find(frame => frame.url === page.url()).frameId;
    for (let attempt = 0; attempt < 200; attempt++) {
      const shown = await options.evaluate(async ({ tabId, frameId }) => {
      const result = await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, func: () => {
        const popup = document.querySelector('sss-popup');
        if (!popup || typeof popup.isShown !== 'function' || !popup.isShown() || getComputedStyle(popup.content).visibility !== 'visible') return false;
        const rect = popup.enginesContainer.firstElementChild.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      } });
      return result[0].result;
      }, { tabId: fixtureTab, frameId });
      if (shown) return shown;
      await delay(50);
    }
    console.log('CONTENT DIAG', await options.evaluate(async ({ tabId, frameId }) => (await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, func: () => ({ selection: document.getSelection()?.toString(), popup: !!document.querySelector('sss-popup'), installed: globalThis.__sssContentInstalled }) }))[0].result, { tabId: fixtureTab, frameId }));
    throw new Error(`Popup not visible in ${page.url()}`);
  };
  await select(existing);
  const borderShadow = await options.evaluate(async tabId => (await chrome.scripting.executeScript({ target: { tabId }, func: () => {
    const popup = document.querySelector('sss-popup');
    return getComputedStyle(popup.content).boxShadow;
  } }))[0].result, fixtureTab);
  assert(borderShadow.includes('4px') && borderShadow.includes('255, 0, 0'), `Expected custom 4px red popup border; got: ${borderShadow}`);
  record('custom popup border width and color apply');
  await options.evaluate(() => browser.storage.local.set({ popupBorderFollowThemeColor: true }));
  await options.waitForTimeout(150);
  await existing.reload();
  await existing.evaluate(() => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = '#00AA00';
    document.head.appendChild(meta);
  });
  await existing.bringToFront();
  await select(existing);
  const themeBorderShadow = await options.evaluate(async tabId => (await chrome.scripting.executeScript({ target: { tabId }, func: () => {
    const popup = document.querySelector('sss-popup');
    return getComputedStyle(popup.content).boxShadow;
  } }))[0].result, fixtureTab);
  assert(themeBorderShadow.includes('4px') && themeBorderShadow.includes('0, 170, 0'), `Expected border to follow page theme color; got: ${themeBorderShadow}`);
  record('popup border can follow the page theme color');
  await options.evaluate(() => browser.storage.local.set({ popupBorderFollowThemeColor: false }));
  await options.waitForTimeout(150);
  record('existing tab receives popup under strict CSP');
  const frame = existing.frames().find(frame => frame.url().endsWith('/frame'));
  await select(frame);
  record('iframe receives and displays popup');
  await existing.reload();
  const clickPoint = await select(existing);
  record('popup works after page reload');
  let baseline = requests.length;
  await existing.mouse.click(clickPoint.x, clickPoint.y);
  await options.waitForTimeout(200);
  assert(requests.slice(baseline).some(url => url.startsWith('/search?q=')));
  record('trusted popup mouse click opens a search');
  const longPressEngines = [
    { type: 'custom', uniqueId: 'longpress-a', name: 'Long press A', searchUrl: `${origin}/search?q={searchTerms}`, iconUrl: '', isEnabled: true, isEnabledInContextMenu: false },
    { type: 'custom', uniqueId: 'longpress-b', name: 'Long press B', searchUrl: `${origin}/search2?q={searchTerms}`, iconUrl: '', isEnabled: true, isEnabledInContextMenu: false },
  ];
  await options.evaluate(engines => browser.storage.local.set({ searchEngines: engines }), longPressEngines);
  await options.waitForFunction(async () => (await browser.runtime.sendMessage({ type: 'getPopupSettings' })).settings.searchEngines.length === 2);
  await existing.reload();
  await existing.bringToFront();
  const longPressPoint = await select(existing);
  baseline = requests.length;
  await existing.mouse.move(longPressPoint.x, longPressPoint.y);
  await existing.mouse.down();
  await options.waitForTimeout(900);
  const longPressState = await options.evaluate(async tabId => (await chrome.scripting.executeScript({ target: { tabId }, func: () => {
    const popup = document.querySelector('sss-popup');
    const item = popup.enginesContainer.firstElementChild;
    return { ring: !!item.querySelector('.sss-longpress-ring'), active: item.classList.contains('sss-longpress-active'), shown: popup.isShown() };
  } }))[0].result, fixtureTab);
  assert.deepEqual(longPressState, { ring: true, active: true, shown: true });
  await existing.mouse.up();
  await options.waitForTimeout(500);
  assert(requests.slice(baseline).some(url => url.startsWith('/search?q=')), `Expected the long-pressed engine; requests: ${requests.slice(baseline)}`);
  assert(requests.slice(baseline).some(url => url.startsWith('/search2?q=')), `Expected every other enabled engine; requests: ${requests.slice(baseline)}`);
  assert.equal(await options.evaluate(async tabId => (await chrome.scripting.executeScript({ target: { tabId }, func: () => document.querySelector('sss-popup').isShown() }))[0].result, fixtureTab), false);
  record('custom long-press duration shows a progress ring, opens every enabled engine once and hides the popup on release');
  await options.evaluate(engines => browser.storage.local.set({ searchEngines: engines }), settings.searchEngines);
  await options.waitForFunction(async () => (await browser.runtime.sendMessage({ type: 'getPopupSettings' })).settings.searchEngines.length === 3);
  await existing.reload();
  await existing.bringToFront();
  await select(existing);
  baseline = requests.length;
  await existing.keyboard.press('g');
  await options.waitForTimeout(200);
  assert(requests.slice(baseline).some(url => url.startsWith('/search?q=')));
  record('trusted engine keyboard shortcut opens a search');
  await existing.bringToFront();
  await select(existing);
  baseline = requests.length;
  await existing.evaluate(() => {
    document.documentElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', keyCode: 71, bubbles: true }));
    document.dispatchEvent(new CustomEvent('customselectionchange'));
  });
  await options.waitForTimeout(100);
  assert.equal(requests.length, baseline);
  record('synthetic keyboard and selection notifications cannot trigger a search');
  const downloadPromise = options.waitForEvent('download');
  await options.locator('.nav-item[data-section="section_storageAndBackup"]').click();
  await options.locator('[name="exportSettingsToFileButton"]').click();
  const download = await downloadPromise;
  const exported = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
  assert(exported.searchEngines.some(engine => engine.uniqueId === 'firefox'));
  await options.locator('[name="importSettingsFromFileButton_real"]').setInputFiles({ name: 'settings.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exported)) });
  assert.equal((await send('getPopupSettings')).settings.searchEngines.some(engine => engine.uniqueId === 'firefox'), false);
  record('actual file export and import retain unsupported engines without enabling them');
  await existing.bringToFront();
  await options.evaluate(async () => {
    await Promise.all([BrowserCompat.copyText('first copy'), BrowserCompat.copyText('Chrome offscreen copy')]);
  });
  const input = existing.locator('#editable');
  await input.click();
  await existing.keyboard.press('Control+a');
  await existing.keyboard.press('Control+v');
  assert.equal(await input.inputValue(), 'Chrome offscreen copy');
  record('offscreen clipboard requests serialize and paste the copied text');
  await select(existing);
  // The background only runs engines from its own settings, so store the copy action first.
  const copyEngine = { type: 'sss', uniqueId: 'copy', id: 'copyToClipboard', isPlainText: true, isEnabled: true, isEnabledInContextMenu: false };
  await options.evaluate(engines => browser.storage.local.set({ searchEngines: engines }), [...settings.searchEngines, copyEngine]);
  await options.waitForFunction(async () => (await browser.runtime.sendMessage({ type: 'getPopupSettings' })).settings.searchEngines.some(engine => engine.uniqueId === 'copy'));
  await send('engineClick', { engineId: 'copy', selection: 'Chrome', href: existing.url(), openingBehaviour: 'this-tab' });
  await existing.keyboard.press('Escape');
  await input.click();
  await existing.keyboard.press('Control+a');
  await existing.keyboard.press('Control+v');
  assert.equal((await input.inputValue()).trim(), 'Chrome');
  record('content-script plain-text copy preserves actual selected text');
  await existing.bringToFront();
  await existing.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('#rich'));
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await options.evaluate(engines => browser.storage.local.set({ searchEngines: engines }), [...settings.searchEngines, { ...copyEngine, isPlainText: false }]);
  await options.waitForFunction(async () => (await browser.runtime.sendMessage({ type: 'getPopupSettings' })).settings.searchEngines.some(engine => engine.uniqueId === 'copy' && engine.isPlainText === false));
  await send('engineClick', { engineId: 'copy', selection: 'Bold word link', href: existing.url(), openingBehaviour: 'this-tab' });
  await options.waitForTimeout(200);
  await existing.keyboard.press('Escape');
  await existing.locator('#richpaste').click();
  await existing.keyboard.press('Control+v');
  const pastedHtml = await existing.locator('#richpaste').innerHTML();
  assert(/<(b|strong)[\s>]/i.test(pastedHtml), `Expected formatting to survive paste, got: ${pastedHtml}`);
  assert(pastedHtml.includes('/rich-link'), `Expected an absolute link in pasted HTML, got: ${pastedHtml}`);
  await existing.evaluate(() => { document.querySelector('#richpaste').innerHTML = ''; });
  record('content-script rich-text copy keeps formatting and absolute links');
  await options.evaluate(engines => browser.storage.local.set({ searchEngines: engines }), settings.searchEngines);
  await existing.goto(origin + '/plain');
  await existing.bringToFront();
  await select(existing);
  record('popup also works on an ordinary page without CSP');
  const groupSettings = [
    { type: 'custom', uniqueId: 'enabled-child', name: 'Enabled child', searchUrl: `${origin}/search?q={searchTerms}`, iconUrl: '', isEnabled: true, isEnabledInContextMenu: false },
    { type: 'custom', uniqueId: 'disabled-child', name: 'Disabled child', searchUrl: `${origin}/search?q={searchTerms}`, iconUrl: '', isEnabled: false, isEnabledInContextMenu: false },
    { type: 'group', uniqueId: 'group-disabled', name: 'Group with disabled child', enginesUniqueIds: ['disabled-child', 'enabled-child'], iconUrl: '', isEnabled: true, isEnabledInContextMenu: false },
  ];
  await options.evaluate(engines => browser.storage.local.set({ searchEngines: engines }), groupSettings);
  await options.waitForFunction(async () => (await browser.runtime.sendMessage({ type: 'getPopupSettings' })).settings.groupChildEngines?.some(engine => engine.uniqueId === 'disabled-child'));
  await existing.reload();
  await existing.bringToFront();
  await select(existing);
  const groupPoint = await options.evaluate(async tabId => (await chrome.scripting.executeScript({ target: { tabId }, func: () => {
    const popup = document.querySelector('sss-popup');
    const group = popup.content.querySelector('.sss-engine-group');
    if (!group) return null;
    const rect = group.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  } }))[0].result, fixtureTab);
  assert(groupPoint, 'Expected the group icon in the popup');
  await existing.mouse.click(groupPoint.x, groupPoint.y);
  let menuLabels = [];
  for (let attempt = 0; attempt < 80; attempt++) {
    menuLabels = await options.evaluate(async tabId => (await chrome.scripting.executeScript({ target: { tabId }, func: () => {
      const popup = document.querySelector('sss-popup');
      const menu = popup.content.querySelector('.sss-dropdown-menu');
      return menu ? [...menu.querySelectorAll('.sss-menu-label')].map(label => label.textContent) : [];
    } }))[0].result, fixtureTab);
    if (menuLabels.includes('Disabled child')) break;
    await delay(50);
  }
  assert(menuLabels.includes('Disabled child'), `Expected disabled child in group menu, got: ${JSON.stringify(menuLabels)}`);
  assert(menuLabels.includes('Enabled child'));
  record('disabled engines still appear inside group dropdown menus');
  await existing.keyboard.press('Escape');
  await options.evaluate(engines => browser.storage.local.set({ searchEngines: engines }), settings.searchEngines);
  await options.waitForFunction(async () => (await browser.runtime.sendMessage({ type: 'getPopupSettings' })).settings.searchEngines.length === 3);
  await existing.reload();
  await existing.bringToFront();
  const sessions = await context.newCDPSession(existing);
  const workerVersions = [];
  sessions.on('ServiceWorker.workerVersionUpdated', event => workerVersions.push(...event.versions));
  await sessions.send('ServiceWorker.enable');
  await sessions.send('ServiceWorker.stopAllWorkers');
  await delay(100);
  assert(workerVersions.some(version => version.scriptURL.startsWith(`chrome-extension://${id}/`) && version.runningStatus === 'stopped'));
  // No worker.evaluate or worker DevTools session is used for the wake-up request.
  const woke = await send('getPopupSettings');
  assert.equal(woke.settings.searchEngines[0].uniqueId, 'local');
  await search(settings.searchEngines[0]);
  record('first settings request and search succeed after forced worker stop');
  if (process.env.SSS_NATIVE_MENU) {
    await existing.goto(origin + '/native-menu');
    await existing.bringToFront();
    await select(existing);
    const count = requests.length;
    await existing.keyboard.press('Escape');
    await existing.locator('#selection').click({ button: 'right', position: { x: 25, y: 8 } });
    console.log('WAITING FOR NATIVE CONTEXT MENU CLICK');
    for (let attempt = 0; attempt < 2400 && !requests.slice(count).some(url => url.startsWith('/search?q=')); attempt++) await delay(50);
    assert(requests.slice(count).some(url => url.startsWith('/search?q=')), 'Native menu did not execute a search');
    record('actual native context-menu click opens a custom search');
  }
  for (const openingBehaviour of ['this-tab', 'new-tab', 'new-bg-tab', 'new-tab-next', 'new-bg-tab-next', 'new-window', 'new-bg-window']) {
    await existing.bringToFront();
    await search(settings.searchEngines[0], 'opening', openingBehaviour);
  }
  record('all seven result-opening modes create or update real tabs/windows');
  // Website blocklist: a same-document (SPA) navigation onto a blocked path disables both the popup and
  // the always-on engine shortcuts; navigating back re-enables them.
  const setAndWait = async changes => {
    await options.evaluate(changes => browser.storage.local.set(changes), changes);
    await options.waitForFunction(async changes => {
      const { settings } = await browser.runtime.sendMessage({ type: 'getPopupSettings' });
      return Object.entries(changes).every(([key, value]) => settings[key] === value);
    }, changes);
    await options.waitForTimeout(200);
  };
  await existing.goto(origin + '/plain');
  await existing.bringToFront();
  await select(existing);
  await setAndWait({ websiteBlocklist: `${new URL(origin).host}/spa-blocked*`, useEngineShortcutWithoutPopup: true });
  await existing.evaluate(() => history.pushState({}, '', '/spa-blocked/page'));
  await options.waitForTimeout(300);
  await existing.locator('#selection').dblclick({ position: { x: 25, y: 8 } });
  baseline = requests.length;
  await existing.keyboard.press('g');
  await options.waitForTimeout(300);
  assert.equal(requests.length, baseline, 'blocked page must not run engine shortcuts');
  assert.equal(await existing.evaluate(() => getSelection().toString().length > 0), true);
  assert.equal(await options.evaluate(async tabId => (await chrome.scripting.executeScript({ target: { tabId }, func: () => {
    const popup = document.querySelector('sss-popup');
    return !!popup && popup.isShown();
  } }))[0].result, fixtureTab), false, 'blocked page must not show the popup');
  await existing.evaluate(() => history.pushState({}, '', '/plain'));
  await options.waitForTimeout(300);
  await select(existing);
  record('website blocklist wildcards apply after SPA navigation and also block engine shortcuts');
  await setAndWait({ websiteBlocklist: '', useEngineShortcutWithoutPopup: settings.useEngineShortcutWithoutPopup });
  const layoutSettings = structuredClone(data.defaultSettings);
  layoutSettings.popupDelay = 0;
  layoutSettings.popupAnimationDuration = 0;
  const applyLayout = async value => {
    await options.evaluate(settings => browser.storage.local.set(settings), value);
    await send('getPopupSettings');
    await existing.goto(origin + '/layout');
    await existing.bringToFront();
    await select(existing);
  };
  const popupMetrics = () => options.evaluate(async tabId => (await chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    func: () => {
      const popup = document.querySelector('sss-popup');
      const style = getComputedStyle(popup.content);
      const inputStyle = getComputedStyle(popup.inputField);
      const bounds = popup.content.getBoundingClientRect();
      const icons = Array.from(popup.enginesContainer.children, item => item.querySelector('img') || item);
      return {
        background: style.backgroundColor, text: style.color,
        inputBackground: inputStyle.backgroundColor, inputText: inputStyle.color,
        actionFilter: getComputedStyle(icons[0]).filter,
        brandFilter: getComputedStyle(icons.find(icon => !icon.classList.contains('sss-action-icon'))).filter,
        rows: new Set(icons.map(icon => Math.round(icon.getBoundingClientRect().top))).size,
        engineSizes: icons.filter(icon => !icon.classList.contains('sss-action-icon')).map(icon => ({ width: icon.naturalWidth, height: icon.naturalHeight })),
        left: bounds.left, right: bounds.right, top: bounds.top, width: bounds.width, height: bounds.height,
        viewport: document.documentElement.clientWidth,
      };
    },
  }))[0].result, fixtureTab);
  const brightness = color => {
    const components = color.match(/[\d.]+/g);
    assert(components && components.length >= 3, `Expected a resolved RGB color: ${color}`);
    let channels = components.slice(0, 3).map(Number);
    if (color.trim().startsWith('color(')) channels = channels.map(value => value * 255);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  await existing.emulateMedia({ colorScheme: 'dark' });
  await applyLayout(layoutSettings);
  let metrics = await popupMetrics();
  assert(brightness(metrics.background) < 70 && brightness(metrics.inputBackground) < 90, JSON.stringify(metrics));
  assert(brightness(metrics.text) > 200 && brightness(metrics.inputText) > 200);
  assert.equal(metrics.actionFilter, 'invert(1)');
  assert.equal(metrics.brandFilter, 'none');
  assert.equal(metrics.rows, 1, 'All default engines, including Google Translate, must fit one row');
  await existing.screenshot({ path: path.join(results, 'popup-dark.png'), clip: { x: 0, y: 0, width: Math.ceil(metrics.right + 10), height: Math.ceil(metrics.top + metrics.height + 15) } });
  record('default popup, input and action icons are dark; all default engines fit one row');
  await existing.emulateMedia({ colorScheme: 'light' });
  for (let attempt = 0; attempt < 100; attempt++) {
    metrics = await popupMetrics();
    if (brightness(metrics.background) > 230) break;
    await delay(50);
  }
  assert(brightness(metrics.background) > 230 && brightness(metrics.inputBackground) > 180, JSON.stringify(metrics));
  assert(brightness(metrics.background) - brightness(metrics.inputBackground) > 15, JSON.stringify(metrics));
  assert(brightness(metrics.inputText) < 60);
  assert.equal(metrics.actionFilter, 'none');
  assert.equal(metrics.rows, 1);
  await existing.screenshot({ path: path.join(results, 'popup-light.png'), clip: { x: 0, y: 0, width: Math.ceil(metrics.right + 10), height: Math.ceil(metrics.top + metrics.height + 15) } });
  record('an open popup follows a system theme change back to light');
  await applyLayout({ ...layoutSettings, popupInputColor: '#123456' });
  const customInput = await popupMetrics();
  let customChannels = (customInput.inputBackground.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  if (customInput.inputBackground.trim().startsWith('color(')) customChannels = customChannels.map(value => value * 255);
  assert(customChannels.length === 3 && Math.abs(customChannels[0] - 18) < 12 && Math.abs(customChannels[1] - 52) < 12 && Math.abs(customChannels[2] - 86) < 12, customInput.inputBackground);
  await applyLayout(layoutSettings);
  record('custom input field color applies to the popup input');
  await existing.emulateMedia({ colorScheme: 'dark' });
  for (const background of ['white', '#ffffffff', 'rgb(255, 255, 255)', null]) {
    await applyLayout({ ...layoutSettings, popupBackgroundColor: background });
    assert(brightness((await popupMetrics()).background) < 70);
  }
  record('equivalent default white colors and missing background values use the dark palette');
  await applyLayout({ ...layoutSettings, popupBackgroundColor: '#123456', popupHighlightColor: '#ff8800' });
  assert.equal((await popupMetrics()).background, 'rgb(18, 52, 86)');
  record('explicit custom popup colors are preserved in dark mode');
  await applyLayout({ ...layoutSettings, useSingleRow: false, nPopupIconsPerRow: 4 });
  assert((await popupMetrics()).rows > 1);
  record('explicit multirow layout remains supported');
  await existing.setViewportSize({ width: 320, height: 640 });
  const manyEngines = Array.from({ length: 4 }, (_, group) => layoutSettings.searchEngines.map(engine => ({ ...engine, uniqueId: engine.uniqueId + '-' + group }))).flat();
  await applyLayout({ ...layoutSettings, searchEngines: manyEngines });
  metrics = await popupMetrics();
  assert(metrics.rows > 1);
  assert(metrics.left >= 4 && metrics.right <= metrics.viewport - 4, JSON.stringify(metrics));
  await existing.screenshot({ path: path.join(results, 'popup-narrow.png') });
  record('many engines wrap inside a narrow viewport without horizontal overflow');
  await existing.evaluate(() => { document.body.style.height = '200vh'; });
  await existing.keyboard.press('Escape');
  await select(existing);
  metrics = await popupMetrics();
  assert(metrics.left >= 4 && metrics.right <= metrics.viewport - 4, JSON.stringify(metrics));
  assert.equal(await existing.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false);
  record('a vertical scrollbar does not make the popup overflow horizontally');
  await existing.setViewportSize({ width: 1280, height: 720 });
  await applyLayout({ ...layoutSettings, searchEngines: layoutSettings.searchEngines.map(engine => ({ ...engine, isEnabled: true })) });
  for (let attempt = 0; attempt < 100; attempt++) {
    metrics = await popupMetrics();
    if (metrics.engineSizes.every(size => size.width >= 96 && size.height >= 96)) break;
    await delay(50);
  }
  assert.equal(metrics.engineSizes.length, 29);
  assert(metrics.engineSizes.every(size => size.width >= 96 && size.height >= 96), JSON.stringify(metrics.engineSizes));
  assert(Math.abs(await existing.evaluate(() => devicePixelRatio) - 2) < 0.01);
  await existing.screenshot({ path: path.join(results, 'popup-hidpi-icons.png'), clip: { x: 0, y: 0, width: Math.ceil(metrics.right + 10), height: Math.ceil(metrics.top + metrics.height + 15) } });
  record('all default engine icons, including disabled defaults, load at 96px+ on a 2x display');
  await options.reload();
  await options.bringToFront();
  const googleIndex = layoutSettings.searchEngines.findIndex(engine => engine.name === 'Google');
  const googleIconField = options.locator('#engines > .engine-table-row').nth(googleIndex).locator('.engine-icon-link input');
  if (!await googleIconField.isVisible()) await options.locator('.nav-item[data-section="section_searchEngines"]').click();
  await googleIconField.fill('');
  await googleIconField.press('Tab');
  await delay(250);
  await send('getPopupSettings');
  const resetGoogle = await options.evaluate(async () => (await browser.storage.local.get('searchEngines')).searchEngines.find(engine => engine.name === 'Google'));
  assert.equal(resetGoogle.iconUrl, layoutSettings.searchEngines[googleIndex].iconUrl);
  record('clearing a default icon field restores its high-resolution URL');
  const iconUrl = origin + '/large-icon.png';
  await options.evaluate(({ settings, iconUrl }) => browser.storage.local.set({ ...settings, searchEngines: [{ type: 'custom', uniqueId: 'large-icon', name: 'Large icon', searchUrl: 'https://example.invalid/?q={searchTerms}', iconUrl, isEnabled: true, isEnabledInContextMenu: true }] }), { settings: layoutSettings, iconUrl });
  await options.reload();
  await options.bringToFront();
  let downloaded;
  for (let attempt = 0; attempt < 100; attempt++) {
    downloaded = await options.evaluate(async iconUrl => (await browser.storage.local.get('searchEnginesCache')).searchEnginesCache[iconUrl], iconUrl);
    if (downloaded?.startsWith('data:image/png;base64,')) break;
    await delay(50);
  }
  assert(downloaded?.startsWith('data:image/png;base64,'));
  const cachedPng = Buffer.from(downloaded.split(',')[1], 'base64');
  assert.equal(cachedPng.readUInt32BE(16), 192);
  assert.equal(cachedPng.readUInt32BE(20), 192);
  record('downloaded high-resolution icons are cached at 192px instead of 48px');
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(runtimeErrors, []);
  await fs.writeFile(path.join(results, 'chrome.json'), JSON.stringify({ browser: context.browser().version(), extensionId: id, checks, pageErrors, runtimeErrors, workerStopObserved: true }, null, 2));
} finally {
  await context?.close();
  await new Promise(resolve => server.close(resolve));
  // Both directories were created by this invocation, never a user's browser profile.
  if (profile.startsWith(path.join(os.tmpdir(), 'sss-chrome-'))) await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  if (unpacked.startsWith(results + path.sep + 'unpacked-')) await fs.rm(unpacked, { recursive: true, force: true });
}
