const test = require('node:test');
const assert = require('node:assert/strict');

// A fake extension API without context menus, as on Firefox for Android.
const listeners = { installed: [], storage: [], message: [] };
const state = { stored: {}, granted: new Set(), registered: [], downloads: [] };
const ignored = { addListener() {} };
const on = (list) => ({ addListener: (fn) => listeners[list].push(fn) });
globalThis.browser = {
  runtime: { onInstalled: on('installed'), onStartup: ignored, onMessage: on('message'), openOptionsPage() {} },
  action: { onClicked: ignored },
  alarms: { create() {}, onAlarm: ignored },
  storage: {
    local: {
      get: async (keys) =>
        Array.isArray(keys)
          ? Object.fromEntries(keys.filter((key) => key in state.stored).map((key) => [key, state.stored[key]]))
          : { ...keys, ...state.stored },
      set: async (items) => {
        Object.assign(state.stored, items);
        const changes = Object.fromEntries(Object.entries(items).map(([key, value]) => [key, { newValue: value }]));
        for (const fn of listeners.storage) fn(changes, 'local');
      },
      remove: async (keys) => {
        for (const key of keys) delete state.stored[key];
      },
    },
    onChanged: on('storage'),
  },
  permissions: { contains: async ({ origins }) => state.granted.has(origins[0]), onAdded: ignored, onRemoved: ignored },
  scripting: {
    unregisterContentScripts: async () => {
      state.registered = [];
    },
    registerContentScripts: async (scripts) => {
      state.registered = scripts;
    },
  },
  tabs: {},
};

const ID = (n) => `UC${String(n).padStart(22, '0')}`;
const AI_IMAGE = Buffer.from('\xff\xd8 http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia', 'latin1');
globalThis.fetch = async (url) => {
  state.downloads.push(url);
  const body = url.includes('blocklist_channelids')
    ? `! comment\n${ID(1)}\n${ID(2)}\n`
    : url.includes('warnlist')
      ? `${ID(3)}\n`
      : url.includes('uBlacklist')
        ? '*://*.lexica.art/*\n'
        : AI_IMAGE;
  return new Response(body, { status: 200 });
};

globalThis.Veritas = { ...require('../src/settings.js'), ...require('../src/lists.js'), ...require('../src/metadata.js') };
require('../src/background.js');
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const changeSettings = async (settings, granted = []) => {
  state.granted = new Set(granted);
  await browser.storage.local.set(settings);
  await settle();
};

test('downloads the community lists on install, then once a day', async () => {
  listeners.installed[0]();
  await settle();
  assert.equal(state.stored.communityChannels, `${ID(1)}\n${ID(2)}`);
  assert.equal(state.stored.communityWarnChannels, ID(3));
  assert.deepEqual(state.stored.communitySites, ['lexica.art']);
  assert.equal(state.downloads.length, 3);
  listeners.installed[0]();
  await settle();
  assert.equal(state.downloads.length, 3);
});

test('removes the community lists when they are turned off', async () => {
  await changeSettings({ communityLists: false });
  assert.equal(state.stored.communityChannels, undefined);
  assert.equal(state.stored.communitySites, undefined);
  await changeSettings({ communityLists: true });
  assert.equal(state.stored.communityChannels, `${ID(1)}\n${ID(2)}`);
});

test('registers web.js only where the user allowed access', async () => {
  await changeSettings({ imageMetadata: true }, ['<all_urls>']);
  assert.deepEqual(state.registered[0].matches, ['<all_urls>']);
  assert.deepEqual(state.registered[0].js, ['settings.js', 'page.js', 'web.js']);

  await changeSettings({ imageMetadata: false, aiText: true, ownSites: ['a.example', 'b.example'] }, ['*://*.b.example/*']);
  assert.deepEqual(state.registered[0].matches, ['*://*.b.example/*']);

  await changeSettings({ aiText: false });
  assert.deepEqual(state.registered, []);
});

test('reports AI provenance metadata in images', async () => {
  const result = await new Promise((resolve) => {
    const keepOpen = listeners.message[0]({ type: 'check-image', url: 'https://images.example/a.jpg' }, {}, resolve);
    assert.equal(keepOpen, true);
  });
  assert.equal(result, 'xmp');
  const ignoredUrl = await new Promise((resolve) => listeners.message[0]({ type: 'check-image', url: 'data:image/png;base64,' }, {}, resolve));
  assert.equal(ignoredUrl, null);
});
