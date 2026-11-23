// scripts/ensure-build.js
//
// Makes sure ./build exists and is newer than every file in src/ + public/,
// building it with `vite build` otherwise. Used by
// `npm run test:e2e:mocked`. The build is made WITHOUT REACT_APP_API_URL so the
// app talks to its default API origin, which the mocked suite intercepts.
// Set MOCKED_REBUILD=1 to force a rebuild. build/ is gitignored.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const INDEX = path.join(ROOT, 'build', 'index.html');

function newest(dir) {
  let max = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    max = Math.max(max, e.isDirectory() ? newest(p) : fs.statSync(p).mtimeMs);
  }
  return max;
}

const built = fs.existsSync(INDEX) ? fs.statSync(INDEX).mtimeMs : 0;
const stale = !built
  || process.env.MOCKED_REBUILD === '1'
  || newest(path.join(ROOT, 'src')) > built
  || newest(path.join(ROOT, 'public')) > built
  || ['index.html', 'vite.config.mjs'].some((f) => fs.statSync(path.join(ROOT, f)).mtimeMs > built);

if (!stale) { console.log('ensure-build: build/ is up to date'); process.exit(0); }

console.log('ensure-build: building the app (vite build)...');
const env = { ...process.env, CI: 'true' };
delete env.REACT_APP_API_URL;
const r = spawnSync('npx', ['vite', 'build'], { cwd: ROOT, env, stdio: 'inherit' });
process.exit(r.status ?? 1);
