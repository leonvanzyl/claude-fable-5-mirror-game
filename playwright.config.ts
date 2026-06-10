import { defineConfig } from '@playwright/test'

/**
 * Headless-WebGPU ladder (REQUIREMENTS §10) — walked once in Feature 01:
 *   ① bundled Chromium, new headless, --enable-unsafe-webgpu   ← ✅ WINNER
 *   ② + --enable-features=Vulkan                                  (not needed)
 *   ③ channel: 'chrome' (real Chrome installed on this box)       (not needed)
 *   ④ --use-webgpu-adapter=swiftshader (slow, deterministic)      (not needed)
 *   ⑤ headless: false (guaranteed on this real-GPU Windows box)   (not needed)
 *
 * OUTCOME (frozen 2026-06-10): rung ① passes on this Windows 11 box —
 * channel 'chromium' (full Chromium build, new headless mode) with
 * --enable-unsafe-webgpu acquires a hardware D3D adapter and renders.
 * Smoke test verified frameCount advance + non-black center pixel.
 * DO NOT change channel/headless/args without re-walking the ladder and
 * updating this block.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  // GPU work is serialized: one browser, one page at a time.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    // Rung ①: bundled Chromium in new headless mode with unsafe WebGPU.
    channel: 'chromium',
    headless: true,
    launchOptions: {
      args: ['--enable-unsafe-webgpu'],
    },
    viewport: { width: 1280, height: 720 },
  },
  webServer: {
    // Deterministic built app, not the dev server (Feature 01 step 1).
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173',
    // Never reuse: a stale `vite preview` would silently test an old dist/
    // and report a false green (F01 review finding).
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
