import { defineConfig } from 'vite';

// Relative base so the built game works from any sub-path (e.g. GitHub Pages: /obx-game/).
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
});
