/*
 * Productive Feed Guard — minimal MV3 service worker for toolbar badge updates.
 * Strictly validates sender.id and YouTube origin. Zero network calls.
 */
(() => {
  'use strict';

  const ALLOWED_ORIGINS = new Set([
    'https://www.youtube.com',
    'https://m.youtube.com'
  ]);

  function isTrustedContentSender(sender) {
    if (!sender || sender.id !== chrome.runtime.id) return false;
    if (!sender.tab || typeof sender.tab.id !== 'number') return false;
    const rawUrl = sender.url || sender.tab.url || '';
    if (!rawUrl) return false;
    try {
      const parsed = new URL(rawUrl);
      return ALLOWED_ORIGINS.has(parsed.origin);
    } catch (_) {
      return false;
    }
  }

  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (!isTrustedContentSender(sender)) return;
    if (!msg || msg.type !== 'pfg:badge') return;

    const tabId = sender.tab.id;
    const enabled = msg.enabled !== false;
    const rawCount = typeof msg.count === 'number' && isFinite(msg.count) ? Math.floor(msg.count) : 0;
    const count = Math.max(0, Math.min(rawCount, 9999));

    const text = !enabled ? 'OFF' : count > 0 ? String(count) : '';
    const color = enabled ? '#10b981' : '#64748b';

    chrome.action.setBadgeText({ tabId, text }).catch(() => {});
    chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
  });
})();
