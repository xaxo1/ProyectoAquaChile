import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const { PORT = '3001' } = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react()],
    // changeOrigin: false conserva el Host del navegador (localhost:5173) para que coincida con el Origin al iniciar sesión
    server: { proxy: { '/api': { target: `http://127.0.0.1:${PORT}`, changeOrigin: false } } },
  };
});
