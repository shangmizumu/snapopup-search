import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import { chromium } from 'playwright';

const root = path.resolve(import.meta.dirname, '..');
execFileSync(process.execPath, ['scripts/build.mjs', 'chrome'], { cwd: root, stdio: 'pipe' });
const read = name => fs.readFileSync(path.join(root, 'dist/chrome', name), 'utf8');
class Event {
  listeners = [];
  addListener = fn => this.listeners.push(fn);
  removeListener = fn => { this.listeners = this.listeners.filter(listener => listener !== fn); };
  hasListener = fn => this.listeners.includes(fn);
  emit(...args) { for (const listener of this.listeners) listener(...args); }
}
function background(initial = {}, gate = Promise.resolve()) {
  let storage = structuredClone(initial);
  const created = [], menus = new Map(), injections = [], tabMessages = [];
  const onMessage = new Event(), onChanged = new Event();
  const browser = {
    runtime: { id: 'test', getManifest: () => ({ manifest_version: 3 }), getURL: name => `chrome-extension://test/${name}`, onMessage, onInstalled: new Event(), onStartup: new Event() },
    storage: { onChanged, local: {
      get: async () => { await gate; return structuredClone(storage); },
      set: async settings => {
        const changes = {};
        for (const key of Object.keys(settings)) {
          const next = structuredClone(settings[key]);
          if (JSON.stringify(next) !== JSON.stringify(storage[key])) changes[key] = { oldValue: storage[key], newValue: next };
        }
        Object.assign(storage, structuredClone(settings));
        if (Object.keys(changes).length > 0) onChanged.emit(changes, 'local');
      }
    } },
    contextMenus: { onClicked: new Event(), removeAll: async () => menus.clear(), create: (options, done) => {
      assert(options.id !== undefined); assert(!('icons' in options));
      assert(!menus.has(options.id), 'duplicate menu id'); menus.set(options.id, options); done(); return options.id;
    } },
    commands: { onCommand: new Event() }, webNavigation: { onDOMContentLoaded: new Event(), onHistoryStateUpdated: new Event(), onReferenceFragmentUpdated: new Event() },
    tabs: { query: async () => [{ id: 1, index: 0, windowId: 1, url: 'https://fixture.test/', active: true }],
      get: async () => ({ id: 1, url: 'https://fixture.test/' }),
      create: async options => { created.push(options); return { id: created.length + 1, index: 0, windowId: 1 }; },
      update: async (id, options) => { created.push(options); return { id }; },
      sendMessage: async (tabId, message, options) => { tabMessages.push({ tabId, message, options }); return 'alive'; }, remove: async () => {},
    },
    windows: { create: async options => { created.push(options); return { id: 1 }; } },
  };
  const context = vm.createContext({ browser, chrome: { scripting: { executeScript: async options => { injections.push(options); return [{ frameId: 0, result: true }]; } } },
    console, URL, URLSearchParams, AbortController, atob, navigator: {}, setTimeout, clearTimeout });
  for (const name of ['libs/iconv-lite.js', 'browser-compat.js', 'network.js', 'search-variable-modifications.js', 'search-results.js', 'translate.js', 'ai.js', 'swift-selection-search.js']) vm.runInContext(read(name), context, { filename: name });
  const optionsPage = { id: 'test', url: 'chrome-extension://test/settings/settings.html' };
  const message = (type, extra = {}, sender = optionsPage) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`No response to ${type}`)), 5000);
    const handled = onMessage.listeners[0]({ type, ...extra }, sender, response => { clearTimeout(timer); resolve(response); });
    if (handled !== true) { clearTimeout(timer); resolve(undefined); }
  });
  return { browser, context, created, menus, injections, tabMessages, message, stored: () => storage };
}
const contentScript = { id: 'test', url: 'https://fixture.test/', tab: { id: 1 } };
const custom = (id = 'local') => ({ uniqueId: id, type: 'custom', name: id, searchUrl: 'https://results.test/?q={searchTerms}', isEnabled: true, isEnabledInContextMenu: true, iconUrl: '' });

test('existing search-variable examples run as automated assertions', () => {
  const output = [];
  const context = vm.createContext({ console: { log: text => output.push(text) },
    document: { body: { appendChild() {} }, createTextNode() {}, createElement() {} } });
  vm.runInContext(read('search-variable-modifications.js'), context);
  const code = ts.transpileModule(fs.readFileSync(path.join(root, 'tests/tests.ts'), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2015 } }).outputText;
  vm.runInContext(code, context);
  assert(output.some(line => line.startsWith('/////////////')));
  assert.deepEqual(output.filter(line => line.startsWith('FAIL')), []);
});

test('wake-up listeners exist before asynchronous initialization; concurrent requests receive settings', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const bg = background({}, gate);
  assert.equal(bg.browser.commands.onCommand.listeners.length, 1);
  assert.equal(bg.browser.webNavigation.onDOMContentLoaded.listeners.length, 1);
  assert.equal(bg.browser.contextMenus.onClicked.listeners.length, 1);
  let responded = false;
  const first = bg.message('getPopupSettings').then(value => { responded = true; return value; });
  const second = bg.message('getDataForSettingsPage');
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(responded, false);
  release();
  assert((await first).settings.searchEngines.length > 0);
  assert((await second).defaultSettings.searchEngines.length > 0);
  assert(bg.menus.size > 0);
});

