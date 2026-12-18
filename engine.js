/*
 * Productive Feed Guard — stable synchronous DOM engine.
 *
 * Invariants:
 *   - Classification runs synchronously inside the MutationObserver callback (pre-paint).
 *   - Verdicts are derived strictly from content signatures (id|title|channel|desc),
 *     never from DOM element identity (immune to YouTube Polymer DOM recycling).
 *   - Unhydrated cards stay invisible (opacity: 0) up to GRACE_MS (400 ms); a CSS-only
 *     @keyframes failsafe reveals them so an unexpected error can never blank the feed.
 *   - Always hides the outermost card container to avoid empty grid gaps.
 *   - Per-pass work is bounded (BATCH + time budget) so main thread never stalls > ~8 ms.
 *   - Safe DOM rendering: all dry-run UI uses createElement + textContent.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.PFG_ENGINE = api;
    root.PFGEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ATTR = 'data-pfg';
  const ATTR_WOULD = 'data-pfg-would';
  const ATTR_UI = 'data-pfg-ui';
  const GRACE_MS = 400;
  const BATCH = 60;
  const MAX_PASS_MS = 6;
  const MEMO_MAX = 5000;
  const HIDDEN_LOG_MAX = 100;
  const MAX_FIELD = 600;
  const MAX_ID = 200;
  const STRIP_ZW = /[\u0000-\u001F\u007F\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]/g;

  const ROOTS = [
    'ytd-rich-item-renderer',
    'ytd-video-renderer',
    'ytd-compact-video-renderer',
    'ytd-grid-video-renderer',
    'ytd-reel-item-renderer',
    'ytd-playlist-video-renderer',
    'yt-lockup-view-model:not(ytd-rich-item-renderer yt-lockup-view-model)',
    'ytm-shorts-lockup-view-model:not(ytd-rich-item-renderer ytm-shorts-lockup-view-model, ytd-reel-item-renderer ytm-shorts-lockup-view-model)',
    'shorts-lockup-view-model:not(ytd-rich-item-renderer shorts-lockup-view-model, ytm-shorts-lockup-view-model shorts-lockup-view-model)'
  ];
  const ROOT_SEL = ROOTS.join(',');

  const SHELF_SEL = [
    'ytd-reel-shelf-renderer',
    'ytd-rich-section-renderer',
    'ytd-rich-shelf-renderer',
    'ytd-shelf-renderer',
    'grid-shelf-view-model'
  ].join(',');

  const NAV_SEL = [
    'ytd-guide-entry-renderer',
    'ytd-mini-guide-entry-renderer',
    'yt-chip-cloud-chip-renderer',
    'tp-yt-paper-tab',
    'yt-chip-view-model'
  ].join(',');

  const EXCLUDE_ANCESTOR = [
    '#player',
    'ytd-watch-metadata',
    '#comments',
    'ytd-comments',
    'ytd-live-chat-frame',
    'ytd-playlist-video-list-renderer',
    'ytd-playlist-panel-renderer'
  ].join(',');

  const AD_SEL = 'ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer, ytd-display-ad-renderer';
  const SHORTS_LINK_SEL = 'a[href^="/shorts/"], a[href^="/shorts?"], a[href*="/shorts/"]';
  const SHORTS_DESC_SEL = [
    'ytd-reel-item-renderer',
    'ytm-shorts-lockup-view-model',
    'ytm-shorts-lockup-view-model-v2',
    'shorts-lockup-view-model',
    SHORTS_LINK_SEL
  ].join(',');

  const SEL = {
    link: 'a[href*="/watch?v="], a[href^="/shorts/"], a[href^="/shorts?"]',
    title: [
      '#video-title',
      'a#video-title-link',
      '.ytLockupMetadataViewModelTitle',
      'h3 a[title]',
      'h3[title]',
      '.yt-lockup-metadata-view-model__title',
      '[class*="LockupMetadataViewModelTitle"]',
      '[class*="shortsLockupViewModelHostMetadataTitle"]',
      'h3'
    ],
    channelExplicit: [
      'ytd-channel-name a',
      'ytd-channel-name #text',
      '#channel-name a',
      '#channel-name #text',
      'a.ytAttributedStringLink[href^="/@"]',
      'a.ytAttributedStringLink[href^="/channel/"]',
      '[class*="shortsLockupViewModelHostMetadataSubtitle"]'
    ],
    channelMeta: [
      '.ytContentMetadataViewModelMetadataText',
      '.yt-content-metadata-view-model__metadata-text'
    ],
    desc: [
      '#description-text',
      '.metadata-snippet-text',
      '.yt-lockup-metadata-view-model__description',
      '[class*="LockupMetadataViewModelDescription"]'
    ]
  };

  const SHELF_HEADER_SEL = 'h1, h2, h3, #title, #header, [role="heading"]';
  const META_NOISE_RE = /^(?:[\d.,]+\s*[kmbKMB]?(?:\s+views?)?|\d+\s+(?:second|minute|hour|day|week|month|year)s?\s+ago|streamed\b|\d+:\d+|new|live|4k|hd|cc)$/i;

  const CSS = `
:is(${ROOT_SEL},${SHELF_SEL},${NAV_SEL})[${ATTR}="hide"]{display:none!important}
:is(${ROOT_SEL}):not([${ATTR}="show"]):not([${ATTR}="hide"]){
  opacity:0;animation:pfg-failsafe 0s linear ${GRACE_MS}ms forwards}
@keyframes pfg-failsafe{to{opacity:1}}
:is(${ROOT_SEL})[${ATTR_WOULD}]{outline:2px dashed #e5484d!important;outline-offset:-2px;position:relative}
.pfg-badge{
  position:absolute;top:6px;left:6px;z-index:20;display:inline-flex;align-items:center;gap:6px;
  padding:4px 8px;border-radius:8px;background:rgba(11,18,32,0.92);color:#f8fafc;
  border:1px solid rgba(229,72,77,0.75);font:600 11px/1.2 system-ui,sans-serif;
  box-shadow:0 2px 8px rgba(0,0,0,0.45);max-width:calc(100% - 12px);flex-wrap:wrap;
}
.pfg-badge-reason{color:#fca5a5;cursor:help}
.pfg-badge-btn{
  border:1px solid rgba(148,163,184,0.45);background:#1e293b;color:#e2e8f0;
  border-radius:5px;padding:2px 6px;font:600 10.5px/1.2 system-ui,sans-serif;cursor:pointer;
}
.pfg-badge-btn:hover{background:#334155}
`;

  let classify = () => ({ hide: false, reason: 'none', label: 'Visible', detail: '' });
  let matchShelfHeader = () => null;
  let onAllowChannel = null;
  let onStatsChange = null;
  let settings = { enabled: true, hideShorts: true, onlyShow: false, dryRun: false };

  const memo = new Map();
  const idOf = new WeakMap();
  const born = new WeakMap();
  const dirty = new Set();
  const overridden = new Set();
  const hiddenLog = new Map();
  const stats = {
    hidden: 0,
    shown: 0,
    sweepFixes: 0,
    lastScanMs: 0,
    lastScanCards: 0,
    scans: 0
  };

  let observer = null;
  let styleEl = null;
  let sweepTimer = null;
  let retryTimer = null;
  let rafId = null;

  function clean(s) {
    let v = String(s || '');
    if (v.length > 2048) v = v.slice(0, 2048);
    return v.normalize('NFKC').replace(STRIP_ZW, '').trim().slice(0, MAX_FIELD);
  }

  function readFirst(root, sels) {
    for (let i = 0; i < sels.length; i++) {
      const n = root.querySelector(sels[i]);
      if (!n) continue;
      const t = (n.getAttribute('title') || n.textContent || '').trim();
      if (t) return clean(t);
    }
    return '';
  }

  function pageChannelFallback() {
    const p = (typeof location !== 'undefined' && location.pathname) || '';
    if (!/^\/(@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)/.test(p)) return '';
    const hdr = document.querySelector(
      'yt-page-header-view-model h1, #channel-header #channel-name #text, ytd-c4-tabbed-header-renderer #channel-name #text'
    );
    const t = hdr ? (hdr.textContent || '').trim() : '';
    if (t) return clean(t);
    const m = p.match(/^\/(@[^/]+)/);
    return m ? clean(m[1]) : '';
  }

  function readChannel(root) {
    const explicit = readFirst(root, SEL.channelExplicit);
    if (explicit) return explicit;
    for (let i = 0; i < SEL.channelMeta.length; i++) {
      const nodes = root.querySelectorAll(SEL.channelMeta[i]);
      for (let j = 0; j < nodes.length; j++) {
        const t = (nodes[j].textContent || '').trim();
        if (!t || META_NOISE_RE.test(t)) continue;
        return clean(t);
      }
    }
    return '';
  }

  function isChannelPage() {
    const p = (typeof location !== 'undefined' && location.pathname) || '';
    return /^\/(@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)/.test(p);
  }

  function isPlaylistPage() {
    const p = (typeof location !== 'undefined' && location.pathname) || '';
    return p === '/playlist' || p.indexOf('/playlist/') === 0;
  }

  function isShortsCard(card) {
    const tag = card.tagName;
    if (
      tag === 'YTD-REEL-ITEM-RENDERER' ||
      tag === 'YTM-SHORTS-LOCKUP-VIEW-MODEL' ||
      tag === 'YTM-SHORTS-LOCKUP-VIEW-MODEL-V2' ||
      tag === 'SHORTS-LOCKUP-VIEW-MODEL'
    ) {
      return true;
    }
    return Boolean(card.querySelector(SHORTS_LINK_SEL));
  }

  function fields(root) {
    const a = root.querySelector(SEL.link);
    let channel = readChannel(root);
    if (!channel && isChannelPage()) {
      channel = pageChannelFallback();
    }
    return {
      id: a ? (a.getAttribute('href') || '').slice(0, MAX_ID) : '',
      title: readFirst(root, SEL.title),
      channel: channel,
      description: readFirst(root, SEL.desc)
    };
  }

  function remember(sig, verdict) {
    if (memo.size >= MEMO_MAX) memo.delete(memo.keys().next().value);
    memo.set(sig, verdict);
  }

  function recordHidden(sig, f, verdict) {
    if (hiddenLog.has(sig)) hiddenLog.delete(sig);
    else if (hiddenLog.size >= HIDDEN_LOG_MAX) hiddenLog.delete(hiddenLog.keys().next().value);
    hiddenLog.set(sig, {
      key: f.id || sig,
      id: f.id,
      title: f.title || '(Untitled video)',
      channel: f.channel || '',
      reason: verdict.reason,
      label: verdict.label,
      detail: verdict.detail
    });
  }

  function removeBadge(card) {
    const old = card.querySelector(':scope > .pfg-badge');
    if (old) old.remove();
  }

  function ensureBadge(card, f, verdict, sig) {
    const key = f.id || sig;
    let badge = card.querySelector(':scope > .pfg-badge');
    if (badge && badge.getAttribute('data-pfg-key') === key) return;
    if (badge) badge.remove();

    badge = document.createElement('div');
    badge.className = 'pfg-badge';
    badge.setAttribute(ATTR_UI, '1');
    badge.setAttribute('data-pfg-key', key);

    const reasonSpan = document.createElement('span');
    reasonSpan.className = 'pfg-badge-reason';
    reasonSpan.textContent = 'PFG: ' + verdict.label;
    reasonSpan.title = 'Why hidden: ' + (verdict.detail || verdict.label);
    badge.appendChild(reasonSpan);

    const showBtn = document.createElement('button');
    showBtn.type = 'button';
    showBtn.className = 'pfg-badge-btn';
    showBtn.textContent = 'Show anyway';
    showBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      showAnyway(key);
    });
    badge.appendChild(showBtn);

    if (f.channel) {
      const allowBtn = document.createElement('button');
      allowBtn.type = 'button';
      allowBtn.className = 'pfg-badge-btn';
      allowBtn.textContent = 'Allow channel';
      allowBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof onAllowChannel === 'function') onAllowChannel(f.channel);
      });
      badge.appendChild(allowBtn);
    }

    card.appendChild(badge);
  }

  function setState(card, state, would, f, verdict, sig) {
    if (card.getAttribute(ATTR) !== state) card.setAttribute(ATTR, state);
    if (would) {
      card.setAttribute(ATTR_WOULD, '');
      if (f && verdict) ensureBadge(card, f, verdict, sig);
    } else {
      if (card.hasAttribute(ATTR_WOULD)) card.removeAttribute(ATTR_WOULD);
      removeBadge(card);
    }
  }

  function isExcludedCard(card) {
    if (card.closest(EXCLUDE_ANCESTOR)) return true;
    if (card.querySelector(AD_SEL)) return true;
    return false;
  }

  function processCard(card, now) {
    if (isPlaylistPage() || isExcludedCard(card)) {
      setState(card, 'show', false);
      return;
    }

    const f = fields(card);
    if (idOf.get(card) !== f.id) {
      idOf.set(card, f.id);
      born.set(card, now);
    }

    const shortsItem = settings.hideShorts !== false && isShortsCard(card);
    const sig = f.id + '\u0001' + f.title + '\u0001' + f.channel + '\u0001' + f.description;
    const overrideKey = f.id || sig;

    if (overridden.has(overrideKey)) {
      setState(card, 'show', false);
      stats.shown++;
      return;
    }

    // Shorts cards can be hidden immediately as soon as Shorts link/tag is known.
    if (shortsItem) {
      const verdict = { hide: true, reason: 'shorts', label: 'Shorts', detail: 'Shorts item' };
      recordHidden(sig, f, verdict);
      if (!settings.dryRun) {
        setState(card, 'hide', false);
        stats.hidden++;
      } else {
        setState(card, 'show', true, f, verdict, sig);
        stats.shown++;
      }
      return;
    }

    const hasChannel = Boolean(f.channel) || isChannelPage();
    const complete = Boolean(f.id && f.title && hasChannel);
    const age = now - (born.get(card) || now);
    if (!complete && age < GRACE_MS) {
      setState(card, 'pending', false);
      scheduleRetry();
      return;
    }

    let verdict = memo.get(sig);
    if (verdict === undefined) {
      try {
        const res = classify(f);
        verdict =
          res && typeof res === 'object'
            ? {
                hide: Boolean(res.hide),
                reason: res.reason || 'none',
                label: res.label || 'Filtered',
                detail: res.detail || ''
              }
            : { hide: Boolean(res), reason: 'rule', label: 'Filtered', detail: '' };
      } catch (_) {
        // Fail open by default; fail closed in reverse focus mode.
        verdict = settings.onlyShow
          ? { hide: true, reason: 'not_focus', label: 'Outside focus topics', detail: 'Classifier fallback' }
          : { hide: false, reason: 'none', label: 'Visible', detail: '' };
      }
      remember(sig, verdict);
    }

    if (verdict.hide) {
      recordHidden(sig, f, verdict);
      if (!settings.dryRun) {
        setState(card, 'hide', false);
        stats.hidden++;
      } else {
        setState(card, 'show', true, f, verdict, sig);
        stats.shown++;
      }
    } else {
      hiddenLog.delete(sig);
      setState(card, 'show', false);
      stats.shown++;
    }
  }

  function processShelf(shelf) {
    if (isPlaylistPage() || shelf.closest(EXCLUDE_ANCESTOR)) {
      if (shelf.getAttribute(ATTR) !== 'show') shelf.setAttribute(ATTR, 'show');
      return;
    }
    const headerNode = shelf.querySelector(SHELF_HEADER_SEL);
    const header = headerNode ? clean(headerNode.textContent) : '';
    const hasShorts = Boolean(shelf.querySelector(SHORTS_DESC_SEL));
    let hide = false;

    if (settings.hideShorts !== false) {
      if (shelf.tagName === 'YTD-REEL-SHELF-RENDERER') {
        hide = true;
      } else if (hasShorts) {
        const hLc = header.toLowerCase();
        const aria = (shelf.getAttribute('aria-label') || '').toLowerCase();
        if (
          hLc.indexOf('shorts') !== -1 ||
          aria.indexOf('shorts') !== -1 ||
          (shelf.tagName === 'YTD-RICH-SECTION-RENDERER' &&
            Boolean(shelf.querySelector('ytd-reel-shelf-renderer, grid-shelf-view-model')))
        ) {
          hide = true;
        }
      }
    }

    if (!hide && header && typeof matchShelfHeader === 'function') {
      const m = matchShelfHeader(header);
      if (m && m.hide) hide = true;
    }

    const next = hide && !settings.dryRun ? 'hide' : 'show';
    if (shelf.getAttribute(ATTR) !== next) shelf.setAttribute(ATTR, next);
  }

  function processNav(nav) {
    let hide = false;
    if (settings.hideShorts !== false) {
      const tag = nav.tagName;
      const text = (nav.textContent || '').trim().toLowerCase();
      const aria = (nav.getAttribute('aria-label') || '').trim().toLowerCase();
      if (
        tag === 'YT-CHIP-CLOUD-CHIP-RENDERER' ||
        tag === 'TP-YT-PAPER-TAB' ||
        tag === 'YT-CHIP-VIEW-MODEL'
      ) {
        hide = text === 'shorts' || aria === 'shorts';
      } else {
        const link = nav.querySelector('a[href]');
        const href = link ? link.getAttribute('href') || '' : '';
        hide = /^\/shorts(\/|$|\?)/.test(href) || text === 'shorts' || aria === 'shorts';
      }
    }
    const next = hide ? 'hide' : 'show';
    if (nav.getAttribute(ATTR) !== next) nav.setAttribute(ATTR, next);
  }

  function flush() {
    rafId = null;
    if (!settings.enabled) return;
    const t0 = performance.now();
    let n = 0;
    for (const el of dirty) {
      dirty.delete(el);
      if (!el.isConnected) continue;
      if (el.matches(ROOT_SEL)) {
        processCard(el, performance.now());
      } else if (el.matches(SHELF_SEL)) {
        processShelf(el);
      } else if (el.matches(NAV_SEL)) {
        processNav(el);
      }
      n++;
      if (n >= BATCH || performance.now() - t0 >= MAX_PASS_MS) {
        if (dirty.size > 0 && typeof requestAnimationFrame === 'function') {
          rafId = requestAnimationFrame(flush);
        }
        return;
      }
    }
  }

  function mark(node) {
    if (!node) return;
    if (node.nodeType !== 1) node = node.parentElement;
    if (!node) return;
    if (node.closest && node.closest('[' + ATTR_UI + ']')) return;

    const ownCard = node.closest && node.closest(ROOT_SEL);
    if (ownCard) {
      dirty.add(ownCard);
      return;
    }
    const ownShelf = node.closest && node.closest(SHELF_SEL);
    if (ownShelf) dirty.add(ownShelf);

    const ownNav = node.closest && node.closest(NAV_SEL);
    if (ownNav) dirty.add(ownNav);

    if (node.querySelectorAll) {
      node.querySelectorAll(ROOT_SEL).forEach((c) => dirty.add(c));
      node.querySelectorAll(SHELF_SEL).forEach((s) => dirty.add(s));
      node.querySelectorAll(NAV_SEL).forEach((nv) => dirty.add(nv));
    }
  }

  function onMutations(records) {
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      if (r.target && r.target.nodeType === 1 && r.target.closest && r.target.closest('[' + ATTR_UI + ']')) {
        continue;
      }
      if (r.type === 'childList') {
        r.addedNodes.forEach(mark);
        mark(r.target);
      } else {
        mark(r.target);
      }
    }
    flush(); // synchronous: runs pre-paint
  }

  function sweep() {
    if (!settings.enabled || (typeof document !== 'undefined' && document.hidden)) return;
    const t0 = performance.now();
    let count = 0;

    const cards = document.querySelectorAll(ROOT_SEL);
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const before = card.getAttribute(ATTR);
      processCard(card, performance.now());
      const after = card.getAttribute(ATTR);
      if ((before === 'show' || before === 'hide') && before !== after) {
        stats.sweepFixes++;
      }
      count++;
    }

    const shelves = document.querySelectorAll(SHELF_SEL);
    for (let i = 0; i < shelves.length; i++) {
      processShelf(shelves[i]);
    }

    const navs = document.querySelectorAll(NAV_SEL);
    for (let i = 0; i < navs.length; i++) {
      processNav(navs[i]);
    }

    stats.lastScanCards = count;
    stats.lastScanMs = performance.now() - t0;
    stats.scans++;
    if (typeof onStatsChange === 'function') {
      try {
        onStatsChange(getSnapshot());
      } catch (_) {}
    }
  }

  function scheduleRetry() {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(sweep, GRACE_MS + 30);
  }

  function showAnyway(key) {
    if (!key) return;
    overridden.add(String(key));
    sweep();
  }

  function getSnapshot() {
    let hiddenDom = 0;
    try {
      hiddenDom = document.querySelectorAll('[' + ATTR + '="hide"]').length;
      const cardHidden = document.querySelectorAll(
        ':is(' + ROOT_SEL + ')[' + ATTR + '="hide"], :is(' + ROOT_SEL + ')[' + ATTR_WOULD + ']'
      ).length;
      if (cardHidden > 0 || hiddenDom === 0) hiddenDom = cardHidden;
    } catch (_) {}
    return {
      hidden: hiddenDom,
      shown: stats.shown,
      sweepFixes: stats.sweepFixes,
      lastScanMs: stats.lastScanMs,
      lastScanCards: stats.lastScanCards,
      scans: stats.scans,
      enabled: settings.enabled !== false,
      hideShorts: settings.hideShorts !== false,
      onlyShow: settings.onlyShow === true,
      dryRun: settings.dryRun === true,
      hiddenItems: Array.from(hiddenLog.values()).slice(-30).reverse()
    };
  }

  function applySettingsObject(next) {
    if (!next || typeof next !== 'object') return;
    if ('enabled' in next) settings.enabled = next.enabled !== false;
    if ('hideShorts' in next) settings.hideShorts = next.hideShorts !== false;
    if ('onlyShow' in next) settings.onlyShow = next.onlyShow === true;
    if ('dryRun' in next) settings.dryRun = next.dryRun === true;
  }

  function start(opts) {
    const o = opts || {};
    if (o.classify) classify = o.classify;
    if (o.matchShelfHeader) matchShelfHeader = o.matchShelfHeader;
    if (o.onAllowChannel) onAllowChannel = o.onAllowChannel;
    if (o.onStatsChange) onStatsChange = o.onStatsChange;
    if (o.settings) applySettingsObject(o.settings);

    if (!settings.enabled || observer) return;

    styleEl = document.createElement('style');
    styleEl.setAttribute(ATTR_UI, '1');
    styleEl.textContent = CSS;
    (document.head || document.documentElement).appendChild(styleEl);

    observer = new MutationObserver(onMutations);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['href', 'title']
    });

    document.addEventListener('yt-navigate-finish', onNavSweep);
    document.addEventListener('yt-page-data-updated', sweep);
    document.addEventListener('visibilitychange', sweep);
    document.addEventListener('scrollend', sweep, { passive: true });
    sweepTimer = setInterval(sweep, 2000);
    sweep();
  }

  function onNavSweep() {
    hiddenLog.clear();
    sweep();
  }

  function setSettings(next, opts) {
    const o = opts || {};
    if (o.classify) classify = o.classify;
    if (o.matchShelfHeader) matchShelfHeader = o.matchShelfHeader;
    applySettingsObject(next);
    memo.clear();
    hiddenLog.clear();
    if (!settings.enabled) {
      stop();
      return;
    }
    if (!observer) {
      start(o);
      return;
    }
    sweep();
  }

  function stop() {
    if (observer) observer.disconnect();
    observer = null;
    clearInterval(sweepTimer);
    sweepTimer = null;
    clearTimeout(retryTimer);
    retryTimer = null;
    if (rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    dirty.clear();
    if (styleEl) styleEl.remove();
    styleEl = null;
    document.querySelectorAll('[' + ATTR + '],[' + ATTR_WOULD + ']').forEach((el) => {
      el.removeAttribute(ATTR);
      el.removeAttribute(ATTR_WOULD);
      removeBadge(el);
    });
    if (typeof onStatsChange === 'function') {
      try {
        onStatsChange(getSnapshot());
      } catch (_) {}
    }
    document.removeEventListener('yt-navigate-finish', onNavSweep);
    document.removeEventListener('yt-page-data-updated', sweep);
    document.removeEventListener('visibilitychange', sweep);
    document.removeEventListener('scrollend', sweep);
  }

  function resetForTests() {
    stop();
    memo.clear();
    dirty.clear();
    overridden.clear();
    hiddenLog.clear();
    stats.hidden = 0;
    stats.shown = 0;
    stats.sweepFixes = 0;
    stats.lastScanMs = 0;
    stats.lastScanCards = 0;
    stats.scans = 0;
    settings = { enabled: true, hideShorts: true, onlyShow: false, dryRun: false };
  }

  return {
    ATTR: ATTR,
    ATTR_WOULD: ATTR_WOULD,
    GRACE_MS: GRACE_MS,
    ROOT_SEL: ROOT_SEL,
    start: start,
    stop: stop,
    sweep: sweep,
    setSettings: setSettings,
    showAnyway: showAnyway,
    getSnapshot: getSnapshot,
    fields: fields,
    stats: stats,
    resetForTests: resetForTests
  };
});
