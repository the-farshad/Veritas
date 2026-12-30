// YouTube: labels or hides AI-generated videos in feeds, search, and
// recommendations, and on the watch and Shorts pages. youtube-data.js reads
// YouTube's JSON in the page and posts each video's channel and YouTube's
// own "How this was made" AI disclosures here.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const { page, decide, toChannelKey } = globalThis.Veritas;
  const channelOf = new Map(); // videoId → channelId
  const handleOf = new Map(); // channelId → '@handle'
  const channelOfHandle = new Map(); // '@handle' → channelId
  let community = new Set();
  let warnlist = new Set();
  let labeled = new Set(); // videos YouTube labels as made with AI
  let saveTimer = null;
  const MAX_LABELED = 5000;

  // Outermost elements of a video in a feed, search, or recommendations.
  const ITEMS = [
    'ytd-rich-item-renderer',
    'ytd-video-renderer',
    'ytd-compact-video-renderer',
    'ytd-grid-video-renderer',
    'ytd-playlist-video-renderer',
    'ytd-playlist-panel-video-renderer',
    'ytd-reel-item-renderer',
    'yt-lockup-view-model',
    'ytm-shorts-lockup-view-model',
    'ytm-shorts-lockup-view-model-v2',
    'ytm-video-with-context-renderer',
    'ytm-compact-video-renderer',
  ].join(', ');
  const THUMBNAIL = 'yt-thumbnail-view-model, ytd-thumbnail, a#thumbnail, .shortsLockupViewModelHostThumbnailContainer';

  api.storage.local.get({ communityChannels: '', communityWarnChannels: '', labeledVideos: [] }).then((items) => {
    community = new Set(items.communityChannels.split('\n'));
    warnlist = new Set(items.communityWarnChannels.split('\n'));
    labeled = new Set([...items.labeledVideos, ...labeled]);
    page.ready.then(scan);
  });
  page.onChange((changes) => {
    if (changes.communityChannels) community = new Set((changes.communityChannels.newValue ?? '').split('\n'));
    if (changes.communityWarnChannels) warnlist = new Set((changes.communityWarnChannels.newValue ?? '').split('\n'));
    // Videos that another YouTube tab saw labeled.
    for (const videoId of changes.labeledVideos?.newValue ?? []) labeled.add(videoId);
  });

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.data?.source !== 'veritas-youtube') return;
    const { videos = [], handles = [], disclosures = [] } = event.data;
    for (const [videoId, channelId] of videos) channelOf.set(videoId, channelId);
    for (const [channelId, handle] of handles) {
      handleOf.set(channelId, handle);
      channelOfHandle.set(handle, channelId);
    }
    for (const videoId of disclosures) remember(videoId);
    page.ready.then(scan);
  });

  // Keeps the videos YouTube labeled, so they are recognized later in feeds,
  // where YouTube does not show its label.
  function remember(videoId) {
    if (labeled.has(videoId)) return;
    labeled.add(videoId);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => api.storage.local.set({ labeledVideos: [...labeled].slice(-MAX_LABELED) }), 1000);
  }

  // Returns [signals, reason] for a video, or an empty list of signals.
  function signalsFor(videoId, channelId) {
    const { settings } = page;
    const keys = channelId ? [channelId, handleOf.get(channelId)].filter(Boolean) : [];
    const signals = [];
    const reasons = [];
    if (settings.platformLabels && labeled.has(videoId)) {
      signals.push('platform');
      reasons.push('YouTube labels this video as made with AI');
    }
    if (settings.communityLists && community.has(channelId)) {
      signals.push('community');
      reasons.push('the channel is on the AiSList community list');
    } else if (settings.communityLists && warnlist.has(channelId)) {
      signals.push('warnlist');
      reasons.push('the channel is on the AiSList warnlist');
    }
    const own = settings.ownChannels.map(toChannelKey);
    if (keys.some((key) => own.includes(key))) {
      signals.push('own');
      reasons.push('you marked this channel as AI');
    }
    const allowed = settings.allowedChannels.map(toChannelKey);
    if (keys.some((key) => allowed.includes(key))) signals.push('allowed');
    return [signals, reasons.length ? `Veritas: ${reasons.join('; ')}.` : ''];
  }

  function verdictFor(videoId, channelId) {
    const { settings } = page;
    if (!settings.aiMedia || !settings.sites.youtube || !videoId) return [null, ''];
    const [signals, reason] = signalsFor(videoId, channelId);
    return [decide(signals, settings.action), reason];
  }

  function itemVideo(item) {
    const link = item.querySelector('a[href*="/watch?v="], a[href^="/shorts/"]');
    const href = link?.getAttribute('href') ?? '';
    return href.match(/[?&]v=([\w-]{11})/)?.[1] ?? href.match(/^\/shorts\/([\w-]{11})/)?.[1] ?? null;
  }

  function itemChannel(item, videoId) {
    if (channelOf.has(videoId)) return channelOf.get(videoId);
    for (const link of item.querySelectorAll('a[href^="/@"], a[href^="/channel/"]')) {
      const key = toChannelKey(link.getAttribute('href'));
      // A handle whose channel ID is unknown still matches the user's lists.
      if (key) return channelOfHandle.get(key) ?? key;
    }
    return null;
  }

  function scan() {
    for (const item of document.querySelectorAll(ITEMS)) {
      if (item.parentElement?.closest(ITEMS)) continue; // the outer element is handled
      const videoId = itemVideo(item);
      const [verdict, reason] = verdictFor(videoId, itemChannel(item, videoId));
      if (verdict) page.mark(item, verdict, reason, item.querySelector(THUMBNAIL) ?? item);
      else if (item.dataset.veritas) page.unmark(item);
    }
    scanPlayer();
    scanFeatures();
  }

  // The watch or Shorts page of a video: a badge on the player, or, when
  // hiding, a cover over it with the video paused. The player may appear
  // after the first scan, so each scan checks it again.
  let player = { videoId: null, verdict: null, element: null, remove: () => {} };
  const shown = new Set(); // videos the user chose to show anyway
  function scanPlayer() {
    const videoId = currentVideoId();
    let [verdict, reason] = verdictFor(videoId, channelOf.get(videoId));
    if (verdict === 'hide' && shown.has(videoId)) verdict = null;
    const element = verdict ? playerElement() : null;
    if (player.videoId === videoId && player.verdict === verdict && player.element === element) return;
    player.remove();
    player = { videoId, verdict, element, remove: () => {} };
    if (!element) return;
    if (verdict === 'label') {
      page.mark(element, 'label', reason);
      player.remove = () => page.unmark(element);
      return;
    }
    const video = element.querySelector('video');
    const pause = () => video.pause();
    pause();
    video.addEventListener('play', pause);
    const uncover = page.cover(element, `${reason} Hidden by Veritas.`, () => {
      video.removeEventListener('play', pause);
      shown.add(videoId);
    });
    player.remove = () => {
      uncover();
      video.removeEventListener('play', pause);
    };
  }

  function currentVideoId() {
    if (location.pathname === '/watch') return new URLSearchParams(location.search).get('v');
    return location.pathname.match(/^\/shorts\/([\w-]{11})/)?.[1] ?? null;
  }

  // The visible player: the watch page's, or the active Short's.
  function playerElement() {
    const players = [...document.querySelectorAll('.html5-video-player')];
    return players.find((element) => element.getClientRects().length && element.querySelector('video')) ?? null;
  }

  // YouTube's own AI features (experimental): the Ask button on watch pages.
  function scanFeatures() {
    if (!page.settings.aiFeatures || !page.settings.sites.youtube) return;
    for (const button of document.querySelectorAll('ytd-watch-metadata button')) {
      if (/^\s*Ask\s*$/.test(button.textContent)) page.hideFeature(button.closest('yt-button-view-model, ytd-button-renderer') ?? button);
    }
  }

  // The channel behind a right-clicked link or the current page, for the
  // context menu.
  api.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type !== 'resolve-channel') return;
    const url = new URL(message.url, location.href);
    const key = toChannelKey(url.pathname);
    const videoId = url.searchParams.get('v') ?? url.pathname.match(/^\/shorts\/([\w-]{11})/)?.[1];
    const channelId = key ?? channelOf.get(videoId) ?? null;
    sendResponse(handleOf.get(channelId) ?? channelId);
  });

  page.ready.then(() => page.watch(scan));
})();
