// Runs in YouTube's page (the MAIN world), because the data Veritas needs is
// only in YouTube's own JSON: the page's initial data and the responses of
// its internal API (youtubei), which feeds, search, recommendations, and
// Shorts load with fetch. The page shows feed items without their channel
// IDs, and the "How this was made" AI disclosure only on the video's own
// page. This script reads responses without changing them and posts what it
// finds to youtube.js; it has no access to the extension.
(() => {
  // Feed, search, and recommendation items that carry a video and its channel.
  const ITEMS = [
    'lockupViewModel',
    'videoRenderer',
    'compactVideoRenderer',
    'gridVideoRenderer',
    'playlistVideoRenderer',
    'playlistPanelVideoRenderer',
    'endScreenVideoRenderer',
    'reelItemRenderer',
    'shortsLockupViewModel',
    'videoWithContextRenderer',
  ];
  // The disclosure links to this help article, in every language.
  const DISCLOSURE_HELP = 'support.google.com/youtube/answer/15447836';
  // YouTube's AI label in its interface languages, for example "Made with
  // AI", "Mit KI erstellt", "Créé avec l'IA", "Создано с помощью ИИ", "AI로
  // 제작". The same section can also say "Captured with a camera".
  const AI_LABEL = /(?<![A-Za-z])(AI|IA|KI)(?![A-Za-z])|ИИ|هوش مصنوعی|الذكاء الاصطناعي|[Yy]apay zeka|एआई/u;
  const CHANNEL_ID = /^UC[\w-]{22}$/;
  const VIDEO_ID = /^[\w-]{11}$/;

  // Returns what a JSON value holds: videos: [videoId, channelId] pairs,
  // handles: [channelId, '@handle'] pairs, and disclosures: the IDs of
  // videos YouTube labels as made with AI. `shortId` is the Short in the
  // page's address, if any.
  function collect(json, shortId = null) {
    const found = { videos: [], handles: [], disclosures: [] };
    const current = currentVideoId(json, shortId);
    walk(json, (node) => {
      for (const key of ITEMS) {
        const item = node[key];
        if (!item || typeof item !== 'object') continue;
        const videoId = itemVideoId(item);
        const channels = new Set();
        walk(item, (inner) => {
          const id = inner.browseEndpoint?.browseId;
          if (typeof id === 'string' && CHANNEL_ID.test(id)) channels.add(id);
        });
        if (videoId && channels.size === 1) found.videos.push([videoId, [...channels][0]]);
      }
      // videoDetails in player responses
      if (VIDEO_ID.test(node.videoId) && CHANNEL_ID.test(node.channelId)) found.videos.push([node.videoId, node.channelId]);
      const endpoint = node.browseEndpoint;
      if (CHANNEL_ID.test(endpoint?.browseId) && /^\/@/.test(endpoint.canonicalBaseUrl)) {
        found.handles.push([endpoint.browseId, decodeURIComponent(endpoint.canonicalBaseUrl.slice(1)).toLowerCase()]);
      }
      const label = disclosureLabel(node);
      if (label && current && AI_LABEL.test(label)) found.disclosures.push(current);
    });
    return found;
  }

  function itemVideoId(item) {
    const id =
      item.videoId ??
      item.contentId ??
      item.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId ??
      item.navigationEndpoint?.reelWatchEndpoint?.videoId;
    return VIDEO_ID.test(id) ? id : null;
  }

  // The video a watch page or Shorts response is about. Shorts data does not
  // name its video, but it arrives once the address shows the Short, and its
  // overlay (the like and subscribe buttons) refers to it. Data that YouTube
  // loads ahead for the next Shorts has no overlay.
  function currentVideoId(json, shortId) {
    for (const node of Array.isArray(json) ? json : [json]) {
      const endpoint = node?.currentVideoEndpoint ?? node?.response?.currentVideoEndpoint;
      const id = endpoint?.watchEndpoint?.videoId ?? endpoint?.reelWatchEndpoint?.videoId;
      if (VIDEO_ID.test(id)) return id;
      if (shortId && node?.overlay && JSON.stringify(node.overlay).includes(`"${shortId}"`)) return shortId;
    }
    return null;
  }

  // Shorts use howThisWasMadeSectionViewModel with the label in bodyHeader;
  // watch pages use a list item with the label in trailingLabel.
  function disclosureLabel(node) {
    const section = node.howThisWasMadeSectionViewModel;
    if (section && JSON.stringify(section).includes(DISCLOSURE_HELP)) return section.bodyHeader?.content ?? null;
    const item = node.listItemViewModel;
    if (item?.trailingLabel && JSON.stringify(item).includes(DISCLOSURE_HELP)) return item.trailingLabel.content ?? null;
    return null;
  }

  function walk(value, visit) {
    const stack = [value];
    while (stack.length) {
      const node = stack.pop();
      if (Array.isArray(node)) {
        stack.push(...node);
      } else if (node && typeof node === 'object') {
        visit(node);
        for (const key in node) {
          const child = node[key];
          if (child && typeof child === 'object') stack.push(child);
        }
      }
    }
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { collect };
    return;
  }

  // Page scripts can see and fake these messages, which at worst gets a
  // video labeled.
  function report(json) {
    const found = collect(json, location.pathname.match(/^\/shorts\/([\w-]{11})/)?.[1]);
    if (found.videos.length || found.handles.length || found.disclosures.length) {
      window.postMessage({ source: 'veritas-youtube', ...found }, location.origin);
    }
  }

  const API = /\/youtubei\/v1\/(browse|search|next|player|reel|get_watch)/;
  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);
    if (API.test(response.url)) {
      response
        .clone()
        .json()
        .then(report, () => {});
    }
    return response;
  };

  document.addEventListener(
    'DOMContentLoaded',
    () => {
      for (const data of [window.ytInitialData, window.ytInitialPlayerResponse]) if (data) report(data);
    },
    { once: true },
  );
})();
