#!/usr/bin/env node
// Fails when `npm audit` reports a high/critical advisory in a package that ships to users.
//
// Keeps only advisories in packages reachable from a direct dependency that ships to users (axios, dompurify,
// pdfjs-dist, react, ...), at the chosen level. While the app was on Create React App, react-scripts sat in
// `dependencies` with ~55 build-tool findings that never reach the browser, so BUILD_TOOLS excluded it. The app is
// on Vite now, with all build tooling in devDependencies, so the list is empty. If a build tool is ever added to
// `dependencies` again, name it in BUILD_TOOLS rather than weakening the level.
//
//   node scripts/audit-runtime.js          # fail on high + critical
//   AUDIT_LEVEL=moderate node scripts/audit-runtime.js
//   AUDIT_REPORT=audit-report.json node scripts/audit-runtime.js   # also write the evidence file (CI archives it)
const fs = require('fs');
const { execFileSync } = require('child_process');
const semver = require('semver'); // a transitive dependency, present after npm ci

const BUILD_TOOLS = [];
const RANK = { low: 1, moderate: 2, high: 3, critical: 4 };
const level = RANK[process.env.AUDIT_LEVEL || 'high'];
if (!level) { console.error('AUDIT_LEVEL must be low, moderate, high or critical'); process.exit(2); }

// npm exits non-zero when it finds anything (and for ls problems); the JSON on stdout is what we want.
const json = (args) => {
  try { return JSON.parse(execFileSync('npm', args, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] })); }
  catch (e) { if (e.stdout) return JSON.parse(e.stdout); throw e; }
};

const audit = json(['audit', '--json']);
if (audit.error) { console.error('npm audit failed:', audit.error.summary || audit.error.code); process.exit(2); }
const tree = json(['ls', '--all', '--omit=dev', '--json', '--package-lock-only']);

// Every name@version reachable from a direct dependency that is not a build tool. Versions matter: form-data
// 4.x ships (via axios) while the vulnerable 3.x only exists under jsdom, under a build tool (when there was one).
const shipped = new Map();
const seen = new Set();
const walk = (deps) => {
  for (const [name, node] of Object.entries(deps || {})) {
    const key = `${name}@${node.version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!shipped.has(name)) shipped.set(name, new Set());
    shipped.get(name).add(node.version);
    walk(node.dependencies);
  }
};
walk(Object.fromEntries(Object.entries(tree.dependencies || {}).filter(([n]) => !BUILD_TOOLS.includes(n))));

const affected = (v) => [...(shipped.get(v.name) || [])].some((ver) => semver.satisfies(ver, v.range, { includePrerelease: true }));
const hits = Object.values(audit.vulnerabilities || {}).filter((v) => RANK[v.severity] >= level && affected(v));

const counts = audit.metadata ? audit.metadata.vulnerabilities.total : '?';
console.log(`npm audit: ${counts} total findings; ${hits.length} at ${process.env.AUDIT_LEVEL || 'high'}+ in shipped packages.`);
for (const v of hits) {
  const why = v.via.map((x) => (typeof x === 'string' ? `via ${x}` : x.title)).slice(0, 2).join('; ');
  console.log(`  ${v.severity.padEnd(8)} ${v.name} (${v.range}) — ${why}${v.fixAvailable ? '' : ' (no fix available)'}`);
}
// Evidence file: what was audited, when, and the full `npm audit` output, written whether or not the gate passes
// so every run (including the nightly one) leaves a record.
if (process.env.AUDIT_REPORT) {
  fs.writeFileSync(process.env.AUDIT_REPORT, JSON.stringify({
    generatedAt: new Date().toISOString(),
    commit: process.env.GITHUB_SHA || null,
    level: process.env.AUDIT_LEVEL || 'high',
    passed: hits.length === 0,
    totalFindings: audit.metadata ? audit.metadata.vulnerabilities : null,
    shippedHits: hits.map((v) => ({ name: v.name, severity: v.severity, range: v.range })),
    audit,
  }, null, 2));
  console.log(`audit report written to ${process.env.AUDIT_REPORT}`);
}
process.exit(hits.length ? 1 : 0);
