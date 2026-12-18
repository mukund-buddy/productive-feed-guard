/*
 * Productive Feed Guard — shared config schema, sanitizer, presets & text normalization.
 * Loaded by content scripts, popup, and Node tests/fuzzers.
 *
 * Security invariants:
 *   - All untrusted config (storage, popup, JSON import) MUST pass through sanitizeConfig().
 *   - Known keys only (no Object.assign / spread / deep-merge of untrusted objects).
 *   - Strict caps on JSON size, list length, and item length.
 *   - NFKC normalization + control / zero-width / bidi override stripping.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PFG_CONFIG = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LIMITS = Object.freeze({
    maxItems: 500,
    maxLen: 80,
    maxJson: 100000,
    maxRawScan: 5000
  });

  const BOOL_KEYS = Object.freeze([
    'enabled',
    'hideShorts',
    'stories',
    'moviesSongs',
    'random',
    'onlyShow',
    'dryRun'
  ]);

  const LIST_KEYS = Object.freeze([
    'customKeywords',
    'customChannels',
    'allowedChannels',
    'focusKeywords'
  ]);

  // Aliases accepted only when canonical key is absent during JSON import.
  const LIST_ALIASES = Object.freeze({
    customKeywords: 'blockWords',
    customChannels: 'blockChannels',
    allowedChannels: 'allowChannels',
    focusKeywords: 'focusKeywords'
  });

  const DEFAULT_SETTINGS = Object.freeze({
    version: 1,
    enabled: true,
    hideShorts: true,
    stories: true,
    moviesSongs: true,
    random: true,
    onlyShow: false,
    dryRun: false,
    customKeywords: Object.freeze([]),
    customChannels: Object.freeze([]),
    allowedChannels: Object.freeze([]),
    focusKeywords: Object.freeze([])
  });

  const QUICK_SUGGESTIONS = Object.freeze([
    'linux',
    'tech',
    'job',
    'ai alerts',
    'study',
    'padhai',
    'coding'
  ]);

  const PRESETS = Object.freeze({
    study: Object.freeze({
      label: 'Study',
      onlyShow: true,
      hideShorts: true,
      stories: true,
      moviesSongs: true,
      random: true,
      focusKeywords: Object.freeze([
        'study',
        'lecture',
        'course',
        'tutorial',
        'exam',
        'syllabus',
        'notes',
        'math',
        'science',
        'padhai',
        'pariksha',
        'ganit',
        'vigyan'
      ])
    }),
    dev: Object.freeze({
      label: 'Dev',
      onlyShow: false,
      hideShorts: true,
      stories: true,
      moviesSongs: true,
      random: true,
      focusKeywords: Object.freeze([
        'linux',
        'programming',
        'coding',
        'devops',
        'docker',
        'git',
        'rust',
        'python',
        'javascript',
        'ai alerts'
      ])
    }),
    minimal: Object.freeze({
      label: 'Minimal',
      onlyShow: false,
      hideShorts: true,
      stories: true,
      moviesSongs: true,
      random: true,
      focusKeywords: Object.freeze([])
    })
  });

  // Control chars, zero-width spaces, directional/bidi overrides, BOM.
  const STRIP_CHARS = /[\u0000-\u001F\u007F\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]/g;
  const ASCII_PRINTABLE = /^[\x20-\x7E]*$/;

  function normalizeText(text, maxRaw) {
    let s = String(text === undefined || text === null ? '' : text);
    const cap = typeof maxRaw === 'number' && maxRaw > 0 ? maxRaw : 2048;
    if (s.length > cap) s = s.slice(0, cap);
    if (ASCII_PRINTABLE.test(s)) return s.toLowerCase();
    return s.normalize('NFKC').replace(STRIP_CHARS, '').toLowerCase();
  }

  function normalizeChannel(name) {
    return normalizeText(name, 512).trim().replace(/\s+/g, ' ');
  }

  function sanitizeItem(value) {
    if (typeof value !== 'string') return '';
    // Cap raw string before NFKC to prevent CPU spikes on multi-megabyte strings.
    let s = value.length > 512 ? value.slice(0, 512) : value;
    s = s.normalize('NFKC').replace(STRIP_CHARS, '').trim().replace(/\s+/g, ' ');
    if (!s) return '';
    return s.slice(0, LIMITS.maxLen).toLowerCase();
  }

  function sanitizeList(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const scanLimit = Math.min(arr.length, LIMITS.maxRawScan);
    for (let i = 0; i < scanLimit; i++) {
      const item = sanitizeItem(arr[i]);
      if (!item) continue;
      seen.add(item);
      if (seen.size >= LIMITS.maxItems) break;
    }
    return Array.from(seen);
  }

  function parseUserListInput(value) {
    const parts = Array.isArray(value)
      ? value
      : String(value === undefined || value === null ? '' : value)
          .slice(0, LIMITS.maxJson)
          .split(/[\n,]+/);
    return sanitizeList(parts);
  }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  /**
   * Single strict sanitizer for all untrusted config sources (storage, popup, JSON import).
   * Rejects oversized JSON, non-object roots, and ignores unknown/prototype keys.
   */
  function sanitizeConfig(raw) {
    let input = raw;
    if (typeof input === 'string') {
      if (input.length > LIMITS.maxJson) {
        throw new Error('Config JSON exceeds maximum allowed size (' + LIMITS.maxJson + ' bytes)');
      }
      input = JSON.parse(input);
    }
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error('Config must be a plain JSON object');
    }

    const out = { version: 1 };
    for (let i = 0; i < BOOL_KEYS.length; i++) {
      const k = BOOL_KEYS[i];
      if (hasOwn(input, k) && typeof input[k] === 'boolean') {
        out[k] = input[k];
      } else {
        out[k] = DEFAULT_SETTINGS[k];
      }
    }

    for (let i = 0; i < LIST_KEYS.length; i++) {
      const k = LIST_KEYS[i];
      const alias = LIST_ALIASES[k];
      let src = null;
      if (hasOwn(input, k)) src = input[k];
      else if (alias && hasOwn(input, alias)) src = input[alias];
      out[k] = sanitizeList(src);
    }

    return out;
  }

  /**
   * Migrate legacy v1.x chrome.storage.local records (where lists may be strings)
   * before passing through sanitizeConfig().
   */
  function sanitizeFromStorage(stored) {
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
      return sanitizeConfig({});
    }
    const staged = Object.create(null);
    for (let i = 0; i < BOOL_KEYS.length; i++) {
      const k = BOOL_KEYS[i];
      if (hasOwn(stored, k) && typeof stored[k] === 'boolean') {
        staged[k] = stored[k];
      }
    }
    for (let i = 0; i < LIST_KEYS.length; i++) {
      const k = LIST_KEYS[i];
      if (!hasOwn(stored, k)) continue;
      const v = stored[k];
      if (Array.isArray(v)) staged[k] = v;
      else if (typeof v === 'string') staged[k] = parseUserListInput(v);
    }
    return sanitizeConfig(staged);
  }

  function cloneDefaults() {
    return sanitizeConfig({});
  }

  return {
    LIMITS: LIMITS,
    BOOL_KEYS: BOOL_KEYS,
    LIST_KEYS: LIST_KEYS,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    QUICK_SUGGESTIONS: QUICK_SUGGESTIONS,
    PRESETS: PRESETS,
    normalizeText: normalizeText,
    normalizeChannel: normalizeChannel,
    sanitizeItem: sanitizeItem,
    sanitizeList: sanitizeList,
    parseUserListInput: parseUserListInput,
    sanitizeConfig: sanitizeConfig,
    sanitizeFromStorage: sanitizeFromStorage,
    cloneDefaults: cloneDefaults
  };
});
