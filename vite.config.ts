import { cpSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Serves pdfjs-dist standard_fonts locally in dev and copies them into dist/
 * on build so PDF.js renders standard fonts with zero console warnings and
 * zero external network requests.
 */
function localPdfJsStandardFontsPlugin(): Plugin {
  const srcDir = resolve(process.cwd(), 'node_modules/pdfjs-dist/standard_fonts');

  return {
    name: 'local-pdfjs-standard-fonts',
    configureServer(server) {
      server.middlewares.use(`${appBase}standard_fonts`, (req, res, next) => {
        if (!req.url || !existsSync(srcDir)) return next();
        const safeName = req.url.replace(/^\/+/, '').split('?')[0] ?? '';
        if (safeName.includes('..')) return next();
        const filePath = resolve(srcDir, safeName);
        if (!existsSync(filePath)) return next();
        res.setHeader('Content-Type', 'application/octet-stream');
        res.end(readFileSync(filePath));
      });
    },
    closeBundle() {
      const destDir = resolve(process.cwd(), 'dist/standard_fonts');
      if (existsSync(srcDir)) {
        cpSync(srcDir, destDir, { recursive: true });
      }
    },
  };
}

const rawBase = process.env.VITE_BASE_PATH || '/';
const appBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

export default defineConfig({
  base: appBase,
  plugins: [
    react(),
    localPdfJsStandardFontsPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'icon.svg',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/apple-touch-icon-180.png',
        'samples/on-attentive-reading.pdf',
      ],
      manifest: {
        id: appBase,
        scope: appBase,
        start_url: appBase,
        name: 'LineFocus PDF Reader',
        short_name: 'LineFocus',
        description: 'Local-only, open-source line-focus reader for single-column PDFs.',
        theme_color: '#eeece6',
        background_color: '#eeece6',
        display: 'standalone',
        file_handlers: [
          {
            action: appBase,
            accept: {
              'application/pdf': ['.pdf'],
            },
          },
        ],
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2,pdf,pfb}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: `${appBase}index.html`,
      },
    }),
  ],
  build: {
    target: 'es2022',
    sourcemap: false,
  },
  worker: {
    format: 'es',
  },
});
