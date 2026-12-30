// Google Search (experimental): hides AI Overviews and AI Mode when the
// sites' AI features are turned off, and labels or hides results from sites
// with AI-generated images (community list) or AI-written text (the user's
// list). Google changes its markup often and blocks automated browsers, so
// this script finds things by their text and links instead of class names.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const { page, decide, hostListed, siteListed } = globalThis.Veritas;
  const AI_OVERVIEW = /^AI Overviews?$/;
  const RESULT_TITLE = 'a h3';
  let communitySites = [];

  api.storage.local.get({ communitySites: [] }).then((items) => {
    communitySites = items.communitySites;
  });
  page.onChange((changes) => {
    if (changes.communitySites) communitySites = changes.communitySites.newValue ?? [];
  });

  // The largest ancestor of `element` that holds no search result title
  // other than its own, so a result or the AI Overview is hidden alone.
  function block(element) {
    let block = element;
    for (let parent = block.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (parent.matches('#rso, #search, #center_col, #rcnt, [role="main"]')) break;
      if (parent.querySelectorAll(RESULT_TITLE).length > (element.matches(RESULT_TITLE) || element.querySelector(RESULT_TITLE) ? 1 : 0)) break;
      block = parent;
    }
    return block;
  }

  function scanFeatures() {
    // AI Mode is the udm=50 search mode, in every language.
    for (const link of document.querySelectorAll('a[href*="udm=50"]')) page.hideFeature(link.closest('[role="listitem"]') ?? link);
    for (const heading of document.querySelectorAll('h1, h2, [role="heading"]')) {
      if (AI_OVERVIEW.test(heading.textContent.trim())) page.hideFeature(block(heading));
    }
  }

  // Web results (a link with a title) and image results (an element with
  // the landing page in data-lpage).
  function results() {
    const found = [];
    for (const title of document.querySelectorAll(`#search ${RESULT_TITLE}`)) found.push([block(title), title.closest('a').href]);
    for (const card of document.querySelectorAll('[data-lpage]')) found.push([card, card.dataset.lpage]);
    return found;
  }

  function scanResults() {
    const { settings } = page;
    for (const [result, href] of results()) {
      let url;
      try {
        url = new URL(href);
      } catch {
        continue;
      }
      const signals = [];
      const reasons = [];
      if (settings.aiMedia && settings.communityLists && siteListed(url, communitySites)) {
        signals.push('community');
        reasons.push('the site is on the HUGE AI Blocklist of AI image sites');
      }
      if (settings.aiText && hostListed(url.hostname, settings.ownSites)) {
        signals.push('own');
        reasons.push('you marked this site as AI content');
      }
      const verdict = decide(signals, settings.action);
      if (verdict) page.mark(result, verdict, `Veritas: ${reasons.join('; ')}.`);
      else if (result.dataset.veritas) page.unmark(result);
    }
  }

  page.ready.then(() =>
    page.watch(() => {
      if (!page.settings.sites.google) return page.clear();
      if (page.settings.aiFeatures) scanFeatures();
      scanResults();
    }),
  );
})();
