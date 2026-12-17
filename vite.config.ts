import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/compressin/' : '/',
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
        globPatterns: ['**/*.{js,mjs,css,html,svg,wasm,pfb,ttf,icc}'],
        // shortcut: mesin AI (ONNX Runtime 15 MB + model MODNet 6,6 MB) tidak ikut disimpan di awal;
        // disimpan saat Hapus latar pertama kali dipakai, setelah itu bisa offline.
        globIgnores: ['**/ort-wasm*.wasm', '**/models/**'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/ort-wasm') || url.pathname.includes('/models/'),
            handler: 'CacheFirst',
            options: { cacheName: 'mesin-ai' },
          },
        ],
      },
    }),
  ],
  // pdf.js memang ±1 MB; dimuat hanya saat alat PDF dibuka.
  build: { chunkSizeWarningLimit: 1100 },
  // ONNX Runtime mencari file wasm-nya relatif ke dirinya; jangan dibundel ulang saat dev.
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { environment: 'node' },
}))
