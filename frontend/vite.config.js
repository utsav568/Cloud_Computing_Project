import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // Optional local proxy if VITE_API_URL is left blank during development
      '/api': 'http://localhost:5000',
      '/health': 'http://localhost:5000',
      '/s': 'http://localhost:5000',
    },
  },
});
