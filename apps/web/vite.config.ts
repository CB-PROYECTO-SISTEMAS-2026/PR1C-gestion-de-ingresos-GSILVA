import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/**
 * La detección de rostro corre 100 % en el navegador (MediaPipe Tasks Vision). Sus binarios WASM se copian
 * desde node_modules a /public/face/wasm para servirlos desde el propio dominio, sin CDN ni envío de la foto.
 */
function faceDetectorAssets(): Plugin {
  return {
    name: 'qpass-face-detector-assets',
    buildStart() {
      const require = createRequire(import.meta.url);
      const source = join(dirname(require.resolve('@mediapipe/tasks-vision')), 'wasm');
      const target = join(process.cwd(), 'public', 'face', 'wasm');
      mkdirSync(target, { recursive: true });
      for (const file of readdirSync(source)) if (!existsSync(join(target, file))) copyFileSync(join(source, file), join(target, file));
    },
  };
}

export default defineConfig({
  plugins: [react(), faceDetectorAssets()],
  server: { port: 5173, strictPort: true, proxy: { '/api': { target: `http://127.0.0.1:${process.env.API_PORT || 3000}`, changeOrigin: true } } },
  preview: { port: 4173 },
  build: { chunkSizeWarningLimit: 900 },
  test: { environment: 'jsdom' },
});
