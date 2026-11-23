import { defineConfig, transformWithOxc } from 'vite';
import react from '@vitejs/plugin-react';

// Replaces Create React App (react-scripts). Decisions are in the migration plan:
//  - REACT_APP_* names are kept (envPrefix), so Vercel, vercel-build.sh and .env are unchanged. Never set
//    envPrefix to '': it would expose every environment variable to the browser.
//  - Output stays in build/ with /static/... file names, so vercel.json, public/sw.js and the e2e scripts
//    that assume those paths keep working.
//  - JSX lives in .js files as well as .jsx. Vite 8 picks the parser from the file extension, so this plugin
//    compiles src/**/*.js as JSX up front instead of renaming ~46 files (which would conflict with every open branch).
const jsxInJs = {
  name: 'previu:jsx-in-js',
  enforce: 'pre',
  async transform(code, id) {
    if (!/\/src\/.*\.js$/.test(id.split('?')[0])) return null;
    const out = await transformWithOxc(code, id.split('?')[0].replace(/\.js$/, '.jsx'), { jsx: { runtime: 'automatic' } });
    return { code: out.code, map: out.map };
  },
};

// Writes build/version.json naming the entry script, which src/utils/versionCheck.js polls to tell an open tab
// that a newer build is live. Replaces CRA's asset-manifest.json.
const versionFile = {
  name: 'previu:version-file',
  generateBundle(_options, bundle) {
    const entry = Object.values(bundle).find((c) => c.type === 'chunk' && c.isEntry);
    if (entry) this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ entry: entry.fileName }) });
  },
};

export default defineConfig({
  plugins: [jsxInJs, react(), versionFile],
  envPrefix: 'REACT_APP_',
  server: { port: 3000, strictPort: true }, // Google OAuth's authorised origin is http://localhost:3000
  build: {
    outDir: 'build',
    sourcemap: false,
    chunkSizeWarningLimit: 2000, // one app bundle, as under CRA; splitting it is separate work
    rollupOptions: {
      output: {
        entryFileNames: 'static/js/[name].[hash].js',
        chunkFileNames: 'static/js/[name].[hash].js',
        assetFileNames: (info) => (/\.css$/.test(info.names?.[0] || '') ? 'static/css/[name].[hash][extname]' : 'static/media/[name].[hash][extname]'),
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.{js,jsx}'],
  },
});
