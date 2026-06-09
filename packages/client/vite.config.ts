import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 开发时把 /socket.io 与 /health 代理到后端，避免跨域。
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/socket.io': { target: 'http://localhost:8080', ws: true },
      '/health': 'http://localhost:8080',
    },
  },
});
