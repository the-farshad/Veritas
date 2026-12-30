// Community lists, downloaded by the background script once a day:
// - AiSList (https://github.com/Override92/AiSList, CC BY-NC 4.0): YouTube
//   channels that use AI-generated content, as a high-confidence blocklist
//   and a medium-confidence warnlist.
// - HUGE AI Blocklist (https://github.com/laylavish/uBlockOrigin-HUGE-AI-Blocklist,
//   CC0 1.0): sites with AI-generated images, in uBlacklist format.
// Loaded as a script (sets globalThis.Veritas) and by the Node tests.
(() => {
  const AISLIST = 'https://raw.githubusercontent.com/Override92/AiSList/main/AiSList';
  const COMMUNITY_LISTS = {
    communityChannels: `${AISLIST}/aislist_blocklist_channelids.txt`,
    communityWarnChannels: `${AISLIST}/aislist_warnlist_channelids.txt`,
    communitySites:
      'https://raw.githubusercontent.com/laylavish/uBlockOrigin-HUGE-AI-Blocklist/main/list_uBlacklist.txt',
  };

  // One channel ID per line; lines starting with "!" are comments.
  function parseChannelList(text) {
    return text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => /^UC[\w-]{22}$/.test(line));
  }

  // uBlacklist match patterns such as "*://*.example.com/*" or
  // "*://*.example.com/ai/*". Returns "host" or "host/path" entries.
  function parseSiteList(text) {
    const entries = [];
    for (const line of text.split('\n')) {
      const match = line.trim().match(/^\*:\/\/(?:\*\.)?([a-z0-9.-]+)(\/.*)?$/i);
      if (!match) continue;
      const path = (match[2] ?? '/*').replace(/\*$/, '');
      entries.push(match[1].toLowerCase().replace(/^www\./, '') + (path === '/' ? '' : path));
    }
    return entries;
  }

  // True when the URL's host (or a parent domain) is listed, and its path
  // starts with the listed path, if any.
  function siteListed(url, entries) {
    const { hostname, pathname } = new URL(url);
    const host = hostname.toLowerCase().replace(/^www\./, '');
    return entries.some((entry) => {
      const slash = entry.indexOf('/');
      const listedHost = slash < 0 ? entry : entry.slice(0, slash);
      if (host !== listedHost && !host.endsWith(`.${listedHost}`)) return false;
      return slash < 0 || pathname.startsWith(entry.slice(slash));
    });
  }

  const exported = { COMMUNITY_LISTS, parseChannelList, parseSiteList, siteListed };
  if (typeof module === 'object' && module.exports) module.exports = exported;
  else globalThis.Veritas = { ...globalThis.Veritas, ...exported };
})();
