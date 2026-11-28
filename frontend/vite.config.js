import { defineConfig } from 'vite';
export default defineConfig({
  cacheDir: process.env.QA_BROWSER_TEST ? 'node_modules/.vite-e2e' : 'node_modules/.vite',
  server: { hmr: process.env.QA_BROWSER_TEST ? false : undefined, proxy: { '/api': { target: process.env.API_PROXY_TARGET || 'http://127.0.0.1:8000', changeOrigin: true } } },
});
