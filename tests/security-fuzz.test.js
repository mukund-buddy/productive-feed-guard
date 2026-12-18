/* Security fuzzing, prototype-pollution, XSS rendering, messaging & hostile-card DoS tests. */
'use strict';

const assert = require('assert');
const C = require('../config.js');
const M = require('../matcher.js');
const { createPopupController } = require('../popup.js');

// 1. Config fuzz: __proto__ / constructor payloads (must not pollute Object.prototype)
const protoPayload = '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted2":true}},"enabled":true,"customKeywords":["  Test\\u200BWord  ","TESTWORD","\\u202Eevil"],"unknownKey":"dropme"}';
const cleanProto = C.sanitizeConfig(protoPayload);
assert.strictEqual(({}).polluted, undefined, 'Object.prototype must not be polluted');
assert.strictEqual(({}).polluted2, undefined, 'Object.prototype must not be polluted via constructor');
assert.strictEqual(cleanProto.unknownKey, undefined, 'Unknown keys must be dropped');
assert.deepStrictEqual(cleanProto.customKeywords, ['testword', 'evil']);

// 2. 10 MB JSON payload rejected immediately
const hugeJson = '{"customKeywords":["' + 'a'.repeat(10 * 1024 * 1024) + '"]}';
assert.throws(() => C.sanitizeConfig(hugeJson), /exceeds maximum allowed size/);

// 3. Deep nesting / non-object roots
assert.throws(() => C.sanitizeConfig('null'), /plain JSON object/);
assert.throws(() => C.sanitizeConfig('[1,2,3]'), /plain JSON object/);
let deep = { enabled: false };
for (let i = 0; i < 400; i++) deep = { nested: deep };
const cleanDeep = C.sanitizeConfig(deep);
assert.strictEqual(cleanDeep.nested, undefined);
assert.strictEqual(cleanDeep.enabled, true);

// 4. Non-string list items & 1e6-item arrays capped safely
const millionArr = new Array(1000000);
for (let i = 0; i < 1000000; i++) {
  millionArr[i] = i % 2 === 0 ? `kw-${i}` : 12345;
}
const tStart = performance.now();
const cleanBig = C.sanitizeConfig({
  enabled: 'not-a-bool',
  customKeywords: millionArr,
  customChannels: [null, undefined, {}, [], true, '  Valid Channel  ']
});
const bigElapsed = performance.now() - tStart;
assert.strictEqual(cleanBig.enabled, true, 'Non-boolean falls back to default');
assert.strictEqual(cleanBig.customKeywords.length, C.LIMITS.maxItems);
assert.deepStrictEqual(cleanBig.customChannels, ['valid channel']);
assert.ok(bigElapsed < 50, `Expected fast cap on 1e6 array, took ${bigElapsed.toFixed(2)} ms`);

// 5. Emoji, zero-width, RTL-override, NFKC & regex metacharacters
const tricky = C.sanitizeConfig({
  customKeywords: [
    '𝙎𝙮𝙧𝙪𝙭𝟬𝟵\u200B\u200E\u202E',
    '(.*)*[a-z]+\\1^$?+',
    '🔥\uFEFFgaming\u2060',
    'a'.repeat(300)
  ]
});
assert.strictEqual(tricky.customKeywords[0], 'syrux09');
assert.strictEqual(tricky.customKeywords[1], '(.*)*[a-z]+\\1^$?+');
assert.strictEqual(tricky.customKeywords[2], '🔥gaming');
assert.strictEqual(tricky.customKeywords[3].length, C.LIMITS.maxLen);

// Ensure regex metacharacters in user keywords behave strictly as literals (no ReDoS / unintended match)
const clfMeta = M.createClassifier(tricky);
assert.strictEqual(clfMeta.classify({ title: 'abcdef', channel: 'clean', description: '' }).hide, false);
assert.strictEqual(clfMeta.classify({ title: 'contains (.*)*[a-z]+\\1^$?+ literally', channel: 'clean', description: '' }).hide, true);

