import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build works on GitHub Pages (served from /<repo>/) and itch.io alike.
  base: './',
  // Top-level await renderer.init() needs esnext. three r187 is pinned for the same reason.
  build: { target: 'esnext' },
  server: { host: true, port: 5173, strictPort: true },
});
