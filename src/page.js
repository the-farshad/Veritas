// Helpers shared by the content scripts: live settings, and labeling or
// hiding page elements. Labels and covers live in closed shadow roots, so
// page styles and scripts cannot change them.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const { DEFAULT_SETTINGS } = globalThis.Veritas;
  const changeListeners = [];
  const page = {
    settings: DEFAULT_SETTINGS,
    ready: api.storage.local.get(DEFAULT_SETTINGS).then((items) => {
      page.settings = items;
      return items;
    }),
    onChange: (listener) => changeListeners.push(listener),
  };

  api.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const settings = { ...page.settings };
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (key in DEFAULT_SETTINGS) settings[key] = newValue ?? DEFAULT_SETTINGS[key];
    }
    page.settings = settings;
    for (const listener of changeListeners) listener(changes);
  });

  // Labels or hides an item, such as a video in a feed. `badgeHost` is the
  // element that gets the badge, usually the thumbnail, or null for no badge
  // (an image cannot hold one). Marking the same item again with the same
  // mode and reason does nothing.
  page.mark = (item, mode, reason, badgeHost = item) => {
    if (item.dataset.veritas === mode && item.dataset.veritasReason === reason) return;
    page.unmark(item);
    item.dataset.veritas = mode;
    item.dataset.veritasReason = reason;
    if (mode !== 'label' || !badgeHost) return;
    if (getComputedStyle(badgeHost).position === 'static') badgeHost.style.position = 'relative';
    badgeHost.append(badge(reason, () => (item.dataset.veritasShown = '')));
  };

  page.unmark = (item) => {
    for (const key of ['veritas', 'veritasReason', 'veritasShown']) delete item.dataset[key];
    for (const old of item.querySelectorAll(':scope veritas-badge')) old.remove();
  };

  // Hides one of the site's own AI features.
  page.hideFeature = (element) => {
    element.dataset.veritasFeature = '';
  };

  page.showFeatures = () => {
    for (const element of document.querySelectorAll('[data-veritas-feature]')) delete element.dataset.veritasFeature;
  };

  // Removes every label, cover, and hidden feature, for example when the
  // site is turned off.
  page.clear = () => {
    for (const element of document.querySelectorAll('[data-veritas]')) page.unmark(element);
    page.showFeatures();
  };

  // Calls `scan` once now and then at most every 250 ms while the page
  // changes. Sites such as YouTube reuse elements for new items, so scans
  // look at the whole page instead of only the added nodes.
  page.watch = (scan) => {
    let timer = null;
    const run = () => {
      timer = null;
      scan();
    };
    const observer = new MutationObserver(() => {
      timer ??= setTimeout(run, 250);
    });
    const start = () => {
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['href', 'src'],
      });
      run();
    };
    if (document.documentElement) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });
    // Features hidden under the old settings are shown again, and the
    // scan hides them again if they are still turned off.
    page.onChange(() => {
      page.showFeatures();
      timer ??= setTimeout(run, 0);
    });
  };

  // A small "AI" badge with the reason and a Show button that unblurs the
  // item. Clicks on it never reach the link underneath.
  function badge(reason, onShow) {
    const host = document.createElement('veritas-badge');
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; position: absolute; top: 6px; left: 6px; z-index: 2147483646; }
      div { display: flex; gap: 6px; align-items: center; padding: 3px 8px; border-radius: 6px;
            background: #b45309; color: #fff; font: 600 12px/1.4 system-ui, sans-serif;
            box-shadow: 0 1px 4px rgb(0 0 0 / 0.4); }
      button { font: inherit; padding: 0 6px; border: 0; border-radius: 4px; background: #fff;
               color: #b45309; cursor: pointer; }`;
    const box = document.createElement('div');
    box.title = reason;
    box.textContent = 'AI';
    const button = document.createElement('button');
    button.textContent = 'Show';
    button.addEventListener('click', () => {
      onShow();
      button.remove();
    });
    box.append(button);
    root.append(style, box);
    for (const type of ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup']) {
      host.addEventListener(type, (event) => {
        event.stopPropagation();
        if (type === 'click') event.preventDefault();
      });
    }
    return host;
  }

  // Covers an element, such as a video player, with a notice and a Show
  // anyway button. Returns a function that removes the cover.
  page.cover = (element, message, onShow) => {
    const host = document.createElement('veritas-cover');
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; position: absolute; inset: 0; z-index: 2147483646; }
      div { box-sizing: border-box; display: flex; flex-direction: column; gap: 12px; align-items: center;
            justify-content: center; width: 100%; height: 100%; padding: 16px; background: #111827;
            color: #fff; font: 15px/1.5 system-ui, sans-serif; text-align: center; }
      button { font: inherit; padding: 6px 14px; border: 0; border-radius: 6px; background: #fff;
               color: #111827; cursor: pointer; }`;
    const box = document.createElement('div');
    box.textContent = message;
    const button = document.createElement('button');
    button.textContent = 'Show anyway';
    button.addEventListener('click', () => {
      host.remove();
      onShow();
    });
    box.append(button);
    root.append(style, box);
    for (const type of ['click', 'mousedown', 'pointerdown', 'keydown']) host.addEventListener(type, (event) => event.stopPropagation());
    if (getComputedStyle(element).position === 'static') element.style.position = 'relative';
    element.append(host);
    return () => host.remove();
  };

  globalThis.Veritas.page = page;
})();