// 6. XSS test: channel named <img src=x onerror=alert(1)> must render strictly as inert text in popup
function createMockDom() {
  const byId = new Map();
  function makeEl(tag) {
    let textVal = '';
    const attrs = new Map();
    const el = {
      tagName: String(tag).toUpperCase(),
      className: '',
      children: [],
      listeners: {},
      checked: false,
      value: '',
      title: '',
      classList: {
        set: new Set(),
        toggle(cls, force) {
          if (force) this.set.add(cls);
          else this.set.delete(cls);
        }
      },
      set textContent(v) { textVal = String(v); },
      get textContent() { return textVal; },
      set innerHTML(_) { throw new Error('FORBIDDEN: innerHTML was written!'); },
      get innerHTML() { return ''; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) || null; },
      appendChild(c) { this.children.push(c); return c; },
      replaceChildren(...nodes) { this.children = nodes; },
      addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      remove() {}
    };
    return el;
  }
  const ids = [
    'enabled', 'hideShorts', 'stories', 'moviesSongs', 'random', 'onlyShow', 'dryRun',
    'statusPill', 'saveMsg', 'importStatus', 'quickRow', 'presetRow',
    'chips-focusKeywords', 'chips-customKeywords', 'chips-customChannels', 'chips-allowedChannels',
    'input-focusKeywords', 'input-customKeywords', 'input-customChannels', 'input-allowedChannels',
    'hiddenList', 'hiddenLogCount', 'hiddenCount', 'statLabel', 'scanInfo',
    'exportBtn', 'importBtn', 'importFile', 'resetBtn'
  ];
  for (const id of ids) byId.set(id, makeEl('div'));
  return {
    byId,
    createElement: (tag) => makeEl(tag),
    getElementById: (id) => byId.get(id) || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    body: makeEl('body')
  };
}

const xssChannel = '<img src=x onerror=alert(1)>';
const xssTitle = '<script>alert("xss")</script><b>Evil</b>';
const mockDoc = createMockDom();
const ctrl = createPopupController(mockDoc, null, null);
ctrl.setSettingsForTest({ customChannels: [xssChannel] });

const chContainer = mockDoc.byId.get('chips-customChannels');
assert.strictEqual(chContainer.children.length, 1);
const chipTextNode = chContainer.children[0].children[0];
assert.strictEqual(chipTextNode.textContent, xssChannel);

ctrl.renderHiddenItems([{
  key: '/watch?v=1',
  title: xssTitle,
  channel: xssChannel,
  label: 'Blocked channel',
  detail: 'Matched ' + xssChannel
}]);
const hiddenContainer = mockDoc.byId.get('hiddenList');
const renderedItem = hiddenContainer.children[0];
assert.strictEqual(renderedItem.children[0].textContent, xssTitle);
assert.strictEqual(renderedItem.children[1].children[0].textContent, xssChannel);
// Verify no <img> or <script> element nodes exist anywhere in created DOM
function assertNoHtmlTags(node) {
  assert.notStrictEqual(node.tagName, 'IMG');
  assert.notStrictEqual(node.tagName, 'SCRIPT');
  for (const c of node.children || []) assertNoHtmlTags(c);
}
assertNoHtmlTags(chContainer);
assertNoHtmlTags(hiddenContainer);

// 7. Hostile-card benchmark: 100 KB title + 100 KB description must stay well under budget
const hostileClf = M.createClassifier({
  enabled: true,
  stories: true,
  moviesSongs: true,
  random: true,
  customKeywords: ['a'.repeat(50) + 'b', 'spoiler']
});
const hostileTitle = '\u200B'.repeat(5000) + 'x'.repeat(95000) + ' manhwa';
const hostileDesc = 'a'.repeat(100000);
const tHostile0 = performance.now();
for (let i = 0; i < 100; i++) {
  hostileClf.classify({ title: hostileTitle, channel: 'normal', description: hostileDesc });
}
const hostilePerCardMs = (performance.now() - tHostile0) / 100;
assert.ok(hostilePerCardMs < 1.0, `Hostile card took ${hostilePerCardMs.toFixed(3)} ms/card`);

// 8. Background messaging sender validation test
let badgeCalled = false;
let msgListener = null;
global.chrome = {
  runtime: {
    id: 'my-ext-id',
    onMessage: { addListener(fn) { msgListener = fn; } }
  },
  action: {
    setBadgeText() { badgeCalled = true; return Promise.resolve(); },
    setBadgeBackgroundColor() { return Promise.resolve(); }
  }
};
require('../background.js');
assert.ok(typeof msgListener === 'function');
// Untrusted sender ID -> ignored
msgListener({ type: 'pfg:badge', count: 5, enabled: true }, { id: 'evil-ext', url: 'https://www.youtube.com/', tab: { id: 1 } });
assert.strictEqual(badgeCalled, false);
// Untrusted origin -> ignored
msgListener({ type: 'pfg:badge', count: 5, enabled: true }, { id: 'my-ext-id', url: 'https://evil.example/', tab: { id: 1 } });
assert.strictEqual(badgeCalled, false);
// Trusted sender -> accepted
msgListener({ type: 'pfg:badge', count: 5, enabled: true }, { id: 'my-ext-id', url: 'https://www.youtube.com/watch?v=1', tab: { id: 1 } });
assert.strictEqual(badgeCalled, true);
delete global.chrome;

console.log(`PASS: security-fuzz (hostile 100KB card: ${hostilePerCardMs.toFixed(4)} ms/card)`);
