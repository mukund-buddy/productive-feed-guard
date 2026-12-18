#!/usr/bin/env node
/*
 * Live Brave soak test for Productive Feed Guard.
 * Launches a temporary Brave profile with the unpacked extension loaded,
 * injects an in-page rAF + MutationObserver frame sampler, scrolls 40+ times,
 * and asserts 0 leaked frames and sweepFixes === 0.
 *
 * Requires Brave browser and network access to youtube.com.
 */
'use strict';

const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

const EXT_DIR = path.resolve(__dirname, '..');
const USER_DATA = '/tmp/pfg-brave-soak-' + Date.now() + '-' + process.pid;
const BRAVE_BIN = process.env.BRAVE_BIN || '/usr/bin/brave-browser';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitFor(cdp, expression, timeoutMs, label) {
  const start = Date.now();
  let lastErr = null;
  while (Date.now() - start < timeoutMs) {
    try {
      const val = await cdp.eval(expression);
      if (val) return val;
    } catch (err) {
      lastErr = err; // Navigation may replace the execution context mid-poll.
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${label} after ${timeoutMs}ms${lastErr ? ` (${lastErr.message})` : ''}`);
}

function stopProcessGroup(proc, timeoutMs = 5000) {
  if (!proc || !proc.pid) return Promise.resolve();
  const pid = proc.pid;
  try {
    process.kill(-pid, 'SIGTERM');
  } catch (_) {}
  const start = Date.now();
  return new Promise((resolve) => {
    const timer = setInterval(() => {
      let alive = false;
      try {
        process.kill(-pid, 0);
        alive = true;
      } catch (_) {
        alive = false;
      }
      if (!alive || Date.now() - start > timeoutMs) {
        clearInterval(timer);
        if (alive) {
          try {
            process.kill(-pid, 'SIGKILL');
          } catch (_) {}
        }
        resolve();
      }
    }, 150);
  });
}

async function waitForWs(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Timed out waiting for Brave CDP');
}

class CDP {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', res);
      this.ws.addEventListener('error', rej);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(JSON.stringify(msg.error)));
        else res(msg.result);
      }
    });
  }
  send(method, params = {}, timeoutMs = 15000) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        rej(new Error(`CDP timeout on ${method}`));
      }, timeoutMs);
      this.pending.set(id, {
        res: (v) => { clearTimeout(timer); res(v); },
        rej: (e) => { clearTimeout(timer); rej(e); }
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (r.exceptionDetails) {
      throw new Error(JSON.stringify(r.exceptionDetails));
    }
    return r.result ? r.result.value : undefined;
  }
  close() {
    this.ws.close();
  }
}

const INSTALL_SAMPLER_SCRIPT = `(() => {
  window.__pfgSoak = { leakedFrames: 0, samples: [], frames: 0, running: true };
  const ROOTS = 'ytd-rich-item-renderer,ytd-video-renderer,ytd-compact-video-renderer,ytd-grid-video-renderer,ytd-reel-item-renderer,yt-lockup-view-model:not(ytd-rich-item-renderer yt-lockup-view-model)';
  const BAD_RE = /\\b(?:manhwa|manhua|webtoon|murim|reincarnat|isekai|bollywood\\s+movie|full\\s+movie|bhajan|gameplay)\\b/i;

  function sampleNow() {
    const cards = document.querySelectorAll(ROOTS);
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      const st = getComputedStyle(c);
      if (st.display === 'none' || parseFloat(st.opacity) <= 0.01) continue;
      const isShort = !!c.querySelector('a[href^="/shorts/"]');
      const txt = (c.querySelector('#video-title, .ytLockupMetadataViewModelTitle, h3')?.textContent || '');
      const ch = (c.querySelector('ytd-channel-name a, #channel-name a')?.textContent || '');
      if (isShort || BAD_RE.test(txt) || BAD_RE.test(ch)) {
        window.__pfgSoak.leakedFrames++;
        if (window.__pfgSoak.samples.length < 10) {
          window.__pfgSoak.samples.push({
            tag: c.tagName,
            pfg: c.getAttribute('data-pfg'),
            isShort,
            title: txt.trim().slice(0, 80),
            channel: ch.trim().slice(0, 40)
          });
        }
      }
    }
  }

  function tick() {
    if (!window.__pfgSoak.running) return;
    window.__pfgSoak.frames++;
    sampleNow();
    requestAnimationFrame(tick);
  }
  const mo = new MutationObserver(sampleNow);
  const attach = () => {
    if (document.documentElement) {
      mo.observe(document.documentElement, { childList: true, subtree: true });
      requestAnimationFrame(tick);
    } else {
      setTimeout(attach, 10);
    }
  };
  attach();
})()`;

async function main() {
  const port = await getFreePort();
  const proc = spawn(BRAVE_BIN, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${USER_DATA}`,
    `--disable-extensions-except=${EXT_DIR}`,
    `--load-extension=${EXT_DIR}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--window-size=1440,900',
    'about:blank'
  ], { stdio: 'ignore', detached: true });

  let cdp = null;
  try {
    const wsUrl = await waitForWs(port);
    cdp = new CDP(wsUrl);
    await cdp.ready;
    await cdp.send('Page.enable');

    // Inject sampler BEFORE page scripts run on every navigation
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: INSTALL_SAMPLER_SCRIPT });

    // 1. Soak test on manhwa recap search (42 scrolls)
    await cdp.send('Page.navigate', { url: 'https://www.youtube.com/results?search_query=manhwa+recap+hindi' });
    await waitFor(cdp, `document.readyState === 'complete' && document.querySelectorAll('ytd-video-renderer, yt-lockup-view-model').length > 0`, 30000, 'manhwa search cards');
    await sleep(1000);
    for (let i = 0; i < 42; i++) {
      await cdp.eval('window.scrollBy(0, 900)');
      await sleep(180);
    }
    await sleep(1000);
    const searchRes = await cdp.eval(`(() => {
      window.__pfgSoak.running = false;
      const cards = [...document.querySelectorAll('ytd-video-renderer, yt-lockup-view-model')];
      const hidden = cards.filter(c => c.getAttribute('data-pfg') === 'hide').length;
      const visible = cards.filter(c => getComputedStyle(c).display !== 'none').length;
      return {
        frames: window.__pfgSoak.frames,
        leakedFrames: window.__pfgSoak.leakedFrames,
        samples: window.__pfgSoak.samples,
        totalCards: cards.length,
        hidden,
        visible
      };
    })()`);
    console.log('SOAK_SEARCH:', JSON.stringify(searchRes, null, 2));

    // 2. Shorts channel tab (all Shorts must be hidden, 0 leaked frames)
    await cdp.send('Page.navigate', { url: 'https://www.youtube.com/@CodeWithHarry/shorts' });
    await waitFor(cdp, `document.readyState === 'complete' && document.querySelectorAll('ytd-rich-item-renderer').length > 0`, 30000, 'Shorts tab cards');
    await sleep(800);
    for (let i = 0; i < 4; i++) {
      await cdp.eval('window.scrollBy(0, 900)');
      await sleep(200);
    }
    await sleep(600);
    const shortsRes = await cdp.eval(`(() => {
      window.__pfgSoak.running = false;
      const cards = [...document.querySelectorAll('ytd-rich-item-renderer')];
      const visible = cards.filter(c => getComputedStyle(c).display !== 'none').length;
      return {
        frames: window.__pfgSoak.frames,
        leakedFrames: window.__pfgSoak.leakedFrames,
        samples: window.__pfgSoak.samples,
        totalCards: cards.length,
        visible
      };
    })()`);
    console.log('SOAK_SHORTS:', JSON.stringify(shortsRes, null, 2));

    // 3. Productive search ("linux tutorial") must keep productive cards visible
    await cdp.send('Page.navigate', { url: 'https://www.youtube.com/results?search_query=linux+tutorial' });
    await waitFor(cdp, `document.readyState === 'complete' && document.querySelectorAll('ytd-video-renderer').length > 0`, 30000, 'Linux search results');
    await sleep(1500);
    const techRes = await cdp.eval(`(() => {
      const cards = [...document.querySelectorAll('ytd-video-renderer')];
      const visible = cards.filter(c => getComputedStyle(c).display !== 'none');
      const pfgHidden = cards.filter(c => c.getAttribute('data-pfg') === 'hide');
      return {
        total: cards.length,
        visible: visible.length,
        pfgHidden: pfgHidden.length,
        sampleTitles: visible.slice(0, 5).map(c => (c.querySelector('#video-title')?.textContent || '').trim())
      };
    })()`);
    console.log('PRODUCTIVE_SEARCH:', JSON.stringify(techRes, null, 2));

    // 4. Channel videos page: verify cards are visible (not stuck opacity: 0)
    await cdp.send('Page.navigate', { url: 'https://www.youtube.com/@3blue1brown/videos' });
    await waitFor(cdp, `document.readyState === 'complete' && document.querySelectorAll('ytd-rich-item-renderer').length > 0`, 30000, 'channel video cards');
    await sleep(1200);
    const channelRes = await cdp.eval(`(() => {
      const cards = [...document.querySelectorAll('ytd-rich-item-renderer')];
      const shown = cards.filter(c => c.getAttribute('data-pfg') === 'show' && parseFloat(getComputedStyle(c).opacity) === 1).length;
      const pending = cards.filter(c => c.getAttribute('data-pfg') === 'pending').length;
      return { total: cards.length, shown, pending };
    })()`);
    console.log('CHANNEL_VIDEOS:', JSON.stringify(channelRes, null, 2));

    // Check extension target & sweepFixes via popup page opened in a second tab
    let extTarget = null;
    for (let i = 0; i < 40 && !extTarget; i++) {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      extTarget = targets.find((t) => (t.url || '').startsWith('chrome-extension://'));
      if (!extTarget) await sleep(250);
    }
    assert.ok(extTarget, 'Expected extension target to be registered');
    const extId = new URL(extTarget.url).hostname;
    const popupUrl = `chrome-extension://${extId}/popup.html`;
    const created = await cdp.send('Target.createTarget', { url: popupUrl });
    let popTarget = null;
    for (let i = 0; i < 40 && !popTarget; i++) {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      popTarget = targets.find((t) => t.id === created.targetId);
      if (!popTarget) await sleep(250);
    }
    assert.ok(popTarget && popTarget.webSocketDebuggerUrl, 'Expected popup target to expose a debugger URL');
    const popCdp = new CDP(popTarget.webSocketDebuggerUrl);
    await popCdp.ready;
    let popupCheck = null;
    try {
      for (let i = 0; i < 40; i++) {
        try {
          popupCheck = await popCdp.eval(`(() => {
            if (document.readyState !== 'complete' || !document.title || typeof chrome === 'undefined' || !chrome.tabs) return null;
            return new Promise((resolve) => {
              chrome.tabs.query({ currentWindow: true }, (tabs) => {
                if (!tabs || !tabs.length) {
                  resolve({ title: document.title, chipsCount: document.querySelectorAll('.quick-btn').length, ytTabs: 0, stats: null });
                  return;
                }
                let pending = tabs.length;
                let foundStats = null;
                for (const t of tabs) {
                  chrome.tabs.sendMessage(t.id, { type: 'pfg:getStats' }, (stats) => {
                    if (!chrome.runtime.lastError && stats && !foundStats) foundStats = stats;
                    if (--pending === 0) {
                      resolve({
                        title: document.title,
                        chipsCount: document.querySelectorAll('.quick-btn').length,
                        ytTabs: foundStats ? 1 : 0,
                        stats: foundStats
                      });
                    }
                  });
                }
              });
            });
          })()`);
          if (popupCheck && popupCheck.title === 'Productive Feed Guard') break;
        } catch (_) {}
        await sleep(250);
      }
      console.log('POPUP_CHECK:', JSON.stringify(popupCheck));
      assert.ok(popupCheck, 'Popup did not become ready');
      assert.strictEqual(popupCheck.title, 'Productive Feed Guard');
      assert.ok(popupCheck.chipsCount >= 5);
      assert.ok(popupCheck.stats && popupCheck.stats.sweepFixes === 0, 'Expected sweepFixes === 0');
    } finally {
      popCdp.close();
      try { await cdp.send('Target.closeTarget', { targetId: created.targetId }); } catch (_) {}
    }

    assert.ok(searchRes.totalCards > 0, 'Expected manhwa search results to load');
    assert.strictEqual(searchRes.leakedFrames, 0, 'Expected 0 leaked frames in search soak test');
    assert.ok(shortsRes.totalCards > 0, 'Expected Shorts tab cards to load');
    assert.strictEqual(shortsRes.leakedFrames, 0, 'Expected 0 leaked frames on Shorts tab');
    assert.strictEqual(shortsRes.visible, 0, 'Expected 0 visible Shorts cards');
    assert.ok(techRes.visible >= 3, 'Expected productive Linux tutorials to stay visible');
    assert.ok(channelRes.shown >= 10 && channelRes.pending === 0, 'Expected channel cards to classify immediately');

    console.log('PASS: live-soak-brave');
  } finally {
    if (cdp) {
      try { cdp.close(); } catch (_) {}
    }
    await stopProcessGroup(proc);
    await sleep(300);
    fs.rmSync(USER_DATA, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
