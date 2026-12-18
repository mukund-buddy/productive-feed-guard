/* Matcher accuracy, false-positive regression, Unicode, DOM recycling & 10k benchmark tests. */
'use strict';

const assert = require('assert');
const C = require('../config.js');
const M = require('../matcher.js');
const E = require('../engine.js');

const defaultClf = M.createClassifier(C.cloneDefaults());

const unwanted = [
  ['Horror Comedy Mystery Bollywood HD Movie', 'Big Screen Entertainment', ''],
  ['Five Demon Kings Powers Return Webtoon Manhwa Recap in Hindi', 'NightBlade Manhwa Hindi', ''],
  ['I Got God Powers! Manhwa Recap in Hindi', 'Anime Nights Explains', ''],
  ['He Was Reincarnated Into a World Filled With Demons - Manhwa Recaps', 'Fern Manhwa', ''],
  ['Apni Hi Novel Mein Phans Gaya! | The Author POV Part 1', 'webONI', ''],
  ['Why Parshuram Was Never Defeated | Kaushik STORIES', 'Kaushik Stories', ''],
  ['Official Trailer | Upcoming Action Film', 'Studio Channel', ''],
  ['Ultimate Memes Compilation Part 5', 'Meme Channel', ''],
  ['Avengers Parody Animation', 'Parody Hub', ''],
  ['Apocalypse Se Pehle Dragon King Power Unlock | Manhwa Recap Hindi', 'SAKURA RECAP', ''],
  ['A Wimp Strategy Guide [Chapter 59] Manhwa Explained', '𝙎𝙮𝙧𝙪𝙭𝟬𝟵 𝙍𝙚𝙘𝙖𝙥𝙨', ''],
  ['Mahakaal Official Video | हर हर महादेव', 'Kripa Records', ''],
  ['Namo Namo - Lyrical Song', 'Music Label', ''],
  ['GTA 5 Live Funny Gameplay #gaming', 'Gaming Playz', ''],
  ['This story will blow your mind', 'Random Edits', 'full manhwa recap in hindi chapter 81-90'],
  ['Wait for the end', 'Random Clips', 'superhit bhojpuri full movie comedy scene'],
  ['You won\'t believe this', 'Random Clips', 'insane free fire gameplay with squad'],
  ['Boy gets an upgrade (Chapter 81-90)', 'Recap Channel', ''],
  ['नई कहानी सुनिए', 'कहानी घर', '']
];

const productive = [
  ['You Don\'t Know LINUX Until You Understand This', 'Skauny', ''],
  ['Windows 11 Is Too Bloated. Lightweight OS Replaces It', 'Spec Tech', ''],
  ['How to customize Fedora Desktop With Niri', 'LinuxFam', ''],
  ['9 GitHub Repos Blowing Up Right Now', 'Jack Roberts', ''],
  ['Linux Full Course in Hindi (2027) | DevOps + Notes', 'CodeWithHarry', 'complete linux course explained in hindi with notes'],
  ['LLM Full Course 2027 | Build an LLM From Scratch', 'AI Engineering', ''],
  ['Stanford CME295 Transformers & LLMs | Lecture 8', 'Stanford Online', ''],
  ['Large Language Models explained briefly', '3Blue1Brown', ''],
  ['Why .gitignore Doesn\'t Ignore Your File | Git in Depth', 'Dietcode', ''],
  ['Principles of Marketing ONE SHOT | All 5 Units', 'University Studies', ''],
  ['Linear regression in machine learning explained', 'StatQuest', ''],
  ['Unity tutorial for beginners', 'Game Dev Channel', 'we will add gameplay mechanics and a dungeon level'],
  ['Organic food buying guide', 'Trustified', 'explained in hindi and english'],
  ['Making Zen Browser Perfect for Hyprland | 3-Min Tutorials', 'saneAspect', ''],
  ['Session Hijacking Explained | Cybersecurity Awareness', 'ezCommit', '']
];

for (const [title, channel, description] of unwanted) {
  const r = defaultClf.classify({ title, channel, description });
  assert.strictEqual(r.hide, true, `Expected HIDE for: ${title} | ${channel}`);
}

for (const [title, channel, description] of productive) {
  const r = defaultClf.classify({ title, channel, description });
  assert.strictEqual(r.hide, false, `Expected KEEP for: ${title} | ${channel} (reason: ${r.reason}, ${r.detail})`);
}

// Zero-width evasion & NFKC normalization
assert.strictEqual(
  defaultClf.classify({ title: 'm\u200B\u200Canhwa recap', channel: 'normal', description: '' }).hide,
  true
);
assert.strictEqual(
  defaultClf.classify({ title: 'Neutral title', channel: '𝙎𝙮𝙧𝙪𝙭𝟬𝟵 𝙍𝙚𝙘𝙖𝙥𝙨', description: '' }).hide,
  true
);

// Exact channel allowlist resists channel-name spoofing
const allowClf = M.createClassifier({ allowedChannels: ['3blue1brown'] });
assert.strictEqual(
  allowClf.classify({ title: 'funny meme parody', channel: '3Blue1Brown', description: '' }).hide,
  false
);
assert.strictEqual(
  allowClf.classify({ title: 'funny meme parody', channel: '3Blue1Brown Memes', description: '' }).hide,
  true
);

