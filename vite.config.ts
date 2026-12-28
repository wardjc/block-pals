import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/block-pals/',
  define: {
    __BUILD_DATE_TIME__: JSON.stringify(new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC'),
  },
  // The world generator runs in a module worker (src/render/genWorker.ts); its chunk is precached like the rest.
  worker: { format: 'es' },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three')) return 'three';
          return undefined;
        },
      },
    },
    chunkSizeWarningLimit: 800,
  },
  plugins: [
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/icon-192.png', 'icons/icon-512.png'],
      workbox: {
        clientsClaim: true,
        importScripts: ['sw-room.js'],
        globIgnores: ['sw-room.js'],
        // An update installs all or nothing, so it holds only what the game needs to start. The voice clips (over 10 MB)
        // once made it fail for good on a tablet short of space. They have their own cache, filled as they are heard and
        // topped up in the background (src/voiceStore.ts); until then the tablet's own voice stands in when offline.
        globPatterns: ['**/*.{js,css,html,png,svg,json}'],
        runtimeCaching: [{
          urlPattern: /\/voice\/[^/]+\/[^/]+\.ogg$/,
          handler: 'CacheFirst',
          options: { cacheName: 'block-pals-voice', cacheableResponse: { statuses: [200] } },
        }],
        navigateFallback: '/block-pals/index.html',
      },
      manifest: {
        name: 'Block Pals',
        short_name: 'Block Pals',
        start_url: '/block-pals/',
        scope: '/block-pals/',
        display: 'fullscreen',
        orientation: 'landscape',
        theme_color: '#5aa83a',
        background_color: '#78c6ff',
        lang: 'en-GB',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    testTimeout: 30_000, // world-generating tests are slow when 60 test files start at once
    include: ['tests/**/*.test.ts'],
    exclude: ['e2e/**', 'node_modules/**'],
    // Each world the tests share is built once per run, from the current code.
    globalSetup: ['tests/setup/worldDir.ts'],
    setupFiles: ['tests/setup/sharedWorlds.ts'],
  },
});
