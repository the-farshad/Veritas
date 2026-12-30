const test = require('node:test');
const assert = require('node:assert/strict');

// A fake extension API with context menus, and a YouTube tab whose content
// script resolves every link to the same channel.
const listeners = { installed: [], clicked: [] };
const state = { stored: { communityLists: false }, menus: [], requested: [] };
const ignored = { addListener() {} };
globalThis.browser = {
  runtime: { onInstalled: { addListener: (fn) => listeners.installed.push(fn) }, onStartup: ignored, onMessage: ignored },
  action: { onClicked: ignored },
  alarms: { create() {}, onAlarm: ignored },
  contextMenus: { create: (menu) => state.menus.push(menu), onClicked: { addListener: (fn) => listeners.clicked.push(fn) } },
  storage: {
    local: {
      get: async (keys) => ({ ...keys, ...state.stored }),
      set: async (items) => Object.assign(state.stored, items),
      remove: async () => {},
    },
    onChanged: ignored,
  },
  permissions: {
    contains: async () => false,
    request: async ({ origins }) => state.requested.push(...origins) && true,
    onAdded: ignored,
    onRemoved: ignored,
  },
  scripting: { unregisterContentScripts: async () => {}, registerContentScripts: async () => {} },
  tabs: { sendMessage: async (tabId, message) => (message.type === 'resolve-channel' ? '@SomeChannel' : null) },
};
globalThis.Veritas = { ...require('../src/settings.js'), ...require('../src/lists.js'), ...require('../src/metadata.js') };
require('../src/background.js');
const click = (menuItemId, info = {}) => listeners.clicked[0]({ menuItemId, ...info }, { id: 1 });

test('creates the menu items on install', () => {
  listeners.installed[0]();
  assert.deepEqual(
    state.menus.map((menu) => menu.id),
    ['mark-channel', 'allow-channel', 'mark-site'],
  );
});

test('moves a channel between the mark and never-mark lists', async () => {
  await click('mark-channel', { linkUrl: 'https://www.youtube.com/watch?v=abcdefghijk' });
  assert.deepEqual(state.stored.ownChannels, ['@somechannel']);
  await click('allow-channel', { pageUrl: 'https://www.youtube.com/@SomeChannel' });
  assert.deepEqual(state.stored.allowedChannels, ['@somechannel']);
  assert.deepEqual(state.stored.ownChannels, []);
});

test('adds a site and asks for access to it', async () => {
  await click('mark-site', { pageUrl: 'https://www.ai-written.example/article/1' });
  assert.deepEqual(state.stored.ownSites, ['ai-written.example']);
  assert.deepEqual(state.requested, ['*://*.ai-written.example/*']);
});
