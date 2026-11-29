// Vite config for Volcano Scope.
//
// The terrain data (mountains.json + one base64 .txt height grid per volcano) is produced by the Python pipeline
// (pipeline/12_visuals.py) into visuals/. The `terrainData` plugin serves those files in dev and copies them next to
// the page on build, so dist/ is a complete, self-contained site: index.html (JS + CSS inlined) + the data files.
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';

const DATA_DIR = path.resolve(import.meta.dirname, 'visuals');
const isDataFile = (name: string) => name === 'mountains.json' || /^[a-z0-9_-]+\.txt$/i.test(name);

function terrainData(): Plugin {
  return {
    name: 'volcano-scope:terrain-data',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, '');
        const file = path.join(DATA_DIR, name);
        if (!isDataFile(name) || !fs.existsSync(file)) return next();
        res.setHeader('Content-Type', name.endsWith('.json') ? 'application/json' : 'text/plain');
        fs.createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      if (!fs.existsSync(path.join(DATA_DIR, 'mountains.json'))) {
        this.warn(
          'visuals/mountains.json is missing: run pipeline/12_visuals.py (see README). dist/ has no terrain.',
        );
        return;
      }
      for (const name of fs.readdirSync(DATA_DIR).filter(isDataFile)) {
        this.emitFile({ type: 'asset', fileName: name, source: fs.readFileSync(path.join(DATA_DIR, name)) });
      }
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [terrainData(), viteSingleFile({ removeViteModuleLoader: true })],
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    // the published page stays readable (the user asked for unminified output)
    minify: false,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
