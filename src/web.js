// All websites, once the user allows access to them: labels or hides images
// whose files carry AI provenance metadata, and pages from the sites the
// user marked as AI content. The background script reads the image files,
// because pages do not let content scripts read images from other sites.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const { page, decide, hostListed } = globalThis.Veritas;
  const MIN_SIZE = 150; // pixels on the page; smaller images are icons and avatars
  const results = new Map(); // image URL → Promise of 'c2pa', 'xmp', or null
  const REASONS = {
    c2pa: "Veritas: this image's Content Credentials (C2PA) say it was made with AI.",
    xmp: "Veritas: this image's metadata says it was made with AI.",
  };

  function check(url) {
    if (!results.has(url)) {
      results.set(
        url,
        api.runtime.sendMessage({ type: 'check-image', url }).catch(() => null),
      );
    }
    return results.get(url);
  }

  function scanImages() {
    const { settings } = page;
    if (!settings.aiMedia || !settings.imageMetadata) return;
    for (const image of document.images) {
      const url = image.currentSrc || image.src;
      if (!/^https?:/.test(url) || image.dataset.veritasChecked === url) continue;
      if (!image.complete || Math.min(image.width, image.height) < MIN_SIZE) continue;
      image.dataset.veritasChecked = url;
      check(url).then((source) => {
        if (!source || image.dataset.veritasChecked !== url) return;
        const verdict = decide(['metadata'], page.settings.action);
        if (verdict) page.mark(image, verdict, REASONS[source], null);
      });
    }
  }

  // A blurred image is shown on the first click instead of following a link.
  document.addEventListener(
    'click',
    (event) => {
      const image = event.target.closest?.('img[data-veritas="label"]:not([data-veritas-shown])');
      if (!image) return;
      event.preventDefault();
      event.stopPropagation();
      image.dataset.veritasShown = '';
    },
    true,
  );

  // A page from a site the user marked: a notice at the top when labeling,
  // or a cover over the page when hiding.
  let siteNotice = null;
  function scanSite() {
    const { settings } = page;
    const listed = settings.aiText && hostListed(location.hostname, settings.ownSites);
    const verdict = listed ? decide(['own'], settings.action) : null;
    if (siteNotice?.verdict === verdict) return;
    siteNotice?.remove();
    siteNotice = null;
    if (!verdict || !document.body) return;
    const holder = document.createElement('veritas-site');
    holder.style.cssText = `all: initial; position: fixed; z-index: 2147483646; left: 0; right: 0; top: 0; ${verdict === 'hide' ? 'bottom: 0;' : ''}`;
    document.documentElement.append(holder);
    const message = 'Veritas: you marked this site as AI content.';
    const remove = verdict === 'hide' ? page.cover(holder, message, () => holder.remove()) : notice(holder, message);
    siteNotice = { verdict, remove: () => (remove(), holder.remove()) };
  }

  function notice(holder, message) {
    const root = holder.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
      div { display: flex; gap: 12px; align-items: center; justify-content: center; padding: 6px 12px;
            background: #b45309; color: #fff; font: 14px/1.4 system-ui, sans-serif; }
      button { font: inherit; padding: 0 8px; border: 0; border-radius: 4px; background: #fff;
               color: #b45309; cursor: pointer; }`;
    const box = document.createElement('div');
    box.textContent = message;
    const button = document.createElement('button');
    button.textContent = 'Close';
    button.addEventListener('click', () => holder.remove());
    box.append(button);
    root.append(style, box);
    return () => holder.remove();
  }

  page.ready.then(() =>
    page.watch(() => {
      scanImages();
      scanSite();
    }),
  );
  document.addEventListener('load', (event) => event.target instanceof HTMLImageElement && scanImages(), true);
})();
