import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/local-api': {
        target: 'http://127.0.0.1:4141',
        changeOrigin: true
      }
    }
  },
  build: {
    target: 'es2022',
    sourcemap: true
  }
});
