import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';

/**
 * Serves the OCR engine used to read receipt totals (tesseract.js) from the
 * app itself, under /tesseract/, instead of letting it download its files
 * from a public CDN at runtime: same versions as package.json, and nothing
 * leaves for a third party when someone reads a receipt.
 */
function tesseractAssets(): Plugin {
  const require = createRequire(import.meta.url);
  const tesseractDir = path.dirname(require.resolve('tesseract.js/package.json'));
  const coreDir = path.dirname(createRequire(path.join(tesseractDir, 'package.json')).resolve('tesseract.js-core/package.json'));
  const langDir = path.dirname(require.resolve('@tesseract.js-data/ita/package.json'));
  // Only the LSTM builds: the worker asks for those because we load it with OEM.LSTM_ONLY
  const files: Record<string, string> = {
    'tesseract/worker.min.js': path.join(tesseractDir, 'dist/worker.min.js'),
    'tesseract/core/tesseract-core-lstm.wasm.js': path.join(coreDir, 'tesseract-core-lstm.wasm.js'),
    'tesseract/core/tesseract-core-simd-lstm.wasm.js': path.join(coreDir, 'tesseract-core-simd-lstm.wasm.js'),
    'tesseract/core/tesseract-core-relaxedsimd-lstm.wasm.js': path.join(coreDir, 'tesseract-core-relaxedsimd-lstm.wasm.js'),
    'tesseract/lang/ita.traineddata.gz': path.join(langDir, '4.0.0_best_int/ita.traineddata.gz'),
  };
  return {
    name: 'tesseract-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const source = files[(req.url ?? '').split('?')[0].replace(/^\//, '')];
        if (!source) return next();
        res.setHeader('Content-Type', source.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        fs.createReadStream(source).pipe(res);
      });
    },
    generateBundle() {
      for (const [fileName, source] of Object.entries(files)) {
        this.emitFile({ type: 'asset', fileName, source: fs.readFileSync(source) });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tesseractAssets()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
      '/auth': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
});
