/*
 * Productive Feed Guard — content script entry point.
 *
 * Security invariants:
 *   - All configuration passes through PFG_CONFIG.sanitizeFromStorage / sanitizeConfig.
 *   - chrome.runtime.onMessage verifies sender.id === chrome.runtime.id and extension origin.
 *   - Zero network calls, zero dynamic code execution, zero raw HTML injection.
 */
(() => {
  'use strict';

  const C = globalThis.PFG_CONFIG;
  const M = globalThis.PFG_MATCHER;
  const E = globalThis.PFG_ENGINE;
  if (!C || !M || !E) return;

  let settings = C.cloneDefaults();
  let classifier = M.createClassifier(settings);
  let badgeTimer = null;

  function maybeRedirectShorts() {
    if (!settings.enabled || !settings.hideShorts) return;
    if (/^\/shorts(\/|$)/.test(location.pathname)) {
      try {
        location.replace('/');
      } catch (_) {}
    }
  }

  function pushBadge(snapshot) {
    if (badgeTimer) return;
    badgeTimer = setTimeout(function () {
      badgeTimer = null;
      try {
        const snap = snapshot || E.getSnapshot();
        chrome.runtime.sendMessage({
          type: 'pfg:badge',
          count: snap.hidden,
          enabled: snap.enabled
        });
      } catch (_) {}
    }, 250);
  }

  function allowChannel(channelName) {
    const clean = C.sanitizeItem(channelName);
    if (!clean) return;
    if (settings.allowedChannels.indexOf(clean) !== -1) return;
    const nextList = settings.allowedChannels.concat([clean]);
    const next = C.sanitizeConfig({
      enabled: settings.enabled,
      hideShorts: settings.hideShorts,
      stories: settings.stories,
      moviesSongs: settings.moviesSongs,
      random: settings.random,
      onlyShow: settings.onlyShow,
      dryRun: settings.dryRun,
      customKeywords: settings.customKeywords,
      customChannels: settings.customChannels,
      allowedChannels: nextList,
      focusKeywords: settings.focusKeywords
    });
    settings = next;
    classifier = M.createClassifier(settings);
    try {
      chrome.storage.local.set({ allowedChannels: next.allowedChannels });
    } catch (_) {}
    E.setSettings(settings, {
      classify: classifier.classify,
      matchShelfHeader: classifier.matchShelfHeader
    });
  }

  function applyNewConfig(nextSettings) {
    settings = C.sanitizeConfig(nextSettings);
    classifier = M.createClassifier(settings);
    maybeRedirectShorts();
    E.setSettings(settings, {
      classify: classifier.classify,
      matchShelfHeader: classifier.matchShelfHeader
    });
    pushBadge();
  }

  function isTrustedSender(sender) {
    if (!sender || typeof chrome === 'undefined' || !chrome.runtime) return false;
    if (sender.id !== chrome.runtime.id) return false;
    if (sender.url) {
      try {
        const u = new URL(sender.url);
        if (u.protocol !== 'chrome-extension:' && u.protocol !== 'moz-extension:') return false;
        if (u.hostname !== chrome.runtime.id) return false;
      } catch (_) {
        return false;
      }
    }
    return true;
  }

  // Start immediately at document_start with defaults so cards inserted during
  // the ~2ms storage read stay pending (opacity: 0) rather than flashing visible.
  maybeRedirectShorts();
  E.start({
    settings: settings,
    classify: classifier.classify,
    matchShelfHeader: classifier.matchShelfHeader,
    onAllowChannel: allowChannel,
    onStatsChange: pushBadge
  });

  document.addEventListener('yt-navigate-finish', maybeRedirectShorts, true);
  document.addEventListener('yt-page-type-changed', maybeRedirectShorts, true);
  window.addEventListener('popstate', maybeRedirectShorts, true);

  try {
    chrome.storage.local.get(null, function (stored) {
      if (chrome.runtime && chrome.runtime.lastError) return;
      const loaded = C.sanitizeFromStorage(stored);
      applyNewConfig(loaded);
    });
  } catch (_) {}

  try {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local' || !changes || typeof changes !== 'object') return;
      const staged = {
        enabled: settings.enabled,
        hideShorts: settings.hideShorts,
        stories: settings.stories,
        moviesSongs: settings.moviesSongs,
        random: settings.random,
        onlyShow: settings.onlyShow,
        dryRun: settings.dryRun,
        customKeywords: settings.customKeywords,
        customChannels: settings.customChannels,
        allowedChannels: settings.allowedChannels,
        focusKeywords: settings.focusKeywords
      };
      let touched = false;
      for (let i = 0; i < C.BOOL_KEYS.length; i++) {
        const k = C.BOOL_KEYS[i];
        if (Object.prototype.hasOwnProperty.call(changes, k)) {
          const nv = changes[k].newValue;
          staged[k] = typeof nv === 'boolean' ? nv : C.DEFAULT_SETTINGS[k];
          touched = true;
        }
      }
      for (let i = 0; i < C.LIST_KEYS.length; i++) {
        const k = C.LIST_KEYS[i];
        if (Object.prototype.hasOwnProperty.call(changes, k)) {
          const nv = changes[k].newValue;
          staged[k] = Array.isArray(nv) ? nv : C.parseUserListInput(nv);
          touched = true;
        }
      }
      if (touched) applyNewConfig(staged);
    });
  } catch (_) {}

  try {
    chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
      if (!isTrustedSender(sender) || !msg || typeof msg.type !== 'string') return;
      if (msg.type === 'pfg:getStats') {
        const snap = E.getSnapshot();
        snap.coreReady = true;
        snap.path = location.pathname;
        sendResponse(snap);
        return;
      }
      if (msg.type === 'pfg:showAnyway' && typeof msg.key === 'string') {
        E.showAnyway(msg.key.slice(0, 512));
        sendResponse({ ok: true });
        return;
      }
      if (msg.type === 'pfg:allowChannel' && typeof msg.channel === 'string') {
        allowChannel(msg.channel);
        sendResponse({ ok: true });
      }
    });
  } catch (_) {}
})();
