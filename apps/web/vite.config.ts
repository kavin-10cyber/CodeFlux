import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // y-monaco uses Monaco's former deep import; 0.58 exposes this path instead.
      'monaco-editor/esm/vs/editor/editor.api.js':
        'monaco-editor/editor/editor.api.js',
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
});
