// scripts/serve-mocked.js
//
// Tiny static server for the mocked browser suite (playwright.mocked.config.js):
// serves ./build with an SPA fallback to index.html. No dependencies.
//   node scripts/serve-mocked.js [port]     (default 4173)

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'build');
const PORT = Number(process.argv[2] || process.env.PORT || 4173);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  // pdf.js 4 ships its worker as .mjs; browsers refuse a module worker served as application/octet-stream.
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.txt': 'text/plain', '.map': 'application/json',
};

http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(ROOT, path.normalize(urlPath));
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
  if (!isFile(file)) {
    // A missing asset (has an extension) is a real 404; anything else is an SPA route.
    if (path.extname(urlPath)) { res.writeHead(404); res.end('Not found'); return; }
    file = path.join(ROOT, 'index.html');
  }
  res.writeHead(200, {
    'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`mocked-suite server: http://127.0.0.1:${PORT}`));
