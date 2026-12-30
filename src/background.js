// Background script: downloads the community lists once a day, reads image
// files for web.js, runs the context menu that adds channels and sites to
// the user's lists, and registers web.js on all websites once the user
// allows access to them.
const api = globalThis.browser ?? globalThis.chrome;
if (typeof importScripts === 'function') importScripts('settings.js', 'lists.js', 'metadata.js');
const { DEFAULT_SETTINGS, COMMUNITY_LISTS, parseChannelList, parseSiteList, aiProvenance, toChannelKey, toHost } =
  globalThis.Veritas;
const DAY = 24 * 60 * 60 * 1000;
const ALL_SITES = ['<all_urls>'];
const sitePattern = (host) => `*://*.${host}/*`;
const WEB_SCRIPT = 'web';
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const YOUTUBE = ['*://www.youtube.com/*', '*://m.youtube.com/*'];

api.runtime.onInstalled.addListener(() => {
  // Firefox for Android has no context menus.
  api.contextMenus?.create({ id: 'mark-channel', title: 'Mark this channel as AI', contexts: ['link', 'page'], documentUrlPatterns: YOUTUBE });
  api.contextMenus?.create({ id: 'allow-channel', title: 'Never mark this channel as AI', contexts: ['link', 'page'], documentUrlPatterns: YOUTUBE });
  api.contextMenus?.create({ id: 'mark-site', title: 'Mark this site as AI content', contexts: ['page'] });
  start();
});
api.runtime.onStartup.addListener(start);
api.action.onClicked.addListener(() => api.runtime.openOptionsPage());

function start() {
  api.alarms.create('community-lists', { periodInMinutes: 60 });
  updateLists().catch(() => {});
  scheduleSync();
}

api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'community-lists') updateLists().catch(() => {});
});

api.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.communityLists) updateLists({ force: true }).catch(() => {});
  if (changes.imageMetadata || changes.aiText || changes.ownSites) scheduleSync();
});
api.permissions.onAdded.addListener(scheduleSync);
api.permissions.onRemoved.addListener(scheduleSync);

// Downloads the lists when they are more than a day old (or now, with
// force), or removes them when community lists are turned off. Returns the
// stored list status.
let updating = null;
function updateLists({ force = false } = {}) {
  updating ??= (async () => {
    const { communityLists, communityUpdated = 0 } = await api.storage.local.get({ ...DEFAULT_SETTINGS, communityUpdated: 0 });
    if (!communityLists) {
      await api.storage.local.remove([...Object.keys(COMMUNITY_LISTS), 'communityUpdated', 'communityError']);
      return;
    }
    if (!force && Date.now() - communityUpdated < DAY) return;
    try {
      const [channels, warnChannels, sites] = await Promise.all(Object.values(COMMUNITY_LISTS).map(download));
      await api.storage.local.set({
        communityChannels: parseChannelList(channels).join('\n'),
        communityWarnChannels: parseChannelList(warnChannels).join('\n'),
        communitySites: parseSiteList(sites),
        communityUpdated: Date.now(),
        communityError: '',
      });
    } catch (error) {
      await api.storage.local.set({ communityError: error.message });
    }
  })().finally(() => (updating = null));
  return updating;
}

async function download(url) {
  // no-cache revalidates with the server, which answers "not modified"
  // when the list is unchanged.
  const response = await fetch(url, { cache: 'no-cache', credentials: 'omit' });
  if (!response.ok) throw new Error(`${new URL(url).pathname.split('/').pop()}: HTTP ${response.status}`);
  return response.text();
}

// Runs registrations one at a time, so they never overlap.
let syncing = Promise.resolve();
function scheduleSync() {
  syncing = syncing.then(syncWebScript).catch((error) => console.warn(`Veritas: ${error.message}`));
}

// web.js runs on all websites when image metadata is turned on, or on the
// sites in the user's list when AI-written text is, limited to the sites the
// user allowed Veritas to access.
async function syncWebScript() {
  const { imageMetadata, aiText, ownSites } = await api.storage.local.get(DEFAULT_SETTINGS);
  const origins = imageMetadata ? ALL_SITES : aiText ? ownSites.map(sitePattern) : [];
  const granted = [];
  for (const origin of origins) if (await api.permissions.contains({ origins: [origin] })) granted.push(origin);
  await api.scripting.unregisterContentScripts({ ids: [WEB_SCRIPT] }).catch(() => {});
  if (!granted.length) return;
  await api.scripting.registerContentScripts([
    {
      id: WEB_SCRIPT,
      matches: granted,
      js: ['settings.js', 'page.js', 'web.js'],
      css: ['veritas.css'],
      runAt: 'document_idle',
    },
  ]);
}

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'check-image') {
    checkImage(message.url).then(sendResponse, () => sendResponse(null));
    return true;
  }
  if (message.type === 'update-lists') {
    updateLists({ force: true }).then(() => sendResponse(true), () => sendResponse(false));
    return true;
  }
  return false;
});

// Reads an image file and returns 'c2pa', 'xmp', or null. The request goes
// to the same URL the page already loaded, without cookies.
async function checkImage(url) {
  if (!/^https?:/.test(url)) return null;
  const response = await fetch(url, { credentials: 'omit' });
  if (!response.ok || Number(response.headers.get('content-length')) > MAX_IMAGE_BYTES) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  return bytes.length > MAX_IMAGE_BYTES ? null : aiProvenance(bytes);
}

api.contextMenus?.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'mark-site') {
    const host = toHost(info.pageUrl ?? '');
    if (!host) return;
    // A permission request must come directly from the click, before any
    // wait; access to the site lets web.js mark its pages.
    const granted = api.permissions.request({ origins: [sitePattern(host)] }).catch(() => false);
    await addTo('ownSites', host);
    await granted;
    return;
  }
  const url = info.linkUrl ?? info.pageUrl;
  const channel = await api.tabs.sendMessage(tab.id, { type: 'resolve-channel', url }).catch(() => null);
  const key = channel && toChannelKey(channel);
  if (!key) return;
  const [add, remove] = info.menuItemId === 'mark-channel' ? ['ownChannels', 'allowedChannels'] : ['allowedChannels', 'ownChannels'];
  await addTo(add, key, remove);
});

// Adds an entry to one of the user's lists, and removes it from the other.
async function addTo(list, entry, otherList) {
  const settings = await api.storage.local.get(DEFAULT_SETTINGS);
  const update = { [list]: [...new Set([...settings[list], entry])] };
  if (otherList) update[otherList] = settings[otherList].filter((item) => toChannelKey(item) !== entry);
  await api.storage.local.set(update);
}
