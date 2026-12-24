import { defineConfig } from 'vite';

// Relative base: the same build works at a domain root and under a GitHub Pages subpath.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
