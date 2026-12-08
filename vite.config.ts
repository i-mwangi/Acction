import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist', emptyOutDir: true },
  server: { proxy: { '/spending': { target: 'https://api.usaspending.gov', changeOrigin: true, rewrite: path => path.replace(/^\/spending/, '') } } },
});
