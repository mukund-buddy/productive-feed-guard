/* Static scan ensuring zero network APIs or unsafe code/HTML sinks in shipped extension files. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

const SHIPPED_FILES = [
  'manifest.json',
  'config.js',
  'matcher.js',
  'engine.js',
  'content.js',
  'content.css',
  'background.js',
  'popup.html',
  'popup.css',
  'popup.js'
];

const FORBIDDEN = [
  { name: 'fetch', re: /\bfetch\s*\(/ },
  { name: 'XMLHttpRequest', re: /\bXMLHttpRequest\b/ },
  { name: 'WebSocket', re: /\bWebSocket\b/ },
  { name: 'sendBeacon', re: /\bsendBeacon\b/ },
  { name: 'importScripts', re: /\bimportScripts\b/ },
  { name: 'eval', re: /\beval\b/ },
  { name: 'new Function', re: /\bnew\s+Function\b/ },
  { name: 'innerHTML', re: /\binnerHTML\b/ },
  { name: 'outerHTML', re: /\bouterHTML\b/ },
  { name: 'insertAdjacentHTML', re: /\binsertAdjacentHTML\b/ },
  { name: 'document.write', re: /\bdocument\.write\b/ }
];

const violations = [];
for (const rel of SHIPPED_FILES) {
  const full = path.join(ROOT, rel);
  const src = fs.readFileSync(full, 'utf8');
  for (const rule of FORBIDDEN) {
    if (rule.re.test(src)) {
      violations.push(`${rel}: forbidden pattern ${rule.name}`);
    }
  }
}

assert.deepStrictEqual(violations, [], `Static scan violations:\n${violations.join('\n')}`);
console.log(`PASS: static-scan (${SHIPPED_FILES.length} shipped files clean)`);
