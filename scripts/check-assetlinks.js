#!/usr/bin/env node
// Validates public/.well-known/assetlinks.json (the Digital Asset Links file an
// Android Trusted Web Activity checks before it will hide the browser address bar).
//
// A mistake here fails SILENTLY: the app installs and opens, but with a Chrome
// address bar on top. So check the file before deploying it.
//
// Usage: node scripts/check-assetlinks.js [path]
//   default path: public/.well-known/assetlinks.json
// Exit 0 = valid, 1 = invalid or missing.

const fs = require('fs');
const path = require('path');

const file = process.argv[2] || path.join(__dirname, '..', 'public', '.well-known', 'assetlinks.json');
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;   // SHA-256, uppercase, colon-separated
const PACKAGE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

const errors = [];
let statements;
try {
  statements = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch (e) {
  console.error(`✖ ${file}: ${e.code === 'ENOENT' ? 'file not found' : 'not valid JSON — ' + e.message}`);
  process.exit(1);
}

if (!Array.isArray(statements) || statements.length === 0) {
  errors.push('must be a non-empty JSON array of statements');
} else {
  statements.forEach((s, i) => {
    const at = `statement ${i + 1}`;
    if (!Array.isArray(s.relation) || !s.relation.includes('delegate_permission/common.handle_all_urls')) {
      errors.push(`${at}: relation must include "delegate_permission/common.handle_all_urls"`);
    }
    const t = s.target || {};
    if (t.namespace !== 'android_app') errors.push(`${at}: target.namespace must be "android_app"`);
    if (!PACKAGE.test(t.package_name || '')) errors.push(`${at}: target.package_name "${t.package_name}" is not a valid package name`);
    if (!Array.isArray(t.sha256_cert_fingerprints) || t.sha256_cert_fingerprints.length === 0) {
      errors.push(`${at}: target.sha256_cert_fingerprints must be a non-empty array`);
    } else {
      t.sha256_cert_fingerprints.forEach((f) => {
        if (!FINGERPRINT.test(f)) {
          errors.push(`${at}: fingerprint "${f}" must be 32 uppercase hex bytes separated by colons (AA:BB:…)`);
        }
      });
    }
  });
}

if (errors.length) {
  console.error(`✖ ${file}`);
  errors.forEach((e) => console.error('  - ' + e));
  process.exit(1);
}
console.log(`✔ ${file}: ${statements.length} statement(s), ${statements.map((s) => s.target.package_name).join(', ')}`);
