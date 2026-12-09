import { defineConfig } from 'vite';

export default defineConfig({
  server: { open: '/viewer.html' },
  preview: { open: '/viewer.html' },
  build: {
    assetsInlineLimit: 0,
    rollupOptions: { input: { viewer: 'viewer.html' } },
  },
});
