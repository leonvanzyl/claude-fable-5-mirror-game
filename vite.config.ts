import { defineConfig } from 'vite'

export default defineConfig({
  // Inline (empty) PostCSS options stop Vite from walking up the directory
  // tree and loading an unrelated postcss.config.mjs outside this repo.
  css: { postcss: {} },
  server: { port: 5173, strictPort: true },
  // Fixed preview port so playwright.config.ts webServer.url never collides
  // with a stale server on a random port (REQUIREMENTS feature 01 gotcha).
  preview: { port: 4173, strictPort: true },
  build: { target: 'es2022', sourcemap: true },
})