test('Firefox-only engines survive import but never appear or execute, including in cyclic groups', async () => {
  const bg = background();
  const defaults = (await bg.message('getDataForSettingsPage')).defaultSettings;
  const firefox = { ...custom('firefox'), type: 'browser-search-api' };
  const group = { ...custom('group'), type: 'group', enginesUniqueIds: ['firefox', 'missing', 'group', 'local'] };
  await bg.browser.storage.local.set({ ...defaults, searchEngines: [firefox, custom(), group] });
  const popup = await bg.message('getPopupSettings');
  assert.deepEqual(Array.from(popup.settings.searchEngines, engine => engine.uniqueId), ['local', 'group']);
  assert.equal(bg.stored().searchEngines[0].type, 'browser-search-api');
  assert(!Array.from(bg.menus.values()).some(menu => menu.title === 'firefox'));
  const click = (engineId, selection) => bg.message('engineClick', { engineId, selection, href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab' }, contentScript);
  await click('firefox', 'hello');
  assert.equal(bg.created.length, 0);
  await click('group', 'hello world');
  assert.equal(bg.created.at(-1).url, 'https://results.test/?q=hello%20world');
  const count = bg.created.length;
  await bg.browser.storage.local.set({ searchEngines: [firefox, custom(), group, { ...group, uniqueId: 'empty', enginesUniqueIds: ['firefox'] }] });
  await click('empty', 'hello');
  await click('local', '  ');
  assert.equal(bg.created.length, count);
});

test('search substitutions and non-UTF8 encodings execute through the real background', async () => {
  const bg = background();
  const defaults = (await bg.message('getDataForSettingsPage')).defaultSettings;
  await bg.browser.storage.local.set({ ...defaults, searchEngines: [
    { ...custom('site'), searchUrl: 'https://results.test/?q={searchTerms}&site={hostname}' }, { ...custom('sjis'), encoding: 'shiftjis' }] });
  await bg.message('engineClick', { engineId: 'site', selection: ' a b\n', href: 'https://fixture.test/path', openingBehaviour: 'new-bg-tab' }, contentScript);
  assert.equal(bg.created.at(-1).url, 'https://results.test/?q=a%20b&site=fixture.test');
  await bg.message('engineClick', { engineId: 'sjis', selection: '日本語', href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab' }, contentScript);
  assert.equal(bg.created.at(-1).url, 'https://results.test/?q=%93%FA%96%7B%8C%EA');
});

test('content scripts cannot supply engine definitions, unknown behaviours or settings-page requests', async () => {
  const bg = background();
  const defaults = (await bg.message('getDataForSettingsPage')).defaultSettings;
  await bg.browser.storage.local.set({ ...defaults, searchEngines: [custom(), { ...custom('off'), isEnabled: false }] });
  const forged = { ...custom('local'), searchUrl: 'https://attacker.test/?q={searchTerms}', discardOnOpen: true };
  const click = extra => bg.message('engineClick', { selection: 'secret', href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab', ...extra }, contentScript);
  await click({ engine: forged });
  await click({ engineId: 'missing' });
  await click({ engineId: 'off' });
  await click({ engineId: '__proto__' });
  await click({ engineId: 'local', openingBehaviour: 'javascript:alert(1)' });
  await click({ engineId: 'local', href: 'not a url' });
  assert.equal(bg.created.length, 0);
  await click({ engineId: 'local', engine: forged });
  assert.equal(bg.created.at(-1).url, 'https://results.test/?q=secret');
  for (const type of ['getDataForSettingsPage', 'runBackwardsCompatibilityUpdates', 'generateUniqueEngineId']) {
    assert.equal(await bg.message(type, { settings: { searchEngines: [] } }, contentScript), undefined, type);
  }
  assert.equal(await bg.message('getPopupSettings', {}, { id: 'other-extension', url: 'https://fixture.test/' }), undefined);
  assert.equal((await bg.message('getPopupSettings', {}, contentScript)).settings.searchEngines.length, 1);
});

test('website blocklist expands every wildcard and is re-checked after same-document navigation', async () => {
  const bg = background();
  const defaults = (await bg.message('getDataForSettingsPage')).defaultSettings;
  await bg.browser.storage.local.set({ ...defaults, websiteBlocklist: ['*.example.com/*', '*bank*', 'exact.test', '/^regex\\.test\\/private/'].join('\n') });
  await bg.message('getPopupSettings');
  const blocked = async url => {
    bg.tabMessages.length = 0;
    bg.browser.webNavigation.onHistoryStateUpdated.listeners[0]({ tabId: 7, frameId: 0, url });
    await new Promise(resolve => setTimeout(resolve, 10));
    const activation = bg.tabMessages.find(entry => entry.message.type === 'activate');
    assert(activation, url);
    assert.equal(activation.tabId, 7);
    assert.equal(Object.keys(activation.options).length, 0);	// no frameId: every frame of the tab
    return activation.message.isPageBlocked;
  };
  assert.equal(await blocked('https://www.example.com/inbox'), true);
  assert.equal(await blocked('https://mybank.com/login'), true);
  assert.equal(await blocked('https://exact.test/anything'), true);
  assert.equal(await blocked('https://regex.test/private/x'), true);
  assert.equal(await blocked('https://example.com/'), false);
  assert.equal(await blocked('https://regex.test/public'), false);
  bg.tabMessages.length = 0;
  bg.browser.webNavigation.onReferenceFragmentUpdated.listeners[0]({ tabId: 7, frameId: 3, url: 'https://www.example.com/#x' });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(bg.tabMessages.length, 0, 'subframe navigations do not re-activate the tab');
});

test('rapid settings writes serialize menu rebuilding and worker recreation restores saved state', async () => {
  const bg = background();
  const defaults = (await bg.message('getDataForSettingsPage')).defaultSettings;
  await Promise.all(['one', 'two', 'three'].map(id => bg.browser.storage.local.set({ ...defaults, searchEngines: [custom(id)] })));
  assert.equal((await bg.message('getPopupSettings')).settings.searchEngines[0].uniqueId, 'three');
  assert.equal(Array.from(bg.menus.values()).filter(menu => menu.title === 'three').length, 1);
  const restored = background(bg.stored());
  assert.equal((await restored.message('getPopupSettings')).settings.searchEngines[0].uniqueId, 'three');
});

test('context-menu listener restores the selected engine and uses the default mouse button', async () => {
  const bg = background();
  const defaults = (await bg.message('getDataForSettingsPage')).defaultSettings;
  await bg.browser.storage.local.set({ ...defaults, contextMenuItemBehaviour: 'new-bg-tab', searchEngines: [custom()] });
  await bg.browser.contextMenus.onClicked.listeners[0]({ menuItemId: '0', selectionText: 'menu search', pageUrl: 'https://fixture.test/' }, { id: 1 });
  assert.equal(bg.created.at(-1).url, 'https://results.test/?q=menu%20search');
});

test('context-menu left/middle/right mouse buttons each honor their own behaviour setting', async () => {
  const bg = background();
  const defaults = (await bg.message('getDataForSettingsPage')).defaultSettings;
  await bg.browser.storage.local.set({ ...defaults, searchEngines: [custom()],
    contextMenuItemBehaviour: 'new-bg-tab',
    contextMenuItemMiddleButtonBehaviour: 'new-window',
    contextMenuItemRightButtonBehaviour: 'new-tab-next' });
  const click = button => bg.browser.contextMenus.onClicked.listeners[0]({ menuItemId: '0', selectionText: 'menu search', pageUrl: 'https://fixture.test/', button }, { id: 1 });

  await click(0);
  assert.equal(bg.created.at(-1).url, 'https://results.test/?q=menu%20search');
  assert.equal(bg.created.at(-1).active, false);
  assert.equal(bg.created.at(-1).openerTabId, 1);
  await click(undefined);	// browsers without a button field behave like a left click
  assert.equal(bg.created.at(-1).active, false);
  await click(1);
  assert.equal(bg.created.at(-1).url, 'https://results.test/?q=menu%20search');	// windows.create (new window)
  assert.deepEqual(Object.keys(bg.created.at(-1)), ['url']);
  await click(2);
  assert.equal(bg.created.at(-1).url, 'https://results.test/?q=menu%20search');
  assert.equal(bg.created.at(-1).index, 1);
  assert.equal(bg.created.at(-1).openerTabId, 1);
  await click('2');	// string values are normalised as well
  assert.equal(bg.created.at(-1).index, 1);
});

test('new popup settings are created and legacy visual-style values are migrated on load', async () => {
  const fresh = background();
  const defaults = (await fresh.message('getDataForSettingsPage')).defaultSettings;
  assert.equal(defaults.popupAnimationDuration, 150);
  assert.equal(defaults.popupVisualStyle, 'm3-glass');
  assert.equal(defaults.popupAnimationEasing, 'ease-out-quint');
  assert.equal(defaults.popupMaxLifetimeSeconds, 30);
  assert.equal(defaults.popupShadowEnabled, true);
  assert.equal(defaults.adaptHighlightColorToPageTheme, false);

  const legacy = { ...defaults, popupVisualStyle: 'expressive', popupAnimationDuration: 100 };
  for (const key of ['popupAnimationEasing', 'popupAnimationCustomEasing', 'popupMaxLifetimeSeconds', 'popupShadowEnabled', 'adaptHighlightColorToPageTheme']) delete legacy[key];
  const upgraded = background(legacy);
  const settings = (await upgraded.message('getPopupSettings')).settings;
  assert.equal(settings.popupVisualStyle, 'm3-glass');
  assert.equal(settings.popupAnimationDuration, 150);
  assert.equal(settings.popupAnimationEasing, 'ease-out-quint');
  assert.equal(settings.popupAnimationCustomEasing, 'cubic-bezier(0.22, 1, 0.36, 1)');
  assert.equal(settings.popupMaxLifetimeSeconds, 30);
  assert.equal(settings.popupShadowEnabled, true);
  assert.equal(settings.adaptHighlightColorToPageTheme, false);
  assert.equal(upgraded.stored().popupVisualStyle, 'm3-glass');

  const classic = background({ ...defaults, popupVisualStyle: 'classic', popupMaxLifetimeSeconds: -5 });
  const migrated = (await classic.message('getPopupSettings')).settings;
  assert.equal(migrated.popupVisualStyle, 'glass');
  assert.equal(migrated.popupMaxLifetimeSeconds, 30);
});

test('glass blur amount defaults, migrates and is clamped to 0-64', async () => {
  const fresh = background();
  const defaults = (await fresh.message('getDataForSettingsPage')).defaultSettings;
  assert.equal(defaults.popupBlurAmount, 24);

  const legacy = { ...defaults, popupVisualStyle: 'glass' };
  delete legacy.popupBlurAmount;
  const upgraded = background(legacy);
  assert.equal((await upgraded.message('getPopupSettings')).settings.popupBlurAmount, 24);

  assert.equal((await background({ ...defaults, popupBlurAmount: 'abc' }).message('getPopupSettings')).settings.popupBlurAmount, 24);
  assert.equal((await background({ ...defaults, popupBlurAmount: -5 }).message('getPopupSettings')).settings.popupBlurAmount, 0);
  assert.equal((await background({ ...defaults, popupBlurAmount: 999 }).message('getPopupSettings')).settings.popupBlurAmount, 64);
  assert.equal((await background({ ...defaults, popupBlurAmount: 37 }).message('getPopupSettings')).settings.popupBlurAmount, 37);
});

test('image search settings migrate and {imageUrl} requests are validated by the real background', async () => {
  const fresh = background();
  const defaults = (await fresh.message('getDataForSettingsPage')).defaultSettings;
  assert.equal(defaults.enableImageSearch, true);
  assert.equal(defaults.imageSearchEngines.length, 7);
  assert.deepEqual(Array.from(defaults.imageSearchEngines, engine => engine.id),
    ['google-lens', 'baidu-image', 'yahoo-images', 'bing-visual', 'yandex-images', 'tineye', 'saucenao']);
  assert.deepEqual(Array.from(defaults.imageSearchEngines.filter(engine => engine.isEnabled), engine => engine.id),
    ['google-lens', 'baidu-image', 'yahoo-images']);
  assert(defaults.imageSearchEngines.every(engine => engine.searchUrl.includes('{imageUrl}') && !engine.searchUrl.includes('%s')));
  assert.equal(new Set(defaults.imageSearchEngines.map(engine => engine.iconPath)).size, 7);
  assert(defaults.imageSearchEngines.every(engine => engine.iconPath.startsWith('res/image-search-icons/')));

  // Older settings without the new fields get the defaults.
  const legacy = { ...defaults };
  delete legacy.enableImageSearch;
  delete legacy.imageSearchEngines;
  const upgraded = background(legacy);
  const migrated = (await upgraded.message('getPopupSettings')).settings;
  assert.equal(migrated.enableImageSearch, true);
  assert.equal(migrated.imageSearchEngines.length, 7);

  // Partial engine lists keep custom engines, drop duplicates, and append missing built-ins disabled.
  const customImage = { id: 'custom-image', name: 'Custom image', searchUrl: 'https://img.test/?a={imageUrl}&b={imageUrl}', iconPath: 'res/image-search-icons/tineye.svg', isEnabled: true };
  const partial = background({ ...defaults, imageSearchEngines: [customImage, customImage, { id: '' }] });
  const partialSettings = (await partial.message('getPopupSettings')).settings;
  assert.equal(partialSettings.imageSearchEngines.length, 8);
  assert.equal(partialSettings.imageSearchEngines[0].id, 'custom-image');
  assert.equal(partialSettings.imageSearchEngines.find(engine => engine.id === 'google-lens').isEnabled, false);

  const click = (bg, extra) => bg.message('imageSearchClick', {
    engineId: 'custom-image',
    imageUrl: 'https://example.test/a b.png?x=1&y=2',
    openingBehaviour: 'new-bg-tab',
    ...extra,
  }, contentScript);

  await click(partial, {});
  assert.equal(partial.created.length, 1);
  assert.equal(partial.created.at(-1).url, 'https://img.test/?a=https%3A%2F%2Fexample.test%2Fa%20b.png%3Fx%3D1%26y%3D2&b=https%3A%2F%2Fexample.test%2Fa%20b.png%3Fx%3D1%26y%3D2');
  assert.equal(partial.created.at(-1).active, false);

  // Disabled built-ins, unsafe URLs, unknown ids and invalid opening behaviours are rejected.
  await click(partial, { engineId: 'google-lens' });
  await click(partial, { imageUrl: 'javascript:alert(1)' });
  await click(partial, { imageUrl: 'file:///etc/passwd' });
  await click(partial, { engineId: 'missing' });
  await click(partial, { openingBehaviour: 'not-a-behaviour' });
  assert.equal(partial.created.length, 1);

  // The feature switch disables execution even for an otherwise valid click.
  const disabled = background({ ...defaults, imageSearchEngines: [customImage], enableImageSearch: false });
  await click(disabled, {});
  assert.equal(disabled.created.length, 0);
});

test('multi-search long press opens every enabled search engine with the clicked one first', async () => {
  const bg = background();
  const defaults = (await bg.message('getDataForSettingsPage')).defaultSettings;
  const a = custom('a');
  const b = { ...custom('b'), searchUrl: 'https://b.test/?q={searchTerms}' };
  const c = { ...custom('c'), searchUrl: 'https://c.test/?q={searchTerms}', isEnabled: false };
  const d = { ...custom('d'), searchUrl: 'https://d.test/?q={searchTerms}' };
  await bg.browser.storage.local.set({ ...defaults, searchEngines: [a, b, c, d] });
  await bg.message('getPopupSettings');
  await bg.message('engineClick', {
    engineId: 'b', selection: 'hello world', href: 'https://fixture.test/', openingBehaviour: 'this-tab', multi: true,
  }, contentScript);
  assert.equal(bg.created.length, 3);
  assert.equal(bg.created[0].url, 'https://b.test/?q=hello%20world');
  assert.equal(bg.created[1].url, 'https://results.test/?q=hello%20world');
  assert.equal(bg.created[2].url, 'https://d.test/?q=hello%20world');
  assert.equal(bg.created[1].active, false);
  assert.equal(bg.created[2].active, false);

  // Explicitly selected long-press engines limit the other engines, while the clicked icon still runs first.
  bg.created.length = 0;
  await bg.browser.storage.local.set({ ...defaults, searchEngines: [a, b, c, d], multiSearchEngineIds: ['a'] });
  await bg.message('getPopupSettings');
  await bg.message('engineClick', {
    engineId: 'b', selection: 'custom set', href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab', multi: true,
  }, contentScript);
  assert.deepEqual(bg.created.map(option => option.url), [
    'https://b.test/?q=custom%20set',
    'https://results.test/?q=custom%20set',
  ]);

  // Long-pressing a group opens only all engines inside that group.
  bg.created.length = 0;
  const group = { ...custom('group'), type: 'group', enginesUniqueIds: ['a', 'c'] };
  await bg.browser.storage.local.set({ ...defaults, searchEngines: [a, b, c, d, group], multiSearchEngineIds: null });
  await bg.message('getPopupSettings');
  await bg.message('engineClick', {
    engineId: 'group', selection: 'group query', href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab', multi: true,
  }, contentScript);
  assert.deepEqual(bg.created.map(option => option.url), [
    'https://results.test/?q=group%20query',
    'https://c.test/?q=group%20query',
  ]);

  // Turning the long-press feature off makes a multi request behave like a normal single-engine click.
  bg.created.length = 0;
  await bg.browser.storage.local.set({ ...defaults, searchEngines: [a, b, d], longPressMultiSearchEnabled: false });
  await bg.message('getPopupSettings');
  await bg.message('engineClick', {
    engineId: 'b', selection: 'disabled multi', href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab', multi: true,
  }, contentScript);
  assert.deepEqual(bg.created.map(option => option.url), ['https://b.test/?q=disabled%20multi']);
});

test('multi image search long press opens every enabled image engine with the clicked one first', async () => {
  const bg = background();
  const defaults = (await bg.message('getDataForSettingsPage')).defaultSettings;
  const imageEngine = (id, enabled = true) => ({
    id, name: id, searchUrl: `https://${id}.test/?img={imageUrl}`, iconPath: 'res/image-search-icons/tineye.svg', isEnabled: enabled,
  });
  const first = imageEngine('first');
  const second = imageEngine('second');
  const third = imageEngine('third');
  const off = imageEngine('off', false);
  await bg.browser.storage.local.set({ ...defaults, enableImageSearch: true, imageSearchEngines: [first, second, third, off] });
  await bg.message('getPopupSettings');
  await bg.message('imageSearchClick', {
    engineId: 'second', imageUrl: 'https://example.test/a.png', openingBehaviour: 'this-tab', multi: true,
  }, contentScript);
  assert.equal(bg.created.length, 3);
  assert.equal(bg.created[0].url, 'https://second.test/?img=https%3A%2F%2Fexample.test%2Fa.png');
  assert.equal(bg.created[1].url, 'https://first.test/?img=https%3A%2F%2Fexample.test%2Fa.png');
  assert.equal(bg.created[2].url, 'https://third.test/?img=https%3A%2F%2Fexample.test%2Fa.png');
  assert.equal(bg.created[1].active, false);
  assert.equal(bg.created[2].active, false);

  // The global long-press switch also disables image-engine multi-search.
  bg.created.length = 0;
  await bg.browser.storage.local.set({ longPressMultiSearchEnabled: false });
  await bg.message('getPopupSettings');
  await bg.message('imageSearchClick', {
    engineId: 'second', imageUrl: 'https://example.test/a.png', openingBehaviour: 'this-tab', multi: true,
  }, contentScript);
  assert.equal(bg.created.length, 1);
  assert.equal(bg.created[0].url, 'https://second.test/?img=https%3A%2F%2Fexample.test%2Fa.png');
});

test('popup icon clicks default to a new tab next to the current one; the old default is migrated only once', async () => {
  const fresh = background();
  const defaults = (await fresh.message('getDataForSettingsPage')).defaultSettings;
  assert.equal(defaults.mouseLeftButtonBehaviour, 'new-tab-next');
  assert.equal(defaults.mouseRightButtonBehaviour, 'new-tab-next');
  assert.equal(defaults.mouseMiddleButtonBehaviour, 'new-bg-tab-next');

  // Older beta builds stored the fork default "this-tab" for both popup click settings.
  const old = background({ ...defaults, mouseLeftButtonBehaviour: 'this-tab', mouseRightButtonBehaviour: 'this-tab' });
  const migrated = (await old.message('getPopupSettings')).settings;
  assert.equal(migrated.mouseLeftButtonBehaviour, 'new-tab-next');
  assert.equal(migrated.mouseRightButtonBehaviour, 'new-tab-next');

  // Once migrated, deliberately choosing "this-tab" again must stick.
  const chosen = background({ ...old.stored(), mouseLeftButtonBehaviour: 'this-tab' });
  const kept = (await chosen.message('getPopupSettings')).settings;
  assert.equal(kept.mouseLeftButtonBehaviour, 'this-tab');
  assert.equal(kept.mouseRightButtonBehaviour, 'new-tab-next');
});

test('denied script injection is contained and does not break subsequent settings requests', async () => {
  const bg = background();
  await bg.message('getPopupSettings');
  bg.context.chrome.scripting.executeScript = async () => { throw new Error('Host permission denied'); };
  await bg.browser.webNavigation.onDOMContentLoaded.listeners[0]({ tabId: 1, frameId: 0 });
  assert((await bg.message('getPopupSettings')).settings.searchEngines.length > 0);
});

test('a failed settings refresh recovers on the next message and subsequent writes still run', async () => {
  const bg = background();
  const defaults = (await bg.message('getDataForSettingsPage')).defaultSettings;
  const get = bg.browser.storage.local.get;
  let fail = true;
  bg.browser.storage.local.get = async () => {
    if (fail) { fail = false; throw new Error('Transient storage failure'); }
    return get();
  };
  await bg.browser.storage.local.set({ ...defaults, searchEngines: [custom('recovered')] });
  const responses = await Promise.all([bg.message('getPopupSettings'), bg.message('getPopupSettings')]);
  for (const response of responses) assert.equal(response.settings.searchEngines[0].uniqueId, 'recovered');
  await bg.browser.storage.local.set({ searchEngines: [custom('next')] });
  assert.equal((await bg.message('getPopupSettings')).settings.searchEngines[0].uniqueId, 'next');
});

test('a failed first startup can retry without restarting the extension', async () => {
  const bg = background({}, Promise.reject(new Error('Initial storage failure')));
  await new Promise(resolve => setTimeout(resolve, 0));
  bg.browser.storage.local.get = async () => structuredClone(bg.stored());
  assert((await bg.message('getDataForSettingsPage')).defaultSettings.searchEngines.length > 0);
  assert((await bg.message('getPopupSettings')).settings.searchEngines.length > 0);
});

test('persistent startup failures return errors without unhandled rejections and can later recover', async () => {
  const bg = background({}, Promise.reject(new Error('Storage remains unavailable')));
  await new Promise(resolve => setTimeout(resolve, 0));
  const responses = await Promise.all([bg.message('getPopupSettings'), bg.message('getDataForSettingsPage')]);
  for (const response of responses) assert.match(response.error, /Storage remains unavailable/);
  assert.match((await bg.message('getPopupSettings')).error, /Storage remains unavailable/);
  bg.browser.storage.local.get = async () => structuredClone(bg.stored());
  assert((await bg.message('getPopupSettings')).settings.searchEngines.length > 0);
});

test('clipboard cleanup respects existing document ownership and menu arguments remain intact', async () => {
  const bg = background();
  await bg.message('getPopupSettings');
  const menu = { id: 'owned', title: 'Owned', icons: { '32': 'icon.png' } };
  await bg.context.BrowserCompat.createMenu(menu);
  assert.equal(menu.icons['32'], 'icon.png');
  const api = bg.context.chrome;
  let existing = true, created = 0, closed = 0;
  api.runtime = { getContexts: async () => existing ? [{}] : [] };
  api.offscreen = { createDocument: async () => { created++; }, closeDocument: async () => { closed++; } };
  bg.browser.runtime.sendMessage = async () => ({ ok: true });
  await bg.context.BrowserCompat.copyText('existing');
  assert.equal(created, 0);
  assert.equal(closed, 0);
  existing = false;
  await bg.context.BrowserCompat.copyText('new');
  assert.equal(created, 1);
  assert.equal(closed, 1);
  bg.browser.runtime.sendMessage = async () => { throw new Error('Copy failed'); };
  await assert.rejects(bg.context.BrowserCompat.copyText('failure'), /Copy failed/);
  assert.equal(closed, 2);
  bg.browser.runtime.sendMessage = async () => ({ ok: true });
  await bg.context.BrowserCompat.copyText('after failure');
  assert.equal(closed, 3);
});

test('all default engines have verified bundled icons and HTTPS source URLs', async () => {
  const bg = background();
  const defaults = (await bg.message('getDataForSettingsPage')).defaultSettings;
  const engines = defaults.searchEngines.filter(engine => engine.type === 'custom');
  assert.equal(engines.length, 29);
  assert.equal(new Set(engines.map(engine => engine.iconUrl)).size, 28);
  for (const engine of engines) {
    assert.equal(new URL(engine.iconUrl).protocol, 'https:');
    const cached = new URL(defaults.searchEnginesCache[engine.iconUrl]);
    assert(cached.pathname.startsWith('/res/default-engine-icons/'));
    const icon = fs.readFileSync(path.join(root, 'src', cached.pathname.slice(1)));
    if (cached.pathname.endsWith('.svg')) {
      assert.match(icon.toString('utf8'), /<svg[\s>]/);
      assert.match(icon.toString('utf8'), /viewBox=/);
    } else {
      assert.equal(icon.subarray(1, 4).toString(), 'PNG');
      assert(icon.readUInt32BE(16) >= 96 && icon.readUInt32BE(20) >= 96, engine.name);
    }
  }
});

test('legacy default icon URLs migrate without changing engine identities or customized records', async () => {
  const current = background();
  const settings = structuredClone((await current.message('getDataForSettingsPage')).defaultSettings);
  const oldIcons = {
    'www.bing.com': 'https://www.bing.com/sa/simg/favicon-2x.ico',
    'duckduckgo.com': 'https://duckduckgo.com/favicon.ico',
    'yandex.ru': 'https://yastatic.net/iconostasis/_/8lFaTHLDzmsEZz-5XaQg9iTWZGE.png',
    'www.baidu.com': 'https://www.baidu.com/favicon.ico',
    'www.youtube.com': 'https://www.youtube.com/yts/img/favicon_144-vfliLAfaB.png',
    'www.imdb.com': 'https://www.imdb.com/favicon.ico',
    'en.wikipedia.org': 'https://www.wikipedia.org/favicon.ico',
    'www.amazon.com': 'https://www.amazon.com/favicon.ico',
    'www.ebay.com': 'https://www.ebay.com/favicon.ico',
    'translate.google.com': 'https://translate.google.com/favicon.ico',
    'store.steampowered.com': 'https://store.steampowered.com/favicon.ico',
  };
  const expected = new Map();
  for (const engine of settings.searchEngines.filter(engine => engine.type === 'custom')) {
    expected.set(engine.uniqueId, engine.iconUrl);
    const url = new URL(engine.searchUrl);
    if (url.hostname === 'www.google.com') {
      engine.iconUrl = url.pathname.startsWith('/maps/')
        ? 'https://www.google.com/images/branding/product/ico/maps15_bnuw3a_32dp.ico'
        : 'https://www.google.com/favicon.ico';
    } else if (oldIcons[url.hostname]) {
      engine.iconUrl = oldIcons[url.hostname];
    }
    assert(engine.iconUrl, engine.name);
  }
  const google = settings.searchEngines.find(engine => engine.name === 'Google');
  const customizedIcon = { ...google, uniqueId: 'custom-icon', name: 'My Google', iconUrl: 'https://custom.test/icon.png' };
  const customizedSearch = { ...google, uniqueId: 'custom-search', searchUrl: 'https://custom.test/?q={searchTerms}' };
  settings.searchEngines.push(customizedIcon, customizedSearch);
  settings.searchEnginesCache = { [customizedIcon.iconUrl]: 'data:image/png;base64,user-icon', [customizedSearch.iconUrl]: 'data:image/png;base64,legacy-icon' };
  const before = structuredClone(settings.searchEngines);
  const migrated = background(settings);
  await migrated.message('getPopupSettings');
  const stored = migrated.stored();
  for (let index = 0; index < before.length; index++) {
    const original = before[index], actual = stored.searchEngines[index];
    const { iconUrl: originalIcon, ...originalFields } = original;
    const { iconUrl: actualIcon, ...actualFields } = actual;
    assert.deepEqual(actualFields, originalFields);
    if (expected.has(actual.uniqueId)) assert.equal(actual.iconUrl, expected.get(actual.uniqueId));
  }
  assert.equal(stored.searchEngines.at(-2).iconUrl, customizedIcon.iconUrl);
  assert.equal(stored.searchEngines.at(-1).iconUrl, customizedSearch.iconUrl);
  assert.equal(stored.searchEnginesCache[customizedIcon.iconUrl], 'data:image/png;base64,user-icon');
  assert.equal(stored.searchEnginesCache[customizedSearch.iconUrl], 'data:image/png;base64,legacy-icon');
  const restarted = background(stored);
  await restarted.message('getPopupSettings');
  assert.deepEqual(restarted.stored(), stored);
  const imported = await current.message('runBackwardsCompatibilityUpdates', { settings });
  assert.equal(imported.searchEngines.find(engine => engine.name === 'Google').iconUrl, expected.get(google.uniqueId));
  const migratedIconsSource = await current.message('runBackwardsCompatibilityUpdates', { settings: { ...structuredClone(settings), searchEngineIconsSource: 'favicon-kit' } });
  assert.equal(migratedIconsSource.searchEngineIconsSource, 'google');
});

test('popup border settings default, migrate and clamp width/color', async () => {
  const fresh = background();
  const defaults = (await fresh.message('getDataForSettingsPage')).defaultSettings;
  assert.equal(defaults.popupBorderWidth, 1);
  assert.equal(defaults.popupBorderFollowThemeColor, false);
  assert.equal(defaults.popupBorderColor, '#7E3FF1');
  assert.equal(defaults.popupHighlightColor, '#7E3FF1');

  const legacy = { ...defaults };
  delete legacy.popupBorderWidth;
  delete legacy.popupBorderFollowThemeColor;
  delete legacy.popupBorderColor;
  const migrated = (await background(legacy).message('getPopupSettings')).settings;
  assert.equal(migrated.popupBorderWidth, 1);
  assert.equal(migrated.popupBorderFollowThemeColor, false);
  assert.equal(migrated.popupBorderColor, '#7E3FF1');

  assert.equal((await background({ ...defaults, popupBorderWidth: 0 }).message('getPopupSettings')).settings.popupBorderWidth, 0);
  assert.equal((await background({ ...defaults, popupBorderWidth: 999 }).message('getPopupSettings')).settings.popupBorderWidth, 20);
  assert.equal((await background({ ...defaults, popupBorderWidth: 'bad' }).message('getPopupSettings')).settings.popupBorderWidth, 1);
  assert.equal((await background({ ...defaults, popupBorderColor: 'red' }).message('getPopupSettings')).settings.popupBorderColor, '#7E3FF1');
  assert.equal((await background({ ...defaults, popupBorderColor: '#123456CC' }).message('getPopupSettings')).settings.popupBorderColor, '#123456CC');
});

test('beta3.2 popup defaults, input color, separator, Search Panel provider and long-press settings validate and migrate once', async () => {
  const fresh = background();
  const defaults = (await fresh.message('getDataForSettingsPage')).defaultSettings;
  assert.equal(defaults.popupInputColor, '#DEDDEB');
  assert.equal(defaults.popupSeparatorWidth, 30);
  assert.equal(defaults.resultsPanelProvider, 'bing');
  assert.equal(defaults.longPressMultiSearchEnabled, true);
  assert.equal(defaults.longPressDurationSeconds, 1.5);
  assert.equal(defaults.multiSearchEngineIds, null);

  const legacy = structuredClone(defaults);
  delete legacy.beta32DefaultsMigrated;
  delete legacy.beta31DefaultEnginesFixed;
  legacy.popupSeparatorWidth = 60;
  legacy.resultsPanelProvider = 'duckduckgo';
  legacy.searchEngines.find(engine => engine.name === 'Translate to EN').isEnabled = true;
  const bg = background(legacy);
  await bg.message('getPopupSettings');
  const migrated = bg.stored();
  assert.equal(migrated.beta32DefaultsMigrated, true);
  assert.equal(migrated.popupSeparatorWidth, 30);
  assert.equal(migrated.resultsPanelProvider, 'bing');
  assert.equal(migrated.searchEngines.find(engine => engine.name === 'Translate to EN').isEnabled, false);
  assert.equal(migrated.longPressDurationSeconds, 1.5);

  // Later user choices (including going back to the old values) must persist after the one-time migration.
  migrated.popupSeparatorWidth = 60;
  migrated.resultsPanelProvider = 'duckduckgo';
  migrated.longPressMultiSearchEnabled = false;
  migrated.longPressDurationSeconds = 0.8;
  migrated.popupInputColor = '#123456CC';
  migrated.multiSearchEngineIds = ['a', 'b'];
  await bg.browser.storage.local.set(migrated);
  const restarted = background(migrated);
  const popup = (await restarted.message('getPopupSettings')).settings;
  assert.equal(popup.popupSeparatorWidth, 60);
  assert.equal(popup.resultsPanelProvider, 'duckduckgo');
  assert.equal(popup.longPressMultiSearchEnabled, false);
  assert.equal(popup.longPressDurationSeconds, 0.8);
  assert.equal(popup.popupInputColor, '#123456CC');
  assert.deepEqual(Array.from(popup.multiSearchEngineIds), ['a', 'b']);

  const clamped = (await background({ ...defaults, longPressDurationSeconds: 99, popupInputColor: 'bad', multiSearchEngineIds: ['a', 'a', 5, 'b'] }).message('getPopupSettings')).settings;
  assert.equal(clamped.longPressDurationSeconds, 10);
  assert.equal(clamped.popupInputColor, '#DEDDEB');
  assert.deepEqual(Array.from(clamped.multiSearchEngineIds), ['a', 'b']);
  assert.equal((await background({ ...defaults, longPressDurationSeconds: 0.05 }).message('getPopupSettings')).settings.longPressDurationSeconds, 0.3);
  assert.equal((await background({ ...defaults, longPressDurationSeconds: 'bad' }).message('getPopupSettings')).settings.longPressDurationSeconds, 1.5);
  assert.equal((await background({ ...defaults, longPressMultiSearchEnabled: 'bad' }).message('getPopupSettings')).settings.longPressMultiSearchEnabled, true);
});

test('legacy blue theme colors migrate once to purple and later custom choices persist', async () => {
  const defaults = (await background().message('getDataForSettingsPage')).defaultSettings;
  const legacy = structuredClone(defaults);
  delete legacy.themePurpleMigrated;
  legacy.popupHighlightColor = '#3399FF';
  legacy.popupBorderColor = '#3399ff';
  const bg = background(legacy);
  const popup = (await bg.message('getPopupSettings')).settings;
  assert.equal(popup.popupHighlightColor, '#7E3FF1');
  assert.equal(popup.popupBorderColor, '#7E3FF1');
  const stored = bg.stored();
  assert.equal(stored.themePurpleMigrated, true);
  stored.popupHighlightColor = '#3399FF';
  stored.popupBorderColor = '#ABCDEF';
  await bg.browser.storage.local.set(stored);
  const restarted = (await background(stored).message('getPopupSettings')).settings;
  assert.equal(restarted.popupHighlightColor, '#3399FF');
  assert.equal(restarted.popupBorderColor, '#ABCDEF');
});

test('extension manifests expose the full icon set with matching PNG dimensions', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'src/manifest.json'), 'utf8'));
  assert.deepEqual(Object.keys(manifest.icons), ['16', '32', '48', '96', '128']);
  for (const [size, file] of Object.entries(manifest.icons)) {
    const data = fs.readFileSync(path.join(root, 'src', file));
    assert.equal(data.subarray(1, 4).toString(), 'PNG');
    assert.equal(data.readUInt32BE(16), Number(size));
    assert.equal(data.readUInt32BE(20), Number(size));
  }
  assert.deepEqual(JSON.parse(read('manifest.json')).icons, manifest.icons);
});

test('default enabled engines are applied once to legacy settings and later user toggles persist', async () => {
  const defaults = (await background().message('getDataForSettingsPage')).defaultSettings;
  const legacy = structuredClone(defaults);
  delete legacy.beta31DefaultEnginesFixed;
  for (const engine of legacy.searchEngines) {
    if (engine.type !== 'custom') continue;
    if (engine.name === 'Bing' || engine.name === 'Google Scholar') engine.isEnabled = false;
    if (engine.name === 'eBay.com' || engine.name === 'Yuanbao Search (元宝搜索)' || engine.name === 'SciHub') engine.isEnabled = true;
  }
  const bg = background(legacy);
  await bg.message('getPopupSettings');
  const migrated = bg.stored();
  assert.equal(migrated.beta31DefaultEnginesFixed, true);
  assert.deepEqual(Array.from(migrated.searchEngines.filter(engine => engine.type === 'custom' && engine.isEnabled), engine => engine.name).sort(), [
    'Amazon.com', 'Bing', 'DuckDuckGo', 'Google', 'IMDB', 'Wikipedia (en)', 'YouTube', 'Google Scholar',
  ].sort());
  migrated.searchEngines.find(engine => engine.name === 'Bing').isEnabled = false;
  await bg.browser.storage.local.set(migrated);
  const restarted = background(migrated);
  await restarted.message('getPopupSettings');
  assert.equal(restarted.stored().searchEngines.find(engine => engine.name === 'Bing').isEnabled, false);
});

test('default module order and merged backup engines match the requested layout and fixes', async () => {
  const bg = background();
  const defaults = (await bg.message('getDataForSettingsPage')).defaultSettings;
  const layout = Array.from(defaults.searchEngines.slice(0, 8), engine => engine.type === 'sss' ? engine.id : engine.name);
  const expectedLayout = [
    'searchResultsPanel', 'translatePanel', 'aiPanel', 'multiSearch', 'separator',
    'copyToClipboard', 'openAsLink', 'separator',
  ];
  assert.deepEqual(layout, expectedLayout);
  const customEngines = defaults.searchEngines.filter(engine => engine.type === 'custom');
  const names = customEngines.map(engine => engine.name);
  for (const name of ['Yuanbao Search (元宝搜索)', 'Qwen', 'Baidu Scholar (百度学术)', 'PubMed', 'Google Scholar mirror site', 'Google Scholar', 'SciHub', 'CNKI', 'DOI', 'PMID']) {
    assert(names.includes(name), `Missing merged engine ${name}`);
  }
  assert(!names.includes('搜狗微信'));
  assert(!names.includes('元宝搜索'));
  const enabledNames = Array.from(customEngines.filter(engine => engine.isEnabled), engine => engine.name).sort();
  assert.deepEqual(enabledNames, [
    'Amazon.com', 'Bing', 'DuckDuckGo', 'Google', 'IMDB', 'Wikipedia (en)', 'YouTube', 'Google Scholar',
  ].sort());
  const byName = name => customEngines.find(engine => engine.name === name);
  assert.equal(byName('Google Scholar').isEnabled, true);
  assert.equal(byName('Yuanbao Search (元宝搜索)').isEnabled, false);
  assert.equal(byName('Baidu Scholar (百度学术)').isEnabled, false);
  assert.equal(byName('Google Scholar mirror site').isEnabled, false);
  assert.equal(byName('Google Scholar mirror site').searchUrl, 'https://www.googlescholar.pro/search_results.php?type=1&hl=zh-CN&as_sdt=0%252C5&q={searchTerms}');
  assert.equal(byName('Google Scholar').searchUrl, 'https://scholar.google.com/scholar?q={searchTerms}');
  assert.equal(byName('PubMed').searchUrl, 'https://pmc.ncbi.nlm.nih.gov/search/?term={searchTerms}');
  assert.equal(byName('SciHub').searchUrl, 'https://sci-hub.jp/{searchTerms}');
  assert(!byName('PBMSerach'));
  assert(!byName('SCIHUB'));
  // AI engines are included but disabled by default, with the requested URLs and bundled real favicons.
  for (const [name, url] of [
    ['ChatGPT', 'https://chatgpt.com/?q={searchTerms}'],
    ['Claude', 'https://claude.ai/new?q={searchTerms}'],
    ['Grok', 'https://grok.com/?q={searchTerms}'],
    ['Mistral', 'https://chat.mistral.ai/chat?q={searchTerms}'],
    ['DeepSeek', 'https://chat.deepseek.com/?q={searchTerms}&autosend=1'],
  ]) {
    assert.equal(byName(name).searchUrl, url);
    assert.equal(byName(name).isEnabled, false);
    assert(defaults.searchEnginesCache[byName(name).iconUrl].endsWith('.svg'));
  }

  // Simulate a pre-beta3.1 installation with the old default layout and no merged engines.
  const mergedNames = new Set(['Yuanbao Search (元宝搜索)', 'Qwen', 'Baidu Scholar (百度学术)', 'PubMed', 'Google Scholar mirror site', 'Google Scholar', 'SciHub', 'CNKI', 'DOI', 'PMID', 'ChatGPT', 'Claude', 'Grok', 'Mistral', 'DeepSeek']);
  const aiNames = new Set(['ChatGPT', 'Claude', 'Grok', 'Mistral', 'DeepSeek']);
  const oldEngines = structuredClone(defaults.searchEngines).filter(engine =>
    !(engine.type === 'sss' && engine.id === 'multiSearch') && !(engine.type === 'custom' && mergedNames.has(engine.name)));
  assert.equal(oldEngines[0].id, 'searchResultsPanel');
  const oldCopy = oldEngines.find(engine => engine.type === 'sss' && engine.id === 'copyToClipboard');
  const oldOpen = oldEngines.find(engine => engine.type === 'sss' && engine.id === 'openAsLink');
  const oldPanel = oldEngines.find(engine => engine.type === 'sss' && engine.id === 'searchResultsPanel');
  const oldTranslate = oldEngines.find(engine => engine.type === 'sss' && engine.id === 'translatePanel');
  const oldAi = oldEngines.find(engine => engine.type === 'sss' && engine.id === 'aiPanel');
  const oldRest = oldEngines.filter(engine => !(engine.type === 'sss' && ['copyToClipboard', 'openAsLink', 'searchResultsPanel', 'translatePanel', 'aiPanel', 'separator'].includes(engine.id)));
  const oldSeparator = oldEngines.find(engine => engine.type === 'sss' && engine.id === 'separator');
  const beta3Engines = [oldCopy, oldOpen, oldPanel, oldTranslate, oldAi, oldSeparator, ...oldRest];
  const upgraded = background({ ...defaults, searchEngines: beta3Engines });
  await upgraded.message('getPopupSettings');
  const settings = upgraded.stored();
  assert.deepEqual(Array.from(settings.searchEngines.slice(0, 8), engine => engine.type === 'sss' ? engine.id : engine.name), expectedLayout);
  const upgradedCustomNames = Array.from(settings.searchEngines.filter(engine => engine.type === 'custom'), engine => engine.name);
  for (const name of mergedNames) assert(upgradedCustomNames.includes(name), `Migration did not add ${name}`);
  for (const name of aiNames) assert(upgradedCustomNames.includes(name), `Migration did not add AI engine ${name}`);
  assert.equal(settings.beta33AiEnginesAdded, true);
  // Deleting an AI engine after the one-time migration must persist across restarts.
  settings.searchEngines = settings.searchEngines.filter(engine => engine.name !== 'ChatGPT');
  await upgraded.browser.storage.local.set(settings);
  const restarted = background(settings);
  await restarted.message('getPopupSettings');
  assert(!restarted.stored().searchEngines.some(engine => engine.type === 'custom' && engine.name === 'ChatGPT'));

  // Old names/URLs from a raw SSS backup import are normalised, and the real Google Scholar is appended.
  const rawBackup = {
    ...structuredClone(defaults),
    searchEngines: [
      oldCopy, oldOpen,
      { type: 'custom', uniqueId: 'old-scihub', name: 'SCIHUB', searchUrl: 'https://sci-hub.kvnp.top/{searchTerms}', iconUrl: 'https://img.sci-hub.shop/scihub/logo.raven.jpg', isEnabled: true },
      { type: 'custom', uniqueId: 'old-pbm', name: 'PBMSerach', searchUrl: 'https://pmc.ncbi.nlm.nih.gov/search/?term={searchTerms}', iconUrl: 'https://cdn.ncbi.nlm.nih.gov/coreutils/nwds/img/favicons/favicon.ico', isEnabled: true },
      { type: 'custom', uniqueId: 'old-xueshu', name: '谷歌学术', searchUrl: 'https://www.googlescholar.pro/search_results.php?type=1&hl=zh-CN&as_sdt=0%252C5&q={searchTerms}', iconUrl: 'https://xs.essclick.com/favicon.ico', isEnabled: false },
      { type: 'custom', uniqueId: 'old-sogou', name: '搜狗微信', searchUrl: 'https://so.qq.com/isearch?query={searchTerms}', iconUrl: 'https://img04.sogoucdn.com/app/a/200797/67ccebd6-a50c-45f8-8a4c-7a5276422e19', isEnabled: false },
      { type: 'custom', uniqueId: 'old-baidu', name: '百度学术', searchUrl: 'https://xueshu.baidu.com/ndscholar/browse/search?wd={searchTerms}', iconUrl: 'https://xueshu.baidu.com/favicon.ico', isEnabled: false },
    ],
  };
  const rawBg = background(rawBackup);
  await rawBg.message('getPopupSettings');
  const normalised = rawBg.stored();
  const findByName = name => normalised.searchEngines.find(engine => engine.type === 'custom' && engine.name === name);
  assert.equal(findByName('SciHub').searchUrl, 'https://sci-hub.jp/{searchTerms}');
  assert.equal(findByName('PubMed').searchUrl, 'https://pmc.ncbi.nlm.nih.gov/search/?term={searchTerms}');
  assert.equal(findByName('Google Scholar mirror site').searchUrl, 'https://www.googlescholar.pro/search_results.php?type=1&hl=zh-CN&as_sdt=0%252C5&q={searchTerms}');
  assert.equal(findByName('Yuanbao Search (元宝搜索)').searchUrl, 'https://so.qq.com/isearch?query={searchTerms}');
  assert.equal(findByName('Baidu Scholar (百度学术)').searchUrl, 'https://xueshu.baidu.com/ndscholar/browse/search?wd={searchTerms}');
  assert.equal(findByName('Google Scholar').searchUrl, 'https://scholar.google.com/scholar?q={searchTerms}');
  assert(!normalised.searchEngines.some(engine => engine.type === 'custom' && ['搜狗微信', '元宝搜索', '百度学术', '学术搜索', '谷歌学术'].includes(engine.name)));

  // The multi-search action opens every enabled search engine using the normal opening behaviour for the first one.
  const multiAction = settings.searchEngines.find(engine => engine.type === 'sss' && engine.id === 'multiSearch');
  assert(multiAction && multiAction.isEnabled);
  const urlEngine = { type: 'custom', uniqueId: 'url-first', name: 'URL first', searchUrl: 'https://first.test/?q={searchTerms}', iconUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', isEnabled: true, isEnabledInContextMenu: false };
  const secondEngine = { ...urlEngine, uniqueId: 'url-second', name: 'URL second', searchUrl: 'https://second.test/?q={searchTerms}' };
  const actionBg = background();
  await actionBg.message('getPopupSettings');
  await actionBg.browser.storage.local.set({ ...defaults, searchEngines: [multiAction, urlEngine, secondEngine] });
  await actionBg.message('getPopupSettings');
  await actionBg.message('engineClick', {
    engineId: multiAction.uniqueId, selection: 'action query', href: 'https://fixture.test/', openingBehaviour: 'new-tab',
  }, contentScript);
  assert.equal(actionBg.created.length, 2);
  assert.equal(actionBg.created[0].url, 'https://first.test/?q=action%20query');
  assert.equal(actionBg.created[1].url, 'https://second.test/?q=action%20query');
  assert.equal(actionBg.created[1].active, false);
});

test('inline results panel action sends a loading payload and then structured results to the originating tab', async () => {
  const bg = background();
  await bg.message('getPopupSettings');
  const defaults = bg.stored();
  assert(defaults.searchEngines.some(engine => engine.type === 'sss' && engine.id === 'searchResultsPanel'));
  assert.equal(defaults.resultsPanelProvider, 'bing');
  assert.equal(defaults.resultsPanelMaxResults, 8);
  assert.equal(defaults.prewarmResultsPanel, true);
  const panelEngine = { type: 'sss', uniqueId: 'panel', id: 'searchResultsPanel', isEnabled: true, isEnabledInContextMenu: true };
  await bg.browser.storage.local.set({ ...defaults, searchEngines: [...defaults.searchEngines, panelEngine], resultsPanelProvider: 'bing', resultsPanelMaxResults: 5 });
  await bg.message('getPopupSettings');

  const calls = [];
  bg.context.__panelCalls = calls;
  vm.runInContext(`SearchResults.fetchResults = async (query, providerId, maxResults) => {
    globalThis.__panelCalls.push([query, providerId, maxResults]);
    return {
      query,
      engine: { id: providerId, name: 'Bing', searchUrl: 'https://www.bing.com/search?q=' + encodeURIComponent(query) },
      results: [{ title: 'Result', url: 'https://example.test/r', snippet: 'Snippet' }],
      tookMs: 12
    };
  };`, bg.context);

  bg.tabMessages.length = 0;
  await bg.message('engineClick', { engineId: 'panel', selection: '  snapopup test  ', href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab' }, contentScript);
  for (let i = 0; i < 100 && bg.tabMessages.filter(entry => entry.message.type === 'showResultsPanel').length < 2; i++) await new Promise(resolve => setTimeout(resolve, 10));
  const panelMessages = bg.tabMessages.filter(entry => entry.message.type === 'showResultsPanel');
  assert.equal(panelMessages.length, 2);
  assert.equal(panelMessages[0].message.payload.loading, true);
  assert.equal(panelMessages[0].message.payload.query, 'snapopup test');
  assert.equal(panelMessages[0].message.payload.engine.name, 'Bing');
  assert.equal(panelMessages[1].message.payload.results[0].url, 'https://example.test/r');
  assert.equal(JSON.stringify(calls), JSON.stringify([['snapopup test', 'bing', 5]]));
  assert.equal(bg.created.length, 0, 'results panel must not open tabs or windows');
});

test('multi-search Search Panel queries every provider, deduplicates URLs and labels result sources', async () => {
  const bg = background();
  await bg.message('getPopupSettings');
  const defaults = bg.stored();
  const panelEngine = { type: 'sss', uniqueId: 'panel', id: 'searchResultsPanel', isEnabled: true, isEnabledInContextMenu: true };
  await bg.browser.storage.local.set({ ...defaults, searchEngines: [...defaults.searchEngines, panelEngine], resultsPanelProvider: 'bing', resultsPanelMaxResults: 5 });
  await bg.message('getPopupSettings');

  const calls = [];
  bg.context.__multiCalls = calls;
  vm.runInContext(`SearchResults.fetchResults = async (query, providerId, maxResults) => {
    globalThis.__multiCalls.push([query, providerId, maxResults]);
    const engine = SearchResults.getProviderInfo(providerId, query);
    if (providerId === 'bing') {
      return { query, engine, results: [{ title: 'Bing hit', url: 'https://bing.test/b', snippet: 's' }], tookMs: 7 };
    }
    if (providerId === 'duckduckgo') {
      return { query, engine, results: [
        { title: 'DDG one', url: 'https://dup.test/x#one', snippet: 's' },
        { title: 'DDG duplicate', url: 'https://dup.test/x#two', snippet: 's' }
      ], tookMs: 9 };
    }
    throw new Error('Search provider answered HTTP 503');
  };`, bg.context);

  bg.tabMessages.length = 0;
  await bg.message('engineClick', { engineId: 'panel', selection: '  multi test  ', href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab', multi: true }, contentScript);
  for (let i = 0; i < 100 && bg.tabMessages.filter(entry => entry.message.type === 'showResultsPanel').length < 2; i++) await new Promise(resolve => setTimeout(resolve, 10));
  const panelMessages = bg.tabMessages.filter(entry => entry.message.type === 'showResultsPanel');
  assert.equal(panelMessages.length, 2);
  const loading = panelMessages[0].message.payload;
  assert.equal(loading.loading, true);
  assert.equal(loading.multi, true);
  assert.equal(JSON.stringify(loading.providers.map(provider => provider.id)), JSON.stringify(['bing', 'duckduckgo', 'baidu']));
  assert.equal(loading.engine.name, 'Bing');
  const finalPayload = panelMessages[1].message.payload;
  assert.equal(finalPayload.multi, true);
  assert.equal(finalPayload.error, undefined);
  assert.equal(JSON.stringify(finalPayload.results.map(result => [result.title, result.source])), JSON.stringify([
    ['Bing hit', 'Bing'],
    ['DDG one', 'DuckDuckGo'],
  ]));
  assert.equal(JSON.stringify(calls), JSON.stringify([['multi test', 'bing', 5], ['multi test', 'duckduckgo', 5], ['multi test', 'baidu', 5]]));
  assert.equal(bg.created.length, 0);
});

test('Search Panel pre-warm setting defaults to on, migrates missing values and keeps explicit off', async () => {
  const bg = background();
  await bg.message('getPopupSettings');
  const defaults = bg.stored();
  assert.equal(defaults.prewarmResultsPanel, true);

  const legacy = structuredClone(defaults);
  delete legacy.prewarmResultsPanel;
  const upgraded = background(legacy);
  await upgraded.message('getPopupSettings');
  assert.equal(upgraded.stored().prewarmResultsPanel, true);

  const disabled = background({ ...structuredClone(defaults), prewarmResultsPanel: false });
  await disabled.message('getPopupSettings');
  assert.equal(disabled.stored().prewarmResultsPanel, false);
});

test('inline translate panel action sends loading and translated payloads, and legacy settings migrate', async () => {
  const bg = background();
  await bg.message('getPopupSettings');
  const defaults = bg.stored();
  assert.equal(defaults.popupDarkMode, 'auto');
  assert.equal(defaults.translatePanelProvider, 'google');
  assert.equal(defaults.translatePanelTargetLanguage, 'zh-CN');
  assert.equal(defaults.translatePanelApiKey, '');
  const translateEngine = defaults.searchEngines.find(engine => engine.type === 'sss' && engine.id === 'translatePanel');
  assert(translateEngine);
  assert(defaults.searchEngines.some(engine => engine.type === 'sss' && engine.id === 'searchResultsPanel'));

  const legacy = structuredClone(defaults);
  delete legacy.popupDarkMode;
  delete legacy.translatePanelProvider;
  delete legacy.translatePanelTargetLanguage;
  delete legacy.translatePanelApiKey;
  legacy.searchEngines = legacy.searchEngines.filter(engine => engine.id !== 'translatePanel');
  const migrated = background(legacy);
  await migrated.message('getPopupSettings');
  const stored = migrated.stored();
  assert.equal(stored.popupDarkMode, 'auto');
  assert.equal(stored.translatePanelProvider, 'google');
  assert.equal(stored.translatePanelTargetLanguage, 'zh-CN');
  assert(stored.searchEngines.some(engine => engine.type === 'sss' && engine.id === 'translatePanel'));
  const resultsIndex = stored.searchEngines.findIndex(engine => engine.id === 'searchResultsPanel');
  const translateIndex = stored.searchEngines.findIndex(engine => engine.id === 'translatePanel');
  assert.equal(translateIndex, resultsIndex + 1);

  const calls = [];
  bg.context.__translateCalls = calls;
  vm.runInContext(`TranslateAPI.fetchTranslation = async (text, providerId, targetLanguage, apiKey) => {
    globalThis.__translateCalls.push([text, providerId, targetLanguage, apiKey]);
    return {
      text,
      provider: TranslateAPI.getProviderInfo(providerId, text, targetLanguage),
      translation: '你好',
      detectedSource: 'en',
      tookMs: 7
    };
  };`, bg.context);
  await bg.browser.storage.local.set({ ...defaults, translatePanelProvider: 'deepl', translatePanelTargetLanguage: 'ja', translatePanelApiKey: 'secret', popupDarkMode: 'off' });
  await bg.message('getPopupSettings');
  bg.tabMessages.length = 0;
  await bg.message('engineClick', { engineId: translateEngine.uniqueId, selection: '  hello world  ', href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab' }, contentScript);
  for (let i = 0; i < 100 && bg.tabMessages.filter(entry => entry.message.type === 'showTranslatePanel').length < 2; i++) await new Promise(resolve => setTimeout(resolve, 10));
  const panelMessages = bg.tabMessages.filter(entry => entry.message.type === 'showTranslatePanel');
  assert.equal(panelMessages.length, 2);
  assert.equal(panelMessages[0].message.payload.loading, true);
  assert.equal(panelMessages[0].message.payload.text, 'hello world');
  assert.equal(panelMessages[0].message.payload.provider.id, 'deepl');
  assert.equal(panelMessages[0].message.payload.provider.targetLanguage, 'ja');
  assert.equal(panelMessages[0].message.payload.darkMode, 'off');
  assert.equal(panelMessages[1].message.payload.translation, '你好');
  assert.equal(panelMessages[1].message.payload.detectedSource, 'en');
  assert.equal(panelMessages[1].message.payload.darkMode, 'off');
  assert.equal(JSON.stringify(calls), JSON.stringify([['hello world', 'deepl', 'ja', 'secret']]));
  assert.equal(bg.created.length, 0, 'translate panel must not open tabs or windows');
});

test('translation providers parse mocked endpoints, retry/encode correctly and report actionable errors', async () => {
  const bg = background();
  await bg.message('getPopupSettings');
  const requests = [];
  const jsonResponse = (url, body, status = 200) => ({ ok: status >= 200 && status < 300, status, url, text: async () => typeof body === 'string' ? body : JSON.stringify(body) });
  bg.context.fetch = async (url, options = {}) => {
    url = String(url);
    requests.push({ url, options });
    if (url.startsWith('https://translate.googleapis.com/')) {
      return jsonResponse(url, [[['你好世界', 'hello world']], null, 'en']);
    }
    if (url.startsWith('https://www.bing.com/translator')) {
      const html = 'params_AbusePreventionHelper = [123456,"token-value",3600000]; IG:"IG-VALUE" data-iid="translator.5023"';
      return jsonResponse('https://cn.bing.com/translator', html);
    }
    if (url.startsWith('https://cn.bing.com/ttranslatev3')) {
      const body = String(options.body || '');
      assert(body.includes('token=token-value'));
      assert(body.includes('key=123456'));
      assert(body.includes('to=zh-Hans'));
      assert(body.includes('fromLang=auto-detect'));
      return jsonResponse(url, [{ translations: [{ text: '你好世界', to: 'zh-Hans' }], detectedLanguage: { language: 'en' } }]);
    }
    if (url.startsWith('https://api.mymemory.translated.net/get')) {
      if (decodeURIComponent(url).includes('langpair=Autodetect|zh-CN')) {
        return jsonResponse(url, { responseData: { translatedText: 'Hello world', detectedLanguage: 'en' }, responseStatus: 200 });
      }
      if (decodeURIComponent(url).includes('langpair=en|zh-CN')) {
        return jsonResponse(url, { responseData: { translatedText: '&#20320;&#22909;' }, responseStatus: 200 });
      }
      throw new Error('unexpected MyMemory URL ' + url);
    }
    if (url.startsWith('https://api-free.deepl.com/')) {
      assert.equal(options.headers.Authorization, 'DeepL-Auth-Key key:fx');
      return jsonResponse(url, { translations: [{ text: 'Hallo', detected_source_language: 'EN' }] });
    }
    throw new Error('unexpected URL ' + url);
  };

  const google = await bg.context.TranslateAPI.fetchTranslation('hello world', 'google', 'zh-CN', '');
  assert.equal(google.translation, '你好世界');
  assert.equal(google.detectedSource, 'en');

  const bing = await bg.context.TranslateAPI.fetchTranslation('hello world', 'bing', 'zh-CN', '');
  assert.equal(bing.translation, '你好世界');
  assert.equal(bing.detectedSource, 'en');
  const bingRequests = requests.filter(request => request.url.includes('bing.com'));
  assert.equal(bingRequests.length, 2);
  assert(bingRequests[0].url.startsWith('https://www.bing.com/translator'));
  assert(bingRequests[0].options.credentials === 'include');
  assert(bingRequests[1].url.startsWith('https://cn.bing.com/ttranslatev3'));
  assert(bingRequests[1].options.credentials === 'include');
  // A second Bing request must reuse the cached session instead of scraping the page again.
  await bg.context.TranslateAPI.fetchTranslation('hello again', 'bing', 'zh-CN', '');
  assert.equal(requests.filter(request => request.url.includes('www.bing.com/translator')).length, 1);

  const mymemory = await bg.context.TranslateAPI.fetchTranslation('hello world', 'mymemory', 'zh-CN', '');
  assert.equal(mymemory.translation, '你好');
  assert.equal(mymemory.detectedSource, 'en');

  const deepl = await bg.context.TranslateAPI.fetchTranslation('hello world', 'deepl', 'de', 'key:fx');
  assert.equal(deepl.translation, 'Hallo');
  assert.equal(deepl.detectedSource, 'en');

  await assert.rejects(() => bg.context.TranslateAPI.fetchTranslation('hello world', 'deepl', 'de', ''), /DeepL requires an API key/);
  await assert.rejects(() => bg.context.TranslateAPI.fetchTranslation('   ', 'google', 'zh-CN', ''), /no text/);
  const info = bg.context.TranslateAPI.getProviderInfo('missing-provider', 'hello', 'not-a-language');
  assert.equal(info.id, 'google');
  assert.equal(info.targetLanguage, 'zh-CN');
  assert.match(info.openUrl, /^https:\/\/translate\.google\.com\//);
});

test('translate panel renders loading, result and error states and keeps its host attached', async () => {
  let browser;
  try {
    browser = await chromium.launch();
  } catch (launchError) {
    const candidates = [process.env.CHROME_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean);
    let launched = false;
    for (const candidate of candidates) {
      try { browser = await chromium.launch({ executablePath: candidate }); launched = true; break; } catch (e) { /* try next */ }
    }
    if (!launched) { console.log('Skipping translate panel DOM test (no Chromium browser available)'); return; }
  }
  try {
    const page = await browser.newPage();
    await page.route('https://example.test/content-scripts/translate-panel.css', route => route.fulfill({ contentType: 'text/css', body: '' }));
    await page.setContent('<base href="https://example.test/"><p id="selection">hello world</p>');
    await page.evaluate(() => {
      window.browser = { runtime: { getURL: resource => resource } };
      const originalAttachShadow = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (init) {
        const shadowRoot = originalAttachShadow.call(this, { ...init, mode: 'open' });
        window.__translatePanelShadow = shadowRoot;
        return shadowRoot;
      };
    });
    await page.addScriptTag({ path: path.join(root, 'dist/chrome/content-scripts/translate-panel.js') });
    const state = await page.evaluate(async () => {
      const provider = { id: 'google', name: 'Google Translate', targetLanguage: 'zh-CN', openUrl: 'https://translate.google.com/?sl=auto&tl=zh-CN&text=hello' };
      TranslatePanel.show({ loading: true, text: 'hello world', provider, translation: '', tookMs: 0, darkMode: 'off' });
      await new Promise(resolve => setTimeout(resolve, 100));
      const root = window.__translatePanelShadow.querySelector('.tp-root');
      const loading = {
        open: document.querySelector('[data-snapopup-translate-panel]').getAttribute('data-open'),
        skeleton: !!root.querySelector('.tp-skeleton'),
        copyDisabled: root.querySelector('.tp-copy').disabled,
        forceLight: root.classList.contains('tp-force-light'),
        source: root.querySelector('.tp-source').textContent
      };
      TranslatePanel.show({ text: 'hello world', provider, translation: '你好世界', detectedSource: 'en', tookMs: 5, darkMode: 'on' });
      await new Promise(resolve => setTimeout(resolve, 100));
      const result = {
        text: root.querySelector('.tp-result')?.textContent,
        copyDisabled: root.querySelector('.tp-copy').disabled,
        forceDark: root.classList.contains('tp-force-dark'),
        shown: root.classList.contains('tp-shown'),
        openHref: root.querySelector('.tp-open').href,
        badge: root.querySelector('.tp-engine').textContent
      };
      TranslatePanel.show({ text: 'hello world', provider, translation: '', error: 'provider blocked', tookMs: 0 });
      await new Promise(resolve => setTimeout(resolve, 100));
      const error = { text: root.textContent, copyDisabled: root.querySelector('.tp-copy').disabled };
      TranslatePanel.hide();
      await new Promise(resolve => setTimeout(resolve, 250));
      const host = document.querySelector('[data-snapopup-translate-panel]');
      const hidden = { stillAttached: !!host, open: host && host.getAttribute('data-open'), display: root.style.display };
      TranslatePanel.show({ text: 'hello world', provider, translation: '再来一次', tookMs: 2 });
      await new Promise(resolve => setTimeout(resolve, 100));
      const reopened = { open: host.getAttribute('data-open'), display: root.style.display, text: root.querySelector('.tp-result')?.textContent };
      return { loading, result, error, hidden, reopened };
    });
    assert.equal(state.loading.open, 'true');
    assert.equal(state.loading.skeleton, true);
    assert.equal(state.loading.copyDisabled, true);
    assert.equal(state.loading.forceLight, true);
    assert.equal(state.loading.source, 'hello world');
    assert.equal(state.result.text, '你好世界');
    assert.equal(state.result.copyDisabled, false);
    assert.equal(state.result.forceDark, true);
    assert.equal(state.result.shown, true);
    assert.match(state.result.openHref, /^https:\/\/translate\.google\.com\//);
    assert.equal(state.result.badge, 'Google Translate');
    assert.match(state.error.text, /provider blocked/);
    assert.equal(state.error.copyDisabled, true);
    assert.equal(state.hidden.stillAttached, true);
    assert.equal(state.hidden.open, 'false');
    assert.equal(state.hidden.display, 'none');
    assert.equal(state.reopened.open, 'true');
    assert.notEqual(state.reopened.display, 'none');
    assert.equal(state.reopened.text, '再来一次');
  } finally {
    await browser.close();
  }
});

test('AI panel renders loading, safe markdown, error states and reopens cleanly without the removed one-shot notice', async () => {
  let browser;
  try {
    browser = await chromium.launch();
  } catch (launchError) {
    const candidates = [process.env.CHROME_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean);
    let launched = false;
    for (const candidate of candidates) {
      try { browser = await chromium.launch({ executablePath: candidate }); launched = true; break; } catch (e) { /* try next */ }
    }
    if (!launched) { console.log('Skipping AI panel DOM test (no Chromium browser available)'); return; }
  }
  try {
    const page = await browser.newPage();
    await page.route('https://example.test/content-scripts/ai-panel.css', route => route.fulfill({ contentType: 'text/css', body: '' }));
    await page.setContent('<base href="https://example.test/"><p id="selection">alpha beta</p>');
    await page.evaluate(() => {
      window.browser = { runtime: { getURL: resource => resource } };
      const originalAttachShadow = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (init) {
        const shadowRoot = originalAttachShadow.call(this, { ...init, mode: 'open' });
        window.__aiPanelShadow = shadowRoot;
        return shadowRoot;
      };
    });
    await page.addScriptTag({ path: path.join(root, 'dist/chrome/content-scripts/ai-panel.js') });
    const state = await page.evaluate(async () => {
      const provider = { id: 'free-qwen', name: 'Free Qwen gateway (free.ai, no login)', model: 'qwen7b', kind: 'free', requiresKey: false };
      AiPanel.show({ loading: true, text: 'alpha beta', answer: '', mode: 'left', modeLabel: 'Explain', provider, prompt: 'L alpha beta', oneShot: true, tookMs: 0, darkMode: 'off' });
      await new Promise(resolve => setTimeout(resolve, 100));
      const root = window.__aiPanelShadow.querySelector('.ai-root');
      const loading = {
        open: document.querySelector('[data-snapopup-ai-panel]').getAttribute('data-open'),
        skeleton: !!root.querySelector('.ai-skeleton'),
        copyDisabled: root.querySelector('.ai-copy').disabled,
        forceLight: root.classList.contains('ai-force-light'),
        source: root.querySelector('.ai-source').textContent,
        noticeAbsent: !root.querySelector('.ai-notice'),
        badge: root.querySelector('.ai-mode').textContent,
        engine: root.querySelector('.ai-engine').textContent,
        hint: root.querySelector('.ai-hint').textContent,
        answerMeta: root.querySelectorAll('.ai-meta')[1].textContent,
        answerMetaHidden: root.querySelectorAll('.ai-meta')[1].hidden
      };
      AiPanel.show({ text: 'alpha beta', answer: '# Title\n\n**bold** and `code`\n\n- item <img src=x onerror="window.__xss=1">', mode: 'right', modeLabel: 'Summarize', provider, prompt: 'R alpha beta', oneShot: true, tookMs: 5, darkMode: 'on' });
      await new Promise(resolve => setTimeout(resolve, 120));
      const result = {
        html: root.querySelector('.ai-result-card').innerHTML,
        text: root.querySelector('.ai-result-card').textContent,
        hasStrong: !!root.querySelector('.ai-result-card strong'),
        hasCode: !!root.querySelector('.ai-result-card code'),
        hasImg: !!root.querySelector('.ai-result-card img'),
        xss: window.__xss,
        copyDisabled: root.querySelector('.ai-copy').disabled,
        forceDark: root.classList.contains('ai-force-dark'),
        shown: root.classList.contains('ai-shown'),
        meta: root.querySelectorAll('.ai-meta')[1].textContent,
        badge: root.querySelector('.ai-mode').textContent
      };
      AiPanel.show({ text: 'alpha beta', answer: '', mode: 'middle', modeLabel: 'Translate', provider, prompt: 'M alpha beta', oneShot: true, tookMs: 0, error: 'requires an API key', darkMode: 'auto' });
      await new Promise(resolve => setTimeout(resolve, 100));
      const error = { text: root.textContent, copyDisabled: root.querySelector('.ai-copy').disabled };
      AiPanel.hide();
      await new Promise(resolve => setTimeout(resolve, 260));
      const host = document.querySelector('[data-snapopup-ai-panel]');
      const hidden = { stillAttached: !!host, open: host && host.getAttribute('data-open'), display: root.style.display };
      AiPanel.show({ text: 'alpha beta', answer: 'Second **answer**', mode: 'left', modeLabel: 'Explain', provider, prompt: 'L alpha beta', oneShot: true, tookMs: 2 });
      await new Promise(resolve => setTimeout(resolve, 100));
      const reopened = { open: host.getAttribute('data-open'), display: root.style.display, text: root.querySelectorAll('.ai-result-card')[0].textContent };
      AiPanel.show({
        loading: true, text: 'alpha beta', answer: '', mode: 'left', modeLabel: 'All prompts', provider, prompt: '', oneShot: true, multi: true,
        variants: [
          { mode: 'left', modeLabel: 'Explain', answer: '', error: '', tookMs: 0, loading: true },
          { mode: 'middle', modeLabel: 'Translate', answer: '', error: '', tookMs: 0, loading: true },
          { mode: 'right', modeLabel: 'Summarize', answer: '', error: '', tookMs: 0, loading: true },
        ], tookMs: 0, darkMode: 'off'
      });
      await new Promise(resolve => setTimeout(resolve, 100));
      const multiLoading = {
        items: root.querySelectorAll('.ai-multi-item').length,
        singleHidden: root.querySelector('.ai-result-card').style.display === 'none',
        badge: root.querySelector('.ai-mode').textContent,
        copyDisabled: root.querySelector('.ai-copy').disabled
      };
      AiPanel.show({
        text: 'alpha beta', answer: 'combined answers', mode: 'left', modeLabel: 'All prompts', provider, prompt: '', oneShot: true, multi: true,
        variants: [
          { mode: 'left', modeLabel: 'Explain', answer: '**One**', error: '', tookMs: 3 },
          { mode: 'middle', modeLabel: 'Translate', answer: '译文', error: '', tookMs: 4 },
          { mode: 'right', modeLabel: 'Summarize', answer: '', error: 'failed prompt', tookMs: 1 },
        ], tookMs: 8, darkMode: 'off'
      });
      await new Promise(resolve => setTimeout(resolve, 100));
      const multiDone = {
        items: root.querySelectorAll('.ai-multi-item').length,
        cards: root.querySelectorAll('.ai-multi-results .ai-result-card').length,
        text: root.querySelector('.ai-multi-results').textContent,
        copyDisabled: root.querySelector('.ai-copy').disabled,
        badge: root.querySelector('.ai-mode').textContent
      };
      return { loading, result, error, hidden, reopened, multiLoading, multiDone };
    });
    assert.equal(state.loading.open, 'true');
    assert.equal(state.loading.skeleton, true);
    assert.equal(state.loading.copyDisabled, true);
    assert.equal(state.loading.forceLight, true);
    assert.equal(state.loading.source, 'alpha beta');
    assert.equal(state.loading.noticeAbsent, true);
    assert.equal(state.loading.badge, 'Explain');
    assert.match(state.loading.engine, /Free Qwen/);
    assert.equal(state.loading.hint, 'Esc close');
    assert(!/one-shot|no context|即用即走|无上下文/i.test(state.loading.hint));
    assert.equal(state.loading.answerMeta, '');
    assert.equal(state.loading.answerMetaHidden, true);
    assert.equal(state.result.hasStrong, true);
    assert.equal(state.result.hasCode, true);
    assert.equal(state.result.hasImg, false, 'model markdown must not inject raw HTML');
    assert.equal(state.result.xss, undefined);
    assert.match(state.result.text, /Title/);
    assert.match(state.result.text, /bold/);
    assert.equal(state.result.copyDisabled, false);
    assert.equal(state.result.forceDark, true);
    assert.equal(state.result.shown, true);
    assert.equal(state.result.meta, '');
    assert.equal(state.result.badge, 'Summarize');
    assert.match(state.error.text, /requires an API key/);
    assert.equal(state.error.copyDisabled, true);
    assert.equal(state.hidden.stillAttached, true);
    assert.equal(state.hidden.open, 'false');
    assert.equal(state.hidden.display, 'none');
    assert.equal(state.reopened.open, 'true');
    assert.notEqual(state.reopened.display, 'none');
    assert.match(state.reopened.text, /Second/);
    assert.equal(state.multiLoading.items, 3);
    assert.equal(state.multiLoading.singleHidden, true);
    assert.equal(state.multiLoading.badge, 'All prompts');
    assert.equal(state.multiLoading.copyDisabled, true);
    assert.equal(state.multiDone.items, 3);
    assert.equal(state.multiDone.cards, 3);
    assert.match(state.multiDone.text, /One/);
    assert.match(state.multiDone.text, /译文/);
    assert.match(state.multiDone.text, /failed prompt/);
    assert.equal(state.multiDone.copyDisabled, false);
    assert.equal(state.multiDone.badge, 'All prompts');
  } finally {
    await browser.close();
  }
});

test('Search Panel pre-warm creates one hidden host and can be disposed', async () => {
  let browser;
  try {
    browser = await chromium.launch();
  } catch (launchError) {
    const candidates = [process.env.CHROME_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean);
    const executablePath = candidates.find(candidate => fs.existsSync(candidate));
    if (!executablePath) { console.log('Skipping Search Panel pre-warm DOM test (no Chromium browser available)'); return; }
    browser = await chromium.launch({ executablePath });
  }
  try {
    const page = await browser.newPage();
    await page.route('https://example.test/content-scripts/results-panel.css', route => route.fulfill({ contentType: 'text/css', body: '.sp-root { color: rgb(1, 2, 3); }' }));
    await page.setContent('<base href="https://example.test/"><p>page content</p>');
    await page.evaluate(() => {
      window.browser = { runtime: { getURL: resource => 'https://example.test/' + String(resource).replace(/^\//, '') } };
      const originalAttachShadow = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (init) {
        const shadowRoot = originalAttachShadow.call(this, { ...init, mode: 'open' });
        window.__spShadow = shadowRoot;
        return shadowRoot;
      };
    });
    await page.addScriptTag({ path: path.join(root, 'dist/chrome/content-scripts/results-panel.js') });
    const state = await page.evaluate(async () => {
      ResultsPanel.prewarm();
      await new Promise(resolve => setTimeout(resolve, 150));
      const host = document.querySelector('[data-snapopup-results-panel]');
      const root = window.__spShadow.querySelector('.sp-root');
      const prewarmed = {
        host: !!host,
        open: host && host.getAttribute('data-open'),
        display: root && root.style.display,
        rootColor: root && getComputedStyle(root).color,
        hostWidth: host && host.getBoundingClientRect().width,
        hostHeight: host && host.getBoundingClientRect().height
      };
      ResultsPanel.prewarm();
      const duplicates = document.querySelectorAll('[data-snapopup-results-panel]').length;
      ResultsPanel.dispose();
      const disposed = !document.querySelector('[data-snapopup-results-panel]');
      ResultsPanel.prewarm();
      const recreated = document.querySelectorAll('[data-snapopup-results-panel]').length;
      ResultsPanel.dispose();
      return { prewarmed, duplicates, disposed, recreated };
    });
    assert.equal(state.prewarmed.host, true);
    assert.equal(state.prewarmed.open, 'false');
    assert.equal(state.prewarmed.display, 'none');
    assert.equal(state.prewarmed.rootColor, 'rgb(1, 2, 3)');
    assert.equal(state.prewarmed.hostWidth, 0);
    assert.equal(state.prewarmed.hostHeight, 0);
    assert.equal(state.duplicates, 1, 'prewarm must be idempotent');
    assert.equal(state.disposed, true);
    assert.equal(state.recreated, 1);
  } finally {
    await browser.close();
  }
});

test('Search Panel renders the multi-engine badge, loading label and per-result sources', async () => {
  let browser;
  try {
    browser = await chromium.launch();
  } catch (launchError) {
    const candidates = [process.env.CHROME_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean);
    const executablePath = candidates.find(candidate => fs.existsSync(candidate));
    if (!executablePath) { console.log('Skipping multi Search Panel DOM test (no Chromium browser available)'); return; }
    browser = await chromium.launch({ executablePath });
  }
  try {
    const page = await browser.newPage();
    await page.route('https://example.test/content-scripts/results-panel.css', route => route.fulfill({ contentType: 'text/css', body: '' }));
    await page.setContent('<base href="https://example.test/"><p>page content</p>');
    await page.evaluate(() => {
      window.browser = { runtime: { getURL: resource => 'https://example.test/' + String(resource).replace(/^\//, '') } };
      const originalAttachShadow = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (init) {
        const shadowRoot = originalAttachShadow.call(this, { ...init, mode: 'open' });
        window.__spMultiShadow = shadowRoot;
        return shadowRoot;
      };
    });
    await page.addScriptTag({ path: path.join(root, 'dist/chrome/content-scripts/results-panel.js') });
    const state = await page.evaluate(async () => {
      const providers = [
        { id: 'bing', name: 'Bing', searchUrl: 'https://www.bing.com/search?q=multi' },
        { id: 'duckduckgo', name: 'DuckDuckGo', searchUrl: 'https://duckduckgo.com/?q=multi' },
        { id: 'baidu', name: 'Baidu', searchUrl: 'https://www.baidu.com/s?wd=multi' },
      ];
      ResultsPanel.show({
        loading: true, multi: true, providers, query: 'multi', engine: providers[0],
        results: [], tookMs: 0, darkMode: 'off'
      });
      await new Promise(resolve => setTimeout(resolve, 80));
      const root = window.__spMultiShadow.querySelector('.sp-root');
      const loading = { badge: root.querySelector('.sp-engine').textContent, label: root.querySelector('.sp-state').textContent };
      ResultsPanel.show({
        multi: true, providers, query: 'multi', engine: providers[0], tookMs: 12, darkMode: 'off',
        results: [
          { title: 'First', url: 'https://first.test/a', snippet: 's', source: 'Bing' },
          { title: 'Second', url: 'https://second.test/b', snippet: 's', source: 'DuckDuckGo' }
        ]
      });
      await new Promise(resolve => setTimeout(resolve, 80));
      const final = {
        badge: root.querySelector('.sp-engine').textContent,
        title: root.querySelector('.sp-engine').title,
        hosts: [...root.querySelectorAll('.sp-host')].map(node => node.textContent)
      };
      return { loading, final };
    });
    assert.equal(state.loading.badge, 'Multi-search');
    assert.match(state.loading.label, /multiple engines/);
    assert.equal(state.final.badge, 'Multi-search');
    assert.equal(state.final.title, 'Bing · DuckDuckGo · Baidu');
    assert.deepEqual(state.final.hosts, ['first.test · Bing', 'second.test · DuckDuckGo']);
  } finally {
    await browser.close();
  }
});

test('provider parsing, redirect unwrapping and selection serialization work in a real DOM', async () => {
  let browser;
  try {
    browser = await chromium.launch();
  } catch (launchError) {
    const candidates = [process.env.CHROME_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean);
    const executablePath = candidates.find(candidate => fs.existsSync(candidate));
    assert(executablePath, 'No Chromium-based browser available for DOM tests');
    browser = await chromium.launch({ executablePath });
  }
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ path: path.join(root, 'dist/chrome/network.js') });
    await page.addScriptTag({ path: path.join(root, 'dist/chrome/search-results.js') });
    const bingEncoded = Buffer.from('https://example.org/page?q=1&z=2').toString('base64url');
    const parsed = await page.evaluate(({ bingEncoded }) => {
      const ddgHtml = '<div class="result results_links"><h2 class="result__title"><a class="result__a" href="//duckduckgo.com/l/?uddg=' + encodeURIComponent('https://example.com/a?x=1&y=2') + '&rut=abc">Example <b>A</b></a></h2><a class="result__snippet">Snippet <b>one</b> text</a></div>' +
        '<div class="result result--ad"><h2><a class="result__a" href="https://ads.example.com">Ad</a></h2></div>' +
        '<div class="result"><h2><a class="result__a" href="https://example.com/a?x=1&y=2#dup">Duplicate</a></h2></div>';
      const bingHtml = '<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?!&amp;&amp;p=abc&amp;u=a1' + bingEncoded + '&amp;ntb=1">Bing <strong>Result</strong></a></h2><div class="b_caption"><p>Bing snippet here</p></div></li>';
      const baiduHtml = '<div class="result c-container"><h3 class="t"><a href="http://www.baidu.com/link?url=abc">Baidu title</a></h3><div class="c-abstract">Baidu abstract</div></div>';
      return {
        ddg: SearchResults.parseHtml('duckduckgo', ddgHtml, 5),
        bing: SearchResults.parseHtml('bing', bingHtml, 5),
        baidu: SearchResults.parseHtml('baidu', baiduHtml, 5),
        info: SearchResults.getProviderInfo('bing', 'a b'),
      };
    }, { bingEncoded });

    assert.deepEqual(parsed.ddg, [{ title: 'Example A', url: 'https://example.com/a?x=1&y=2', snippet: 'Snippet one text' }]);
    assert.equal(parsed.bing.length, 1);
    assert.equal(parsed.bing[0].url, 'https://example.org/page?q=1&z=2');
    assert.equal(parsed.bing[0].title, 'Bing Result');
    assert.equal(parsed.bing[0].snippet, 'Bing snippet here');
    assert.equal(parsed.baidu[0].title, 'Baidu title');
    assert.equal(parsed.baidu[0].snippet, 'Baidu abstract');
    assert(parsed.baidu[0].url.includes('/link?url=abc'));
    assert.deepEqual(parsed.info, { id: 'bing', name: 'Bing', searchUrl: 'https://www.bing.com/search?q=a%20b' });

    await page.evaluate(() => {
      window.__requested = [];
      window.__mode = 'ok';
      const fixture = '<div class="result"><h3><a class="result__a" href="https://example.com/x">Fixture title</a></h3><a class="result__snippet">Fixture snippet</a></div>';
      window.fetch = async url => {
        window.__requested.push(url);
        if (window.__mode === 'http-error') return { ok: false, status: 503, text: async () => '' };
        return { ok: true, status: 200, text: async () => fixture };
      };
    });
    const fetched = await page.evaluate(() => SearchResults.fetchResults('hello world', 'duckduckgo', 5));
    const requested = await page.evaluate(() => window.__requested);
    assert.equal(requested[0], 'https://html.duckduckgo.com/html/?q=hello%20world');
    assert.equal(fetched.query, 'hello world');
    assert.equal(fetched.engine.name, 'DuckDuckGo');
    assert.equal(fetched.results[0].url, 'https://example.com/x');
    assert(fetched.tookMs >= 0);

    const cached = await page.evaluate(async () => {
      const before = window.__requested.length;
      window.__mode = 'ok';
      const payload = await SearchResults.fetchResults('hello world', 'duckduckgo', 5);
      return { requests: window.__requested.length - before, url: payload.results[0].url };
    });
    assert.equal(cached.requests, 0, 'matching queries within the TTL must come from the in-memory cache');
    assert.equal(cached.url, 'https://example.com/x');

    await page.evaluate(() => { window.__mode = 'http-error'; });
    const failure = await page.evaluate(async () => { try { await SearchResults.fetchResults('fail', 'bing', 3); return ''; } catch (error) { return String(error.message || error); } });
    assert.match(failure, /HTTP 503/);

    const dedup = await page.evaluate(async () => {
      SearchResults.clearCache();
      window.__requested = [];
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      window.fetch = async url => {
        window.__requested.push(url);
        await gate;
        return { ok: true, status: 200, text: async () => '<div class="result"><h3><a class="result__a" href="https://example.com/d">Dedup title</a></h3></div>' };
      };
      const first = SearchResults.fetchResults('dedup query', 'duckduckgo', 5);
      const second = SearchResults.fetchResults('dedup query', 'duckduckgo', 5);
      await new Promise(resolve => setTimeout(resolve, 10));
      release();
      const [a, b] = await Promise.all([first, second]);
      return { requests: window.__requested.length, a: a.results[0].url, b: b.results[0].url, distinctObjects: a !== b && a.engine !== b.engine };
    });
    assert.equal(dedup.requests, 1, 'identical concurrent queries must share one request');
    assert.equal(dedup.a, 'https://example.com/d');
    assert.equal(dedup.b, 'https://example.com/d');
    assert.equal(dedup.distinctObjects, true, 'callers must not receive the same mutable payload object');

    await page.setContent('<base href="https://example.test/"><div id="root"><h2>Title</h2><p>Hello <b onclick="evil()">bold</b> world &amp; <a href="/rel/path">link</a></p><p>Second<br>line</p><ul><li>One</li><li>Two</li></ul><script>bad()</script></div><input id="editable" value="Editable text"><p id="locked" style="user-select:none">locked text</p>');
    await page.addScriptTag({ path: path.join(root, 'dist/chrome/content-scripts/clipboard-writer.js') });
    const clipboard = await page.evaluate(() => {
      const root = document.querySelector('#root');
      const range = document.createRange();
      range.selectNodeContents(root);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      const serialized = ClipboardWriter.serializeSelection();
      const editable = document.querySelector('#editable');
      editable.focus();
      editable.setSelectionRange(0, 8);
      const inputSerialized = ClipboardWriter.serializeSelection();
      const locked = document.querySelector('#locked');
      const before = getComputedStyle(locked).userSelect;
      ClipboardWriter.enableSelectionUnlock();
      const after = getComputedStyle(locked).userSelect;
      const sheetsEnabled = document.adoptedStyleSheets.length;
      ClipboardWriter.disableSelectionUnlock();
      return { serialized, inputSerialized, before, after, sheetsEnabled, sheetsDisabled: document.adoptedStyleSheets.length };
    });
    assert.match(clipboard.serialized.text, /Title/);
    assert.match(clipboard.serialized.text, /Hello bold world & link/);
    assert.match(clipboard.serialized.text, /Second\nline/);
    assert.match(clipboard.serialized.text, /One\n\n?Two/);
    assert(!clipboard.serialized.text.includes('bad()'), 'script content must be dropped');
    assert(!clipboard.serialized.html.includes('<script'));
    assert(!clipboard.serialized.html.includes('onclick'));
    assert(clipboard.serialized.html.includes('href="https://example.test/rel/path"'));
    assert.match(clipboard.serialized.html, /<b[^>]*style="[^"]*font-weight/);
    assert.equal(clipboard.serialized.hasRichContent, true);
    assert.equal(clipboard.inputSerialized.text, 'Editable');
    assert.equal(clipboard.before, 'none');
    assert.equal(clipboard.after, 'text');
    assert(clipboard.sheetsEnabled >= 1);
    assert(clipboard.sheetsDisabled < clipboard.sheetsEnabled);

    await page.route('https://example.test/content-scripts/results-panel.css', route => route.fulfill({ contentType: 'text/css', body: '' }));
    await page.setContent('<base href="https://example.test/"><p id="selection">snapopup</p>');
    await page.evaluate(() => { window.browser = { runtime: { getURL: resource => resource } }; });
    await page.addScriptTag({ path: path.join(root, 'dist/chrome/content-scripts/results-panel.js') });
    const panelState = await page.evaluate(async () => {
      try {
        ResultsPanel.show({
          query: 'snapopup',
          engine: { id: 'duckduckgo', name: 'DuckDuckGo', searchUrl: 'https://duckduckgo.com/?q=snapopup' },
          results: [{ title: 'Example result', url: 'https://example.com/a', snippet: 'Snippet text' }],
          tookMs: 3
        });
        await new Promise(resolve => setTimeout(resolve, 100));
        const host = document.querySelector('[data-snapopup-results-panel]');
        const exists = !!host;
        const openWhileShown = host && host.getAttribute('data-open');
        ResultsPanel.hide();
        await new Promise(resolve => setTimeout(resolve, 250));
        const hostAfterHide = document.querySelector('[data-snapopup-results-panel]');
        const hiddenState = hostAfterHide && hostAfterHide.getAttribute('data-open');
        // The host stays attached on purpose (removing it reloads the shadow stylesheet and caused the unstyled crash).
        ResultsPanel.show({
          query: 'snapopup',
          engine: { id: 'duckduckgo', name: 'DuckDuckGo', searchUrl: 'https://duckduckgo.com/?q=snapopup' },
          results: [{ title: 'Second open', url: 'https://example.com/b', snippet: 'Again' }],
          tookMs: 2
        });
        await new Promise(resolve => setTimeout(resolve, 100));
        const reopened = hostAfterHide && hostAfterHide.getAttribute('data-open');
        return { exists, openWhileShown, stillAttached: !!hostAfterHide, hiddenState, reopened };
      } catch (error) {
        return { error: String(error && error.stack || error) };
      }
    });
    assert.equal(panelState.error, undefined);
    assert.equal(panelState.exists, true);
    assert.equal(panelState.openWhileShown, 'true');
    assert.equal(panelState.stillAttached, true);
    assert.equal(panelState.hiddenState, 'false');
    assert.equal(panelState.reopened, 'true');
  } finally {
    await browser.close();
  }
});

test('inline AI panel action supports prompt modes, migrations and disabled engines inside groups', async () => {
  const bg = background();
  await bg.message('getPopupSettings');
  const defaults = structuredClone(bg.stored());
  assert.equal(defaults.aiProvider, 'free-qwen');
  assert.equal(defaults.aiApiKey, '');
  assert.equal(defaults.aiModel, '');
  assert.match(defaults.aiPromptLeft, /\{\{text\}\}/);
  const aiEngine = defaults.searchEngines.find(engine => engine.type === 'sss' && engine.id === 'aiPanel');
  assert(aiEngine);
  const translateIndex = defaults.searchEngines.findIndex(engine => engine.type === 'sss' && engine.id === 'translatePanel');
  const aiIndex = defaults.searchEngines.findIndex(engine => engine.type === 'sss' && engine.id === 'aiPanel');
  assert.equal(aiIndex, translateIndex + 1);

  const legacy = structuredClone(defaults);
  for (const key of ['aiProvider', 'aiApiKey', 'aiModel', 'aiBaseUrl', 'aiPromptLeft', 'aiPromptRight', 'aiPromptMiddle']) delete legacy[key];
  legacy.searchEngines = legacy.searchEngines.filter(engine => engine.id !== 'aiPanel');
  const migrated = background(legacy);
  await migrated.message('getPopupSettings');
  const stored = migrated.stored();
  assert.equal(stored.aiProvider, 'free-qwen');
  assert.equal(stored.aiPromptMiddle, defaults.aiPromptMiddle);
  const migratedTranslateIndex = stored.searchEngines.findIndex(engine => engine.id === 'translatePanel');
  const migratedAiIndex = stored.searchEngines.findIndex(engine => engine.id === 'aiPanel');
  assert.equal(migratedAiIndex, migratedTranslateIndex + 1);

  // A disabled child engine must still be delivered to content scripts so group menus can show it.
  const disabledChild = { ...custom('disabled-child'), name: 'Disabled child', isEnabled: false };
  const enabledChild = { ...custom('enabled-child'), name: 'Enabled child', isEnabled: true };
  const group = { ...custom('my-group'), type: 'group', name: 'My group', enginesUniqueIds: ['disabled-child', 'enabled-child'], color: '#3399ff', isEnabled: true };
  await bg.browser.storage.local.set({ ...defaults, searchEngines: [group, disabledChild, enabledChild] });
  const popupSettings = await bg.message('getPopupSettings');
  assert.deepEqual(popupSettings.settings.searchEngines.map(engine => engine.uniqueId), ['my-group', 'enabled-child']);
  assert.deepEqual(popupSettings.settings.groupChildEngines.map(engine => engine.uniqueId).sort(), ['disabled-child', 'enabled-child', 'my-group'].sort());

  const calls = [];
  bg.context.__aiCalls = calls;
  vm.runInContext(`AIAPI.fetchAnswer = async (text, button, settings) => {
    globalThis.__aiCalls.push([text, button, settings]);
    const chosen = AIAPI.getPromptForMode(settings, button);
    return {
      text,
      answer: '**Answer** for ' + text,
      mode: chosen.mode,
      modeLabel: AIAPI.getModeLabel(chosen.mode),
      provider: AIAPI.getProviderInfo(settings.provider, settings.model),
      prompt: AIAPI.buildPrompt(chosen.template, text),
      oneShot: true,
      tookMs: 5
    };
  };`, bg.context);
  await bg.browser.storage.local.set({ ...defaults, searchEngines: defaults.searchEngines, aiProvider: 'openai', aiApiKey: 'sk-test', aiModel: 'gpt-test', popupDarkMode: 'on' });
  await bg.message('getPopupSettings');
  bg.tabMessages.length = 0;
  await bg.message('engineClick', { engineId: aiEngine.uniqueId, selection: '  alpha beta  ', href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab', button: 1 }, contentScript);
  for (let i = 0; i < 100 && bg.tabMessages.filter(entry => entry.message.type === 'showAiPanel').length < 2; i++) await new Promise(resolve => setTimeout(resolve, 10));
  const panelMessages = bg.tabMessages.filter(entry => entry.message.type === 'showAiPanel');
  assert.equal(panelMessages.length, 2);
  assert.equal(panelMessages[0].message.payload.loading, true);
  assert.equal(panelMessages[0].message.payload.mode, 'middle');
  assert.equal(panelMessages[0].message.payload.modeLabel, 'Translate');
  assert.equal(panelMessages[0].message.payload.provider.id, 'openai');
  assert.equal(panelMessages[0].message.payload.provider.model, 'gpt-test');
  assert.equal(panelMessages[0].message.payload.oneShot, true);
  assert.equal(panelMessages[0].message.payload.darkMode, 'on');
  assert.match(panelMessages[0].message.payload.prompt, /alpha beta/);
  assert.equal(panelMessages[1].message.payload.answer, '**Answer** for alpha beta');
  assert.equal(panelMessages[1].message.payload.mode, 'middle');
  assert.equal(panelMessages[1].message.payload.darkMode, 'on');
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'alpha beta');
  assert.equal(calls[0][1], 1);
  assert.equal(calls[0][2].apiKey, 'sk-test');
  assert.equal(calls[0][2].provider, 'openai');
  assert.equal(calls[0][2].model, 'gpt-test');
  assert.equal(bg.created.length, 0, 'AI panel must not open tabs or windows');

  // Long-pressing AI Panel runs all three configured prompts concurrently.
  bg.tabMessages.length = 0;
  calls.length = 0;
  await bg.message('engineClick', { engineId: aiEngine.uniqueId, selection: 'multi text', href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab', button: 0, multi: true }, contentScript);
  for (let i = 0; i < 100 && bg.tabMessages.filter(entry => entry.message.type === 'showAiPanel').length < 2; i++) await new Promise(resolve => setTimeout(resolve, 10));
  const multiMessages = bg.tabMessages.filter(entry => entry.message.type === 'showAiPanel');
  assert.equal(multiMessages.length, 2);
  assert.equal(multiMessages[0].message.payload.multi, true);
  assert.equal(multiMessages[0].message.payload.modeLabel, 'All prompts');
  assert.equal(multiMessages[0].message.payload.variants.length, 3);
  assert(multiMessages[0].message.payload.variants.every(variant => variant.loading === true));
  assert.equal(multiMessages[1].message.payload.multi, true);
  assert.equal(multiMessages[1].message.payload.variants.length, 3);
  assert(multiMessages[1].message.payload.variants.every(variant => variant.answer === '**Answer** for multi text'));
  assert.deepEqual(calls.map(call => call[1]), [0, 1, 2]);
  assert.equal(bg.created.length, 0, 'AI panel must not open tabs or windows');
});

test('AI providers build OpenAI-compatible requests, prompt modes and actionable errors', async () => {
  const bg = background();
  await bg.message('getPopupSettings');
  const requests = [];
  const jsonResponse = (url, body, status = 200) => ({ ok: status >= 200 && status < 300, status, url, text: async () => typeof body === 'string' ? body : JSON.stringify(body) });
  bg.context.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), options });
    if (String(url).includes('error.test')) return jsonResponse(url, { error: { message: 'bad things' } }, 401);
    return jsonResponse(url, { choices: [{ message: { content: '  **答案**  ' } }] });
  };
  const baseSettings = { provider: 'free-qwen', apiKey: '', model: '', baseUrl: '', promptLeft: 'L {{text}}', promptRight: 'R {{text}}', promptMiddle: 'M' };

  const free = await bg.context.AIAPI.fetchAnswer('hello', 2, baseSettings);
  assert.equal(requests[0].url, 'https://api.free.ai/v1/chat/completions');
  assert.equal(requests[0].options.headers.Authorization, undefined);
  const body = JSON.parse(requests[0].options.body);
  assert.equal(body.model, 'qwen7b');
  assert.equal(body.stream, false);
  assert.equal(body.messages[0].content, 'R hello');
  assert.equal(body.messages.length, 1, 'AI panel is one-shot and sends no conversation history');
  assert.equal(free.answer, '**答案**');
  assert.equal(free.mode, 'right');
  assert.equal(free.oneShot, true);

  const custom = await bg.context.AIAPI.fetchAnswer('hello', 0, { ...baseSettings, provider: 'custom', baseUrl: 'https://host.test/v1', model: 'my-model', apiKey: 'key-1' });
  assert.equal(requests[1].url, 'https://host.test/v1/chat/completions');
  assert.equal(requests[1].options.headers.Authorization, 'Bearer key-1');
  assert.equal(JSON.parse(requests[1].options.body).model, 'my-model');
  assert.equal(custom.prompt, 'L hello');

  const flm = await bg.context.AIAPI.fetchAnswer('hello', 1, { ...baseSettings, provider: 'free-flm' });
  assert.equal(requests[2].options.headers.Authorization, 'Bearer flm_anonymous');
  assert.equal(JSON.parse(requests[2].options.body).model, 'auto');

  const missingKey = await bg.context.AIAPI.fetchAnswer('hello', 0, { ...baseSettings, provider: 'openai' }).then(() => '', error => String(error.message || error));
  assert.match(missingKey, /requires an API key/);

  const httpError = await bg.context.AIAPI.fetchAnswer('hello', 0, { ...baseSettings, provider: 'custom', baseUrl: 'https://error.test/v1' }).then(() => '', error => String(error.message || error));
  assert.match(httpError, /HTTP 401/);
  assert.match(httpError, /bad things/);

  assert.equal(bg.context.AIAPI.buildPrompt('No placeholder', 'selected'), 'No placeholder\n\nselected');
  assert.equal(bg.context.AIAPI.buildPrompt('Use {text} here', 'selected'), 'Use selected here');
  assert.equal(bg.context.AIAPI.normalizeMode(0), 'left');
  assert.equal(bg.context.AIAPI.normalizeMode(1), 'middle');
  assert.equal(bg.context.AIAPI.normalizeMode(2), 'right');
});

test('4.0.1 audit: AI profiles stay isolated, free providers never receive keys and content scripts only get non-secrets', async () => {
  const bg = background();
  await bg.message('getPopupSettings');
  const defaults = structuredClone(bg.stored());
  const aiEngine = defaults.searchEngines.find(engine => engine.type === 'sss' && engine.id === 'aiPanel');
  const captured = [];
  bg.context.__captured = captured;
  vm.runInContext(`AIAPI.fetchAnswer = async (text, button, settings) => {
    globalThis.__captured.push(settings);
    return { text, answer: 'ok', mode: 'left', modeLabel: 'Explain', provider: AIAPI.getProviderInfo(settings.provider, settings.model), prompt: text, oneShot: true, tookMs: 1 };
  };`, bg.context);
  await bg.browser.storage.local.set({
    ...defaults,
    aiProvider: 'openai',
    aiApiKey: '',
    aiModel: '',
    aiBaseUrl: '',
    translatePanelApiKey: 'deepl-secret',
    aiProviderProfiles: {
      openai: { apiKey: 'sk-openai', model: 'gpt-openai', baseUrl: 'https://api.openai.com/v1' },
      anthropic: { apiKey: 'sk-anthropic', model: 'claude-x', baseUrl: 'https://api.anthropic.com/v1' },
    },
  });
  await bg.message('getPopupSettings');
  const popupSettings = (await bg.message('getPopupSettings')).settings;
  for (const secretKey of ['aiApiKey', 'aiProviderProfiles', 'aiBaseUrl', 'aiProvider', 'aiModel', 'translatePanelApiKey', 'includeSecretsInBackups']) {
    assert.equal(popupSettings[secretKey], undefined, `content script settings must not expose ${secretKey}`);
  }
  bg.tabMessages.length = 0;
  await bg.message('engineClick', { engineId: aiEngine.uniqueId, selection: 'hello', href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab' }, contentScript);
  for (let i = 0; i < 100 && captured.length < 1; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(captured.at(-1).apiKey, 'sk-openai');
  assert.equal(captured.at(-1).model, 'gpt-openai');
  assert.equal(captured.at(-1).baseUrl, 'https://api.openai.com/v1');

  await bg.browser.storage.local.set({
    ...defaults,
    aiProvider: 'free-qwen',
    aiProviderProfiles: { 'free-qwen': { apiKey: 'must-not-leak', model: '', baseUrl: '' } },
  });
  await bg.message('getPopupSettings');
  bg.tabMessages.length = 0;
  await bg.message('engineClick', { engineId: aiEngine.uniqueId, selection: 'hello', href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab' }, contentScript);
  for (let i = 0; i < 100 && captured.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(captured.at(-1).apiKey, '', 'free providers must never receive a saved key');
  const insecure = vm.runInContext(`(() => { try { AIAPI.validateBaseUrl('http://evil.example/v1'); return 'accepted'; } catch (error) { return 'rejected'; } })()`, bg.context);
  assert.equal(insecure, 'rejected');
  const local = vm.runInContext(`AIAPI.validateBaseUrl('http://127.0.0.1:11434/v1').toString()`, bg.context);
  assert.equal(local, 'http://127.0.0.1:11434/v1');
});

test('4.0.1 audit: a newer panel request aborts the old one and stale responses are not delivered', async () => {
  const bg = background();
  await bg.message('getPopupSettings');
  const defaults = structuredClone(bg.stored());
  const panelEngine = { type: 'sss', uniqueId: 'panel', id: 'searchResultsPanel', isEnabled: true, isEnabledInContextMenu: true };
  await bg.browser.storage.local.set({ ...defaults, searchEngines: [...defaults.searchEngines, panelEngine], resultsPanelProvider: 'bing' });
  await bg.message('getPopupSettings');
  const calls = [];
  bg.context.__panelCalls = calls;
  vm.runInContext(`SearchResults.fetchResults = (query, providerId, maxResults, signal) => new Promise((resolve, reject) => {
    const entry = { query, signal, aborted: false };
    globalThis.__panelCalls.push(entry);
    signal.addEventListener('abort', () => {
      entry.aborted = true;
      const error = new Error('Request cancelled');
      error.name = 'AbortError';
      reject(error);
    });
    if (query === 'second') resolve({ query, engine: SearchResults.getProviderInfo(providerId, query), results: [{ title: 'Second', url: 'https://second.test/', snippet: '' }], tookMs: 2 });
  });`, bg.context);
  bg.tabMessages.length = 0;
  await bg.message('engineClick', { engineId: 'panel', selection: 'first', href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab', documentToken: 'doc-one' }, contentScript);
  for (let i = 0; i < 100 && calls.length < 1; i++) await new Promise(resolve => setTimeout(resolve, 10));
  await bg.message('engineClick', { engineId: 'panel', selection: 'second', href: 'https://fixture.test/', openingBehaviour: 'new-bg-tab', documentToken: 'doc-two' }, contentScript);
  for (let i = 0; i < 100 && !bg.tabMessages.some(entry => entry.message.type === 'showResultsPanel' && entry.message.payload?.query === 'second' && !entry.message.payload.loading); i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(calls[0].aborted, true, 'the previous request must be cancelled when a new one starts');
  assert.equal(calls.length, 2);
  const resultsMessages = bg.tabMessages.filter(entry => entry.message.type === 'showResultsPanel');
  assert.equal(resultsMessages.filter(entry => entry.message.payload?.query === 'first' && !entry.message.payload.loading).length, 0, 'stale results must never be sent');
  const secondFinal = resultsMessages.find(entry => entry.message.payload?.query === 'second' && !entry.message.payload.loading);
  assert(secondFinal);
  assert.equal(secondFinal.message.documentToken, 'doc-two');
  assert.equal(typeof secondFinal.message.requestId, 'number');
  const loadings = resultsMessages.filter(entry => entry.message.payload?.loading);
  assert.equal(loadings.length, 2);
  assert(loadings[1].message.requestId > loadings[0].message.requestId);
  assert.equal(loadings[1].message.documentToken, 'doc-two');
});

test('4.0.1 audit: network timeouts and response size limits cover body streaming', async () => {
  const bg = background();
  await bg.message('getPopupSettings');
  const result = await vm.runInContext(`(async () => {
    const originalFetch = globalThis.fetch;
    let tooLarge = '';
    let cancelled = false;
    globalThis.fetch = async () => ({
      ok: true, status: 200, url: 'https://size.test/',
      body: { getReader() { return { async read() { return { done: false, value: new Uint8Array(4096) }; }, async cancel() { cancelled = true; } }; } }
    });
    try { await Network.fetchText('https://size.test/', {}, { timeoutMs: 1000, maxBytes: 1024, tooLargeMessage: 'too big' }); }
    catch (error) { tooLarge = error.message; }
    let timedOut = '';
    globalThis.fetch = async (url, init) => ({
      ok: true, status: 200, url: 'https://slow.test/',
      body: { getReader() { return { read() { return new Promise((resolve, reject) => init.signal.addEventListener('abort', () => { const error = new Error('aborted'); error.name = 'AbortError'; reject(error); })); }, async cancel() { cancelled = true; } }; } }
    });
    try { await Network.fetchText('https://slow.test/', {}, { timeoutMs: 30, maxBytes: 1024, timeoutMessage: 'timed out' }); }
    catch (error) { timedOut = error.message; }
    globalThis.fetch = originalFetch;
    return { tooLarge, timedOut, cancelled };
  })()`, bg.context);
  assert.equal(result.tooLarge, 'too big');
  assert.equal(result.timedOut, 'timed out');
  assert.equal(result.cancelled, true);
});
