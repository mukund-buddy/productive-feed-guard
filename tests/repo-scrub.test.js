/* Repo-scrub test wrapper. */
'use strict';

const assert = require('assert');
const { runScrub } = require('../scripts/repo-scrub.js');

const findings = runScrub();
assert.deepStrictEqual(findings, [], `Personal data or secret found:\n${findings.join('\n')}`);
console.log('PASS: repo-scrub test');
