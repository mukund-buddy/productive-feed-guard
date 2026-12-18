#!/usr/bin/env node
/* Reproducible release packager (creates dist/*.zip and dist/SHA256SUMS.txt). */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));

const FILES = [
  'manifest.json',
  'config.js',
  'matcher.js',
  'engine.js',
  'content.js',
  'content.css',
  'background.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'LICENSE',
  'PRIVACY.md',
  'SECURITY.md',
  'icons/icon16.png',
  'icons/icon48.png',
  'icons/icon128.png'
];

fs.mkdirSync(DIST, { recursive: true });
const zipName = `productive-feed-guard-${manifest.version}.zip`;
const zipPath = path.join(DIST, zipName);

const pyScript = `
import sys, zipfile
out_zip, root = sys.argv[1], sys.argv[2]
files = sys.argv[3:]
with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for rel in sorted(files):
        info = zipfile.ZipInfo(rel, date_time=(2026, 1, 1, 0, 0, 0))
        info.external_attr = 0o644 << 16
        with open(root + "/" + rel, "rb") as f:
            zf.writestr(info, f.read())
`;

execFileSync('python3', ['-c', pyScript, zipPath, ROOT, ...FILES], { stdio: 'inherit' });

const hash = crypto.createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');
const sumLine = `${hash}  ${zipName}\n`;
fs.writeFileSync(path.join(DIST, 'SHA256SUMS.txt'), sumLine, 'utf8');
console.log(sumLine.trim());
