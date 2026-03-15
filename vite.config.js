import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  publicDir: 'public',
  server: {
    strictPort: true,
  },
  // /modules is served by Express static middleware (server.ts),
  // not by Vite resolve.alias (which only affects build-time imports).
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
