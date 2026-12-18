/* Manifest V3 allowlist & least-privilege verification test. */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));

assert.strictEqual(manifest.manifest_version, 3, 'Must be Manifest V3');
assert.deepStrictEqual(manifest.permissions, ['storage'], 'Only storage permission is allowed');
assert.strictEqual(manifest.host_permissions, undefined, 'host_permissions must not be present');
assert.strictEqual(manifest.externally_connectable, undefined, 'externally_connectable must be absent');
assert.strictEqual(manifest.web_accessible_resources, undefined, 'web_accessible_resources must be absent');

assert.ok(Array.isArray(manifest.content_scripts) && manifest.content_scripts.length === 1);
const cs = manifest.content_scripts[0];
assert.deepStrictEqual(
  cs.matches,
  ['https://www.youtube.com/*', 'https://m.youtube.com/*'],
  'Content scripts must be strictly scoped to YouTube HTTPS origins'
);
assert.strictEqual(cs.all_frames, false, 'Content scripts must not run in subframes');

const csp = manifest.content_security_policy && manifest.content_security_policy.extension_pages;
assert.strictEqual(
  csp,
  "script-src 'self'; object-src 'self'",
  'CSP must strictly allow self only without unsafe-eval or wasm-unsafe-eval'
);

const gecko = manifest.browser_specific_settings && manifest.browser_specific_settings.gecko;
assert.ok(gecko && gecko.data_collection_permissions, 'Firefox AMO data_collection_permissions required');
assert.deepStrictEqual(gecko.data_collection_permissions.required, ['none']);

const referencedFiles = [
  ...cs.js,
  ...cs.css,
  manifest.action.default_popup,
  manifest.background.service_worker,
  ...Object.values(manifest.icons)
];
for (const rel of referencedFiles) {
  assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing referenced manifest file: ${rel}`);
}

console.log('PASS: manifest-lint');