// Short-token word boundaries & reverse focus mode
const focusClf = M.createClassifier({
  onlyShow: true,
  focusKeywords: ['linux', 'tech', 'job', 'ai', 'study']
});
assert.strictEqual(focusClf.classify({ title: 'He said hello to everyone', channel: 'Talks', description: '' }).hide, true);
assert.strictEqual(focusClf.classify({ title: 'Top 10 Government Jobs 2026', channel: 'Careers', description: '' }).hide, false);
assert.strictEqual(focusClf.classify({ title: 'Best AI tools for students', channel: 'Tech', description: '' }).hide, false);
assert.strictEqual(focusClf.classify({ title: 'AI manhwa recap in hindi', channel: 'Recaps', description: '' }).hide, true);
assert.strictEqual(focusClf.classify({ title: 'OpenAI model overview', channel: 'News', description: '' }).hide, true);

// Custom keyword beats allowlist
const customBeatAllow = M.createClassifier({
  allowedChannels: ['trustified'],
  customKeywords: ['spoiler']
});
assert.strictEqual(
  customBeatAllow.classify({ title: 'Review with spoiler', channel: 'Trustified', description: '' }).hide,
  true
);

// --- DOM Recycling & Channel-page Engine Test (minimal DOM harness) ---
function createMiniDomEnv(pathname = '/') {
  const listeners = new Map();
  let headEl = null;

  function makeNode(tag, text = '', attrs = {}) {
    const attrMap = new Map(Object.entries(attrs));
    const node = {
      tagName: tag.toUpperCase(),
      nodeType: 1,
      isConnected: true,
      parentElement: null,
      children: [],
      _text: text,
      get textContent() {
        if (this.children.length === 0) return this._text;
        return this._text + this.children.map((c) => c.textContent).join('');
      },
      set textContent(v) { this._text = String(v); },
      getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
      setAttribute(k, v) { attrMap.set(k, String(v)); },
      hasAttribute(k) { return attrMap.has(k); },
      removeAttribute(k) { attrMap.delete(k); },
      appendChild(c) { c.parentElement = this; this.children.push(c); return c; },
      remove() {
        if (this.parentElement) {
          this.parentElement.children = this.parentElement.children.filter((x) => x !== this);
        }
        this.isConnected = false;
      },
      addEventListener() {},
      matches(sel) {
        return sel.split(',').some((part) => {
          const base = part.trim().split(':')[0].toUpperCase();
          return base === this.tagName;
        });
      },
      closest(sel) {
        let cur = this;
        while (cur) {
          if (cur.matches(sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelector(sel) {
        return this.querySelectorAll(sel)[0] || null;
      },
      querySelectorAll(sel) {
        const out = [];
        const parts = sel.split(',').map((s) => s.trim());
        function walk(n) {
          for (const c of n.children) {
            if (parts.some((p) => matchSimple(c, p))) out.push(c);
            walk(c);
          }
        }
        walk(this);
        return out;
      }
    };
    return node;
  }

  function matchSimple(node, sel) {
    if (sel.includes(':scope > ')) {
      const cls = sel.split(':scope > ')[1].replace('.', '');
      return node.className === cls || node.getAttribute('class') === cls;
    }
    if (sel.startsWith('#')) {
      const idPart = sel.slice(1).split(' ')[0];
      return node.getAttribute('id') === idPart;
    }
    if (sel.startsWith('.')) {
      const cls = sel.slice(1);
      return (node.getAttribute('class') || '').includes(cls);
    }
    if (sel.startsWith('[')) {
      const m = sel.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
      if (m) {
        return m[2] !== undefined ? node.getAttribute(m[1]) === m[2] : node.hasAttribute(m[1]);
      }
    }
    if (sel.startsWith('a[href')) {
      if (node.tagName !== 'A') return false;
      const href = node.getAttribute('href') || '';
      if (sel.includes('*="/watch?v="')) return href.includes('/watch?v=');
      if (sel.includes('^="/shorts/"')) return href.startsWith('/shorts/');
      if (sel.includes('^="/shorts?"')) return href.startsWith('/shorts?');
      if (sel.includes('*="/shorts/"')) return href.includes('/shorts/');
      return node.hasAttribute('href');
    }
    const tagOnly = sel.split(':')[0].split(' ')[0].toUpperCase();
    return node.tagName === tagOnly;
  }

  const docRoot = makeNode('html');
  headEl = makeNode('head');
  const bodyEl = makeNode('body');
  docRoot.appendChild(headEl);
  docRoot.appendChild(bodyEl);

  let moCallback = null;
  global.document = {
    hidden: false,
    documentElement: docRoot,
    head: headEl,
    body: bodyEl,
    createElement: (t) => makeNode(t),
    querySelector: (s) => docRoot.querySelector(s),
    querySelectorAll: (s) => docRoot.querySelectorAll(s),
    addEventListener: (ev, fn) => listeners.set(ev, fn),
    removeEventListener: (ev) => listeners.delete(ev)
  };
  global.location = { pathname };
  global.MutationObserver = class {
    constructor(cb) { moCallback = cb; }
    observe() {}
    disconnect() {}
  };

  return {
    bodyEl,
    makeNode,
    triggerMutation(records) { if (moCallback) moCallback(records); }
  };
}

// Test card element recycling: blocked -> allowed -> blocked
const env = createMiniDomEnv('/');
E.resetForTests();
E.start({
  settings: { enabled: true, hideShorts: true, dryRun: false, onlyShow: false },
  classify: defaultClf.classify,
  matchShelfHeader: defaultClf.matchShelfHeader
});

const card = env.makeNode('ytd-rich-item-renderer');
const link = env.makeNode('a', '', { href: '/watch?v=bad1' });
const title = env.makeNode('span', 'Reborn Demon King Manhwa Recap', { id: 'video-title' });
const ch = env.makeNode('a', 'Recap Channel', { href: '/@recap' });
const chWrap = env.makeNode('ytd-channel-name');
chWrap.appendChild(ch);
card.appendChild(link);
card.appendChild(title);
card.appendChild(chWrap);
env.bodyEl.appendChild(card);

env.triggerMutation([{ type: 'childList', target: env.bodyEl, addedNodes: [card] }]);
assert.strictEqual(card.getAttribute('data-pfg'), 'hide', 'Initial blocked card must be hidden synchronously');

// Recycle the SAME card element to a productive Linux video
link.setAttribute('href', '/watch?v=good1');
title.textContent = 'Linux Kernel Debugging Tutorial';
ch.textContent = 'Engineering Digest';
env.triggerMutation([{ type: 'attributes', target: link }]);
assert.strictEqual(card.getAttribute('data-pfg'), 'show', 'Recycled element must switch to show');

// Recycle back to a blocked Bollywood movie
link.setAttribute('href', '/watch?v=bad2');
title.textContent = 'Superhit Bollywood Full Movie';
ch.textContent = 'Big Screen Entertainment';
env.triggerMutation([{ type: 'attributes', target: link }]);
assert.strictEqual(card.getAttribute('data-pfg'), 'hide', 'Recycled element back to blocked must hide');

// Sweep must find 0 fixes because MutationObserver handled everything pre-paint
E.sweep();
assert.strictEqual(E.stats.sweepFixes, 0, 'sweepFixes must stay 0');

// Channel-page hydration test: card without per-card channel element completes immediately
E.resetForTests();
const chEnv = createMiniDomEnv('/@3blue1brown/videos');
E.start({
  settings: { enabled: true, hideShorts: true, dryRun: false, onlyShow: false },
  classify: defaultClf.classify,
  matchShelfHeader: defaultClf.matchShelfHeader
});
const chCard = chEnv.makeNode('ytd-rich-item-renderer');
chCard.appendChild(chEnv.makeNode('a', '', { href: '/watch?v=j2OwxOGwadU' }));
chCard.appendChild(chEnv.makeNode('h3', 'This solution defies expectations'));
chEnv.bodyEl.appendChild(chCard);
chEnv.triggerMutation([{ type: 'childList', target: chEnv.bodyEl, addedNodes: [chCard] }]);
assert.strictEqual(chCard.getAttribute('data-pfg'), 'show', 'Channel page card without channel elem should not hang pending');

E.resetForTests();
delete global.document;
delete global.location;
delete global.MutationObserver;

// --- 10,000-card end-to-end throughput benchmark ---
const N = 10000;
const sampleCards = [
  { title: 'Linux Full Course in Hindi | DevOps + Notes', channel: 'CodeWithHarry', description: 'complete linux course' },
  { title: 'Five Demon Kings Manhwa Recap in Hindi', channel: 'NightBlade Manhwa', description: 'chapter 1-40' },
  { title: 'Superhit Bollywood Full Movie HD', channel: 'Big Screen Entertainment', description: 'watch full movie' },
  { title: 'GTA 5 Live Funny Gameplay', channel: 'Gaming Hub', description: 'funny gaming' },
  { title: 'Neutral Tech Discussion Weekly #12', channel: 'Tech Talk', description: 'software release notes' }
];
const benchCards = new Array(N);
for (let i = 0; i < N; i++) {
  const s = sampleCards[i % sampleCards.length];
  benchCards[i] = { title: s.title + ' #' + i, channel: s.channel, description: s.description };
}
for (let i = 0; i < 200; i++) defaultClf.classify(benchCards[i]);
const t0 = performance.now();
let hiddenCount = 0;
for (let i = 0; i < N; i++) {
  if (defaultClf.classify(benchCards[i]).hide) hiddenCount++;
}
const totalMs = performance.now() - t0;
const perCardMs = totalMs / N;
assert.strictEqual(hiddenCount, 6000);
assert.ok(perCardMs < 0.1, `Expected < 0.1 ms/card, got ${perCardMs.toFixed(5)} ms/card`);

console.log(`PASS: matcher-and-engine (${unwanted.length} blocked, ${productive.length} kept, 10k bench: ${perCardMs.toFixed(5)} ms/card)`);
