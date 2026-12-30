// Edits Veritas's settings, kept in storage.local on this device.
const api = globalThis.browser ?? globalThis.chrome;
const { DEFAULT_SETTINGS, toChannelKey, toHost } = globalThis.Veritas;
const $ = (id) => document.getElementById(id);
const boxes = {
  aiMedia: $('ai-media'),
  aiFeatures: $('ai-features'),
  aiText: $('ai-text'),
  platformLabels: $('platform-labels'),
  communityLists: $('community-lists'),
  imageMetadata: $('image-metadata'),
};
const lists = { ownChannels: $('own-channels'), allowedChannels: $('allowed-channels'), ownSites: $('own-sites') };
const siteBoxes = [...document.querySelectorAll('[data-site]')];
const actionRadios = [...document.querySelectorAll('[name="action"]')];
const status = $('status');

function show(settings) {
  for (const [key, box] of Object.entries(boxes)) box.checked = settings[key];
  for (const [key, area] of Object.entries(lists)) area.value = settings[key].join('\n');
  for (const box of siteBoxes) box.checked = settings.sites[box.dataset.site] !== false;
  for (const radio of actionRadios) radio.checked = radio.value === settings.action;
}

async function showListStatus() {
  const { communityLists, communityChannels = '', communitySites = [], communityUpdated, communityError } =
    await api.storage.local.get(['communityLists', 'communityChannels', 'communitySites', 'communityUpdated', 'communityError']);
  const channels = communityChannels ? communityChannels.split('\n').length : 0;
  $('list-status').textContent =
    communityLists === false
      ? 'Turned off.'
      : communityError
        ? `Download failed: ${communityError}.`
        : communityUpdated
          ? `${channels.toLocaleString()} channels and ${communitySites.length.toLocaleString()} sites, updated ${new Date(communityUpdated).toLocaleString()}.`
          : 'Not downloaded yet.';
}

api.storage.local.get(DEFAULT_SETTINGS).then(show);
showListStatus();
api.storage.onChanged.addListener((changes) => {
  if (changes.communityUpdated || changes.communityError || changes.communityLists) showListStatus();
});

$('update-lists').addEventListener('click', async () => {
  $('list-status').textContent = 'Downloading…';
  await api.runtime.sendMessage({ type: 'update-lists' });
  showListStatus();
});

// Returns [entries, invalid lines] for a list textarea.
function parseList(area, normalize) {
  const lines = area.value.split('\n').map((line) => line.trim()).filter(Boolean);
  const invalid = lines.filter((line) => !normalize(line));
  return [[...new Set(lines.map(normalize).filter(Boolean))], invalid];
}

$('save').addEventListener('click', async () => {
  const [ownChannels, badOwn] = parseList(lists.ownChannels, toChannelKey);
  const [allowedChannels, badAllowed] = parseList(lists.allowedChannels, toChannelKey);
  const [ownSites, badSites] = parseList(lists.ownSites, toHost);
  const invalid = [...badOwn, ...badAllowed, ...badSites];
  if (invalid.length) {
    status.textContent = `Not a channel or site: ${invalid.join(', ')}`;
    return;
  }
  const settings = Object.fromEntries(Object.entries(boxes).map(([key, box]) => [key, box.checked]));
  const origins = settings.imageMetadata ? ['<all_urls>'] : settings.aiText ? ownSites.map((host) => `*://*.${host}/*`) : [];

  // Browsers only show a permission request directly in response to a
  // click, so it has to come before anything else that waits.
  if (origins.length && !(await api.permissions.request({ origins }))) {
    status.textContent = 'Veritas was not allowed on those sites, so nothing was saved.';
    return;
  }

  Object.assign(settings, {
    action: actionRadios.find((radio) => radio.checked)?.value ?? 'label',
    sites: Object.fromEntries(siteBoxes.map((box) => [box.dataset.site, box.checked])),
    ownChannels,
    allowedChannels,
    ownSites,
  });
  await api.storage.local.set(settings);
  show(settings);
  status.textContent = 'Saved.';
});
