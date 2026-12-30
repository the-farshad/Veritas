// Settings shared by the background script, the content scripts, and the
// options page, plus the rule that turns detection signals into an action.
// Loaded as a script (sets globalThis.Veritas) and by the Node tests.
(() => {
  const DEFAULT_SETTINGS = {
    aiMedia: true, // AI-generated videos and images
    aiFeatures: false, // the sites' own AI features, hidden when turned on
    aiText: false, // AI-written text: pages from the sites in ownSites
    action: 'label', // 'label' or 'hide'
    platformLabels: true,
    communityLists: true,
    imageMetadata: false, // needs access to all websites
    sites: { youtube: true, google: true, social: true },
    ownChannels: [], // '@handle' or 'UC…' channel IDs
    allowedChannels: [],
    ownSites: [], // host names
  };

  // Signals: 'platform' (the site's own AI label), 'metadata' (provenance
  // metadata in the file), 'community' and 'warnlist' (the community lists,
  // high and medium confidence), 'own' (the user's list), and 'allowed' (the
  // user's list of channels never to mark).
  // Returns 'label', 'hide', or null.
  function decide(signals, action) {
    if (signals.length === 0) return null;
    // TODO: decide how the signals combine. As written, "never mark" beats
    // every other signal, and a warnlist match alone is only labeled.
    if (signals.includes('allowed')) return null;
    if (signals.length === 1 && signals[0] === 'warnlist') return 'label';
    return action;
  }

  // Accepts '@Handle', a 'UC…' channel ID, or a channel URL. Returns the
  // lowercase handle with its '@', the channel ID, or null.
  function toChannelKey(input) {
    const text = input.trim().replace(/^https?:\/\/(www\.|m\.)?youtube\.com/i, '');
    const id = text.match(/^(?:\/channel\/)?(UC[\w-]{22})(?:[/?#]|$)/);
    if (id) return id[1];
    const handle = text.match(/^\/?(@[^/?#\s]+)/);
    return handle ? decodeURIComponent(handle[1]).toLowerCase() : null;
  }

  // Accepts a host name or a URL. Returns the lowercase host name without
  // "www.", or null.
  function toHost(input) {
    const host = input
      .trim()
      .toLowerCase()
      .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
      .split(/[/?#]/)[0]
      .replace(/:\d+$/, '')
      .replace(/^www\./, '');
    return /^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(host) ? host : null;
  }

  // True when hostname is one of the hosts, or a subdomain of one.
  function hostListed(hostname, hosts) {
    const host = hostname.toLowerCase().replace(/^www\./, '');
    return hosts.some((listed) => host === listed || host.endsWith(`.${listed}`));
  }

  const exported = { DEFAULT_SETTINGS, decide, toChannelKey, toHost, hostListed };
  if (typeof module === 'object' && module.exports) module.exports = exported;
  else globalThis.Veritas = { ...globalThis.Veritas, ...exported };
})();
