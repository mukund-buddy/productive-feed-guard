/*
 * Productive Feed Guard — popup UI controller.
 *
 * Security invariants:
 *   - All untrusted text (chips, hidden video titles, channel names, reasons)
 *     is rendered strictly via createElement + textContent (no raw HTML injection).
 *   - All config loads, edits, presets, and JSON imports flow through PFG_CONFIG.sanitizeConfig().
 */
(function (root, factory) {
  const api = factory(
    root.PFG_CONFIG || (typeof require === 'function' ? require('./config.js') : null)
  );
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (typeof document !== 'undefined') api.init();
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';

  function createPopupController(doc, storageApi, tabsApi) {
    const $ = (id) => doc.getElementById(id);
    let settings = C.cloneDefaults();
    let activeTabId = null;

    function flash(text) {
      const msg = $('saveMsg');
      if (!msg) return;
      msg.textContent = text;
      setTimeout(function () {
        if (msg.textContent === text) msg.textContent = '';
      }, 1800);
    }

    function setImportStatus(text, isError) {
      const el = $('importStatus');
      if (!el) return;
      el.textContent = text;
      el.classList.toggle('error', Boolean(isError));
    }

    function saveSettings(next, msgText) {
      settings = C.sanitizeConfig(next);
      renderAll();
      if (storageApi && storageApi.local) {
        storageApi.local.set(settings, function () {
          if (msgText) flash(msgText);
        });
      }
    }

    function renderChips(listKey) {
      const container = $('chips-' + listKey);
      if (!container) return;
      container.replaceChildren();

      const items = settings[listKey] || [];
      for (let i = 0; i < items.length; i++) {
        const val = items[i];
        const chip = doc.createElement('span');
        chip.className = 'chip';

        const textSpan = doc.createElement('span');
        textSpan.className = 'chip-text';
        textSpan.textContent = val;
        textSpan.title = val;
        chip.appendChild(textSpan);

        const rmBtn = doc.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'chip-remove';
        rmBtn.textContent = '×';
        rmBtn.setAttribute('aria-label', 'Remove ' + val);
        rmBtn.addEventListener('click', function () {
          const next = Object.assign({}, settings);
          next[listKey] = settings[listKey].filter((x) => x !== val);
          saveSettings(next, 'Saved');
        });
        chip.appendChild(rmBtn);
        container.appendChild(chip);
      }
    }

    function renderQuickSuggestions() {
      const row = $('quickRow');
      if (!row) return;
      row.replaceChildren();
      for (let i = 0; i < C.QUICK_SUGGESTIONS.length; i++) {
        const word = C.QUICK_SUGGESTIONS[i];
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'quick-btn';
        btn.textContent = '+ ' + word;
        btn.addEventListener('click', function () {
          const next = Object.assign({}, settings);
          next.focusKeywords = settings.focusKeywords.concat([word]);
          saveSettings(next, 'Added');
        });
        row.appendChild(btn);
      }
    }

    function renderAll() {
      for (let i = 0; i < C.BOOL_KEYS.length; i++) {
        const k = C.BOOL_KEYS[i];
        const el = $(k);
        if (el) el.checked = Boolean(settings[k]);
      }
      for (let i = 0; i < C.LIST_KEYS.length; i++) {
        renderChips(C.LIST_KEYS[i]);
      }
      const pill = $('statusPill');
      if (pill) {
        pill.textContent = settings.enabled ? (settings.dryRun ? 'DRY' : 'ON') : 'OFF';
        pill.classList.toggle('off', !settings.enabled);
      }
    }

    function addFromInput(listKey) {
      const input = $('input-' + listKey);
      if (!input) return;
      const parsed = C.parseUserListInput(input.value);
      if (!parsed.length) return;
      input.value = '';
      const next = Object.assign({}, settings);
      next[listKey] = settings[listKey].concat(parsed);
      saveSettings(next, 'Saved');
    }

    function applyPreset(name) {
      const preset = C.PRESETS[name];
      if (!preset) return;
      const next = {
        enabled: true,
        hideShorts: preset.hideShorts,
        stories: preset.stories,
        moviesSongs: preset.moviesSongs,
        random: preset.random,
        onlyShow: preset.onlyShow,
        dryRun: settings.dryRun,
        customKeywords: settings.customKeywords,
        customChannels: settings.customChannels,
        allowedChannels: settings.allowedChannels,
        focusKeywords: preset.focusKeywords ? Array.from(preset.focusKeywords) : []
      };
      saveSettings(next, preset.label + ' preset');
    }

    function renderHiddenItems(items) {
      const listEl = $('hiddenList');
      const countEl = $('hiddenLogCount');
      if (!listEl || !countEl) return;
      const arr = Array.isArray(items) ? items : [];
      countEl.textContent = String(arr.length);
      listEl.replaceChildren();

      if (!arr.length) {
        const empty = doc.createElement('div');
        empty.className = 'hint';
        empty.textContent = 'No hidden items recorded on this page yet.';
        listEl.appendChild(empty);
        return;
      }

      for (let i = 0; i < arr.length; i++) {
        const item = arr[i] || {};
        const card = doc.createElement('div');
        card.className = 'hidden-item';

        const titleEl = doc.createElement('div');
        titleEl.className = 'hidden-title';
        titleEl.textContent = String(item.title || '(Untitled)');
        card.appendChild(titleEl);

        const meta = doc.createElement('div');
        meta.className = 'hidden-meta';

        const chSpan = doc.createElement('span');
        chSpan.textContent = String(item.channel || 'Unknown channel');
        meta.appendChild(chSpan);

        const reasonSpan = doc.createElement('span');
        reasonSpan.className = 'hidden-reason';
        reasonSpan.textContent = String(item.label || 'Hidden');
        reasonSpan.title = 'Why hidden: ' + String(item.detail || item.label || 'Rule matched');
        meta.appendChild(reasonSpan);

        card.appendChild(meta);

        const actions = doc.createElement('div');
        actions.className = 'hidden-actions';

        if (item.key) {
          const showBtn = doc.createElement('button');
          showBtn.type = 'button';
          showBtn.className = 'btn ghost small-btn';
          showBtn.textContent = 'Show anyway';
          showBtn.addEventListener('click', function () {
            if (tabsApi && activeTabId !== null) {
              tabsApi.sendMessage(activeTabId, { type: 'pfg:showAnyway', key: String(item.key) }, refreshStats);
            }
          });
          actions.appendChild(showBtn);
        }

        if (item.channel) {
          const allowBtn = doc.createElement('button');
          allowBtn.type = 'button';
          allowBtn.className = 'btn ghost small-btn';
          allowBtn.textContent = 'Allow channel';
          allowBtn.addEventListener('click', function () {
            const next = Object.assign({}, settings);
            next.allowedChannels = settings.allowedChannels.concat([String(item.channel)]);
            saveSettings(next, 'Channel allowed');
          });
          actions.appendChild(allowBtn);
        }

        card.appendChild(actions);
        listEl.appendChild(card);
      }
    }

    function setNoTab(message) {
      if ($('hiddenCount')) $('hiddenCount').textContent = '–';
      if ($('statLabel')) $('statLabel').textContent = message;
      if ($('scanInfo')) $('scanInfo').textContent = '';
      renderHiddenItems([]);
    }

    function formatMs(ms) {
      if (typeof ms !== 'number' || !isFinite(ms)) return '–';
      return ms < 1 ? ms.toFixed(3) : ms.toFixed(2);
    }

    function refreshStats() {
      if (!tabsApi) return;
      try {
        tabsApi.query({ active: true, currentWindow: true }, function (tabs) {
          const tab = tabs && tabs[0];
          if (!tab || typeof tab.id !== 'number') {
            activeTabId = null;
            setNoTab('Open a YouTube tab');
            return;
          }
          activeTabId = tab.id;
          try {
            tabsApi.sendMessage(tab.id, { type: 'pfg:getStats' }, function (resp) {
              if ((typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.lastError) || !resp) {
                setNoTab('Open a YouTube tab');
                return;
              }
              $('hiddenCount').textContent = String(resp.hidden || 0);
              $('statLabel').textContent =
                resp.hidden === 1 ? 'unwanted item hidden here' : 'unwanted items hidden here';
              $('scanInfo').textContent =
                'Scan: ' + formatMs(resp.lastScanMs) + ' ms · ' + (resp.lastScanCards || 0) + ' cards';
              renderHiddenItems(resp.hiddenItems);
            });
          } catch (_) {
            setNoTab('Open a YouTube tab');
          }
        });
      } catch (_) {
        setNoTab('Open a YouTube tab');
      }
    }

    function bindEvents() {
      renderQuickSuggestions();

      for (let i = 0; i < C.BOOL_KEYS.length; i++) {
        const key = C.BOOL_KEYS[i];
        const el = $(key);
        if (!el) continue;
        el.addEventListener('change', function () {
          const next = Object.assign({}, settings);
          next[key] = el.checked;
          saveSettings(next, 'Saved');
        });
      }

      for (let i = 0; i < C.LIST_KEYS.length; i++) {
        const listKey = C.LIST_KEYS[i];
        const addBtn = doc.querySelector('[data-add="' + listKey + '"]');
        const input = $('input-' + listKey);
        if (addBtn) {
          addBtn.addEventListener('click', function () {
            addFromInput(listKey);
          });
        }
        if (input) {
          input.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter') {
              ev.preventDefault();
              addFromInput(listKey);
            }
          });
        }
      }

      const presetRow = $('presetRow');
      if (presetRow) {
        presetRow.querySelectorAll('[data-preset]').forEach((btn) => {
          btn.addEventListener('click', function () {
            applyPreset(btn.getAttribute('data-preset'));
          });
        });
      }

      if ($('resetBtn')) {
        $('resetBtn').addEventListener('click', function () {
          saveSettings(C.cloneDefaults(), 'Defaults restored');
        });
      }

      if ($('exportBtn')) {
        $('exportBtn').addEventListener('click', function () {
          const clean = C.sanitizeConfig(settings);
          const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = doc.createElement('a');
          a.href = url;
          a.download = 'productive-feed-guard-config.json';
          doc.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
          flash('Exported');
        });
      }

      if ($('importBtn') && $('importFile')) {
        $('importBtn').addEventListener('click', function () {
          $('importFile').value = '';
          $('importFile').click();
        });
        $('importFile').addEventListener('change', function () {
          const file = $('importFile').files && $('importFile').files[0];
          if (!file) return;
          if (file.size > C.LIMITS.maxJson) {
            setImportStatus('Import rejected: file exceeds 100 KB limit.', true);
            return;
          }
          const reader = new FileReader();
          reader.onload = function () {
            try {
              const sanitized = C.sanitizeConfig(String(reader.result || ''));
              saveSettings(sanitized, 'Imported');
              setImportStatus('Config imported & sanitized locally.', false);
            } catch (err) {
              setImportStatus('Import rejected: ' + (err && err.message ? err.message : 'invalid JSON'), true);
            }
          };
          reader.readAsText(file);
        });
      }
    }

    function load() {
      if (storageApi && storageApi.local) {
        storageApi.local.get(null, function (stored) {
          settings = C.sanitizeFromStorage(stored);
          renderAll();
        });
      } else {
        renderAll();
      }
    }

    return {
      bindEvents: bindEvents,
      load: load,
      renderAll: renderAll,
      renderHiddenItems: renderHiddenItems,
      refreshStats: refreshStats,
      getSettings: () => settings,
      setSettingsForTest: (raw) => {
        settings = C.sanitizeConfig(raw);
        renderAll();
      }
    };
  }

  function init() {
    const storageApi = typeof chrome !== 'undefined' ? chrome.storage : null;
    const tabsApi = typeof chrome !== 'undefined' ? chrome.tabs : null;
    const ctrl = createPopupController(document, storageApi, tabsApi);
    ctrl.bindEvents();
    ctrl.load();
    ctrl.refreshStats();
    setInterval(ctrl.refreshStats, 1000);
    return ctrl;
  }

  return {
    createPopupController: createPopupController,
    init: init
  };
});
