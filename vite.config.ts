import { defineConfig } from 'vite';
import { createBenchmark } from './server/benchmark.mjs';
import { catalogPool, createCatalog } from './server/catalog.mjs';
import { createSessionVerifier } from './server/session.mjs';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react(), {
    name: 'dupebench-ratings',
    configureServer(server) { server.middlewares.use(createBenchmark()); },
    configurePreviewServer(server) { server.middlewares.use(createBenchmark()); },
  }, {
    name: 'verified-catalog',
    configureServer(server) {
      const pool = catalogPool();
      const key = server.config.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      server.middlewares.use(createCatalog(pool, { verifySession: createSessionVerifier({ key }) }));
      server.httpServer?.once('close', () => void pool?.end());
    },
    configurePreviewServer(server) {
      const pool = catalogPool();
      const key = server.config.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      server.middlewares.use(createCatalog(pool, { verifySession: createSessionVerifier({ key }) }));
      server.httpServer.once('close', () => void pool?.end());
    },
  }],
  server: {
    watch: { ignored: ['**/.local-data/**'] },
    fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx}', '**/.git/**', '**/.local-data/**', '**/artifacts/**', '**/.openai/**'] },
  },
  build: {
    target: 'es2022',
    rollupOptions: { output: { manualChunks: { react: ['react', 'react-dom'] } } },
  },
});
