import { defineConfig } from 'vite';

export default defineConfig({
  // Relative by default, so the same build works at the site root and under /pilots/<slug>/.
  // The Pages workflow overrides this with `vite build --base=/<repo>/pilots/<slug>/`.
  base: './',
  // Top-level await and TSL/WebGPU output need a modern target. See docs/pilots/little-fox-diorama.md.
  build: { target: 'esnext' },
  server: { open: true },
});
