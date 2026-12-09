import { defineConfig } from 'vite';

// Preserve the browser's Host so the API's same-origin check works on both
// localhost and 127.0.0.1 through this local-only development proxy.
const proxy = { '/api': { target: 'http://127.0.0.1:3001', changeOrigin: false } };

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  optimizeDeps: { include: ['react', 'react-dom/client', 'react/jsx-dev-runtime'] },
  server: { proxy },
  preview: { proxy },
});
