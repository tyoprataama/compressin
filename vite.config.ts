import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/compressin/' : '/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Compressin',
        short_name: 'Compressin',
        description: 'Alat dokumen pribadi: kompres, olah PDF, dan pas foto langsung di browser.',
        lang: 'id',
        theme_color: '#2563eb',
        background_color: '#ffffff',
        display: 'standalone',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        // Semua file app (termasuk worker & wasm PDF) disimpan saat pertama dibuka, jadi tetap jalan offline.
        globPatterns: ['**/*.{js,mjs,css,html,svg,wasm,tflite,pfb,ttf,icc}'],
        // shortcut: mesin AI MediaPipe (15 MB) tidak ikut disimpan di awal; disimpan saat Hapus latar pertama dipakai.
        globIgnores: ['**/vendor/mediapipe/**'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/vendor/mediapipe/'),
            handler: 'CacheFirst',
            options: { cacheName: 'mesin-ai' },
          },
        ],
      },
    }),
  ],
  // pdf.js memang ±1 MB; dimuat hanya saat alat PDF dibuka.
  build: { chunkSizeWarningLimit: 1100 },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { environment: 'node' },
}))
