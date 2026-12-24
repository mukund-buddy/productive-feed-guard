#!/usr/bin/env node
/*
 * Repo personal-data & secret scanner.
 * Scans working tree (and git history when .git is present) for emails,
 * local paths, secrets/tokens, and private workflow notes.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

const IGNORE_DIRS = new Set(['.git', 'node_modules', 'dist']);

// Generic placeholder identifiers explicitly allowed in docs/manifests.
const ALLOWLIST_PATTERNS = [
  /productive-feed-guard@example\.org/g,
  /productive-feed-guard@mukund-buddy\.github\.io/g,
  /security@example\.org/g,
  /noreply@github\.com/g,
  /support@github\.com/g,
  /\b(?:\d+\+)?[A-Za-z0-9._+\[\]-]+@users\.noreply\.github\.com\b/g
];

const RULES = [
  { name: 'Private key block', re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { name: 'GitHub token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/ },
  { name: 'GitHub fine-grained PAT', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { name: 'AWS Access Key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Google API Key', re: /\bAIza[0-9A-Za-z\-_]{35}\b/ },
  { name: 'Local Linux home path', re: /\/home\/[a-zA-Z0-9._-]+\// },
  { name: 'Local macOS Users path', re: /\/Users\/[a-zA-Z0-9._-]+\// },
  { name: 'Local Windows Users path', re: /[A-Za-z]:\\Users\\[a-zA-Z0-9._-]+\\/ },
  { name: 'Private temp audit path', re: /\/tmp\/opencode\b/ },
  { name: 'Private workflow reference', re: /yt-resecure|youtube-feed-audit/i },
  { name: 'Email address', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/ }
];

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function scanText(label, content, findings) {
  let scrubbed = content;
  for (const allow of ALLOWLIST_PATTERNS) {
    scrubbed = scrubbed.replace(allow, '');
  }
  const lines = scrubbed.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    for (const rule of RULES) {
      if (rule.re.test(line)) {
        findings.push(`${label}:${idx + 1} [${rule.name}]`);
      }
    }
  }
}

function runScrub() {
  const findings = [];
  const files = walkFiles(ROOT);
  for (const full of files) {
    const rel = path.relative(ROOT, full);
    if (rel === 'scripts/repo-scrub.js') continue;
    if (/\.(png|jpg|jpeg|webp|ico|woff2?|wasm)$/i.test(rel)) continue;
    const content = fs.readFileSync(full, 'utf8');
    scanText(rel, content, findings);
  }

  // Also scan git history if this is a git repository.
  // Exclude this scanner from history diffs because its own rule literals
  // intentionally contain the patterns it searches for.
  if (fs.existsSync(path.join(ROOT, '.git'))) {
    try {
      const logOut = execFileSync(
        'git',
        ['log', '-p', '--all', '--', '.', ':(exclude)scripts/repo-scrub.js'],
        { cwd: ROOT, maxBuffer: 20 * 1024 * 1024, encoding: 'utf8' }
      );
      scanText('git-history', logOut, findings);
    } catch (_) {
      // Repo may have zero commits yet.
    }
  }

  return findings;
}

if (require.main === module) {
  const findings = runScrub();
  if (findings.length > 0) {
    console.error('REPO SCRUB FAILED:\n' + findings.join('\n'));
    process.exit(1);
  }
  console.log('PASS: repo-scrub (zero secrets or personal data found)');
}

module.exports = { runScrub };
