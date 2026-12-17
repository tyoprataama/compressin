// Salin file wasm/font dari node_modules ke public/vendor supaya disajikan dari app sendiri (bukan CDN).
import { cpSync, mkdirSync } from 'node:fs'

const copies = [
  ['node_modules/pdfjs-dist/wasm', 'public/vendor/pdfjs/wasm'],
  ['node_modules/pdfjs-dist/standard_fonts', 'public/vendor/pdfjs/standard_fonts'],
  ['node_modules/pdfjs-dist/iccs', 'public/vendor/pdfjs/iccs'],
  ['node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js', 'public/vendor/mediapipe/vision_wasm_internal.js'],
  ['node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm', 'public/vendor/mediapipe/vision_wasm_internal.wasm'],
]
mkdirSync('public/vendor/mediapipe', { recursive: true })
for (const [from, to] of copies) cpSync(from, to, { recursive: true })
console.log('Aset vendor disalin ke public/vendor')
