// Social media (experimental): labels or hides posts that the platform
// itself labels as AI-made, and hides the platforms' AI assistants when the
// sites' AI features are turned off. These sites need sign-in and change
// their markup often, so posts are found by the label's visible text (in
// English) and assistants by their links and button names.
(() => {
  const { page, decide } = globalThis.Veritas;
  const host = location.hostname.replace(/^(www|m|web)\./, '');
  const PLATFORMS = {
    'facebook.com': { labels: ['AI info', 'Made with AI'], posts: '[role="article"], [data-pagelet^="FeedUnit"], article' },
    'instagram.com': { labels: ['AI info', 'Made with AI'], posts: 'article' },
    'tiktok.com': {
      labels: ['AI-generated', 'Creator labeled as AI-generated'],
      posts: '[data-e2e="recommend-list-item-container"], [data-e2e="user-post-item"], article',
    },
    'pinterest.com': { labels: ['AI modified'], posts: '[data-test-id="pin"], [data-grid-item="true"]' },
    'x.com': { labels: [], posts: 'article' },
  };
  const platform = PLATFORMS[host] ?? PLATFORMS[Object.keys(PLATFORMS).find((name) => host.endsWith(`.${name}`))];
  const ASSISTANTS = [
    'a[href="/i/grok"]',
    'a[href^="/i/grok?"]',
    '[aria-label="Grok"]',
    '[aria-label^="Grok actions"]',
    'a[href*="meta.ai/"]',
    '[aria-label="Meta AI"]',
    '[aria-label^="Ask Meta AI"]',
  ].join(', ');

  function scanPosts() {
    const { settings } = page;
    const labels = new Set(platform && settings.aiMedia && settings.platformLabels ? platform.labels.map((label) => label.toLowerCase()) : []);
    const marked = new Set();
    for (const element of labels.size ? document.querySelectorAll('span, a, div[role="button"], button') : []) {
      if (element.childElementCount > 1 || !labels.has(element.textContent.trim().toLowerCase())) continue;
      const post = element.closest(platform.posts);
      if (!post || marked.has(post)) continue;
      marked.add(post);
      page.mark(post, decide(['platform'], settings.action), 'Veritas: the site labels this post as made with AI.');
    }
    // Posts that lost their label, for example when the site reused them.
    for (const post of document.querySelectorAll('[data-veritas]')) if (!marked.has(post)) page.unmark(post);
  }

  function scanFeatures() {
    if (!page.settings.aiFeatures) return;
    for (const element of document.querySelectorAll(ASSISTANTS)) page.hideFeature(element);
  }

  page.ready.then(() =>
    page.watch(() => {
      if (!page.settings.sites.social) return page.clear();
      scanPosts();
      scanFeatures();
    }),
  );
})();
