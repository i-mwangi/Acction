import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist', emptyOutDir: true },
  server: { proxy: { '/spending': { target: 'https://api.usaspending.gov', changeOrigin: true, rewrite: path => path.replace(/^\/spending/, '') }, '/loans': { target: 'https://data.ct.gov', changeOrigin: true, rewrite: path => path.replace(/^\/loans/, '') }, '/permits': { target: 'https://data.austintexas.gov', changeOrigin: true, rewrite: path => path.replace(/^\/permits/, '') } } },
});
