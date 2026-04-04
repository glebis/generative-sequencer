import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig({
  root: '.',
  publicDir: 'public',
  plugins: [basicSsl()],
  server: {
    strictPort: true,
    https: true,
    proxy: {
      '/ws': {
        target: 'https://localhost:3000',
        ws: true,
        secure: false,
      },
    },
  },
  // /modules is served by Express static middleware (server.ts),
  // not by Vite resolve.alias (which only affects build-time imports).
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
