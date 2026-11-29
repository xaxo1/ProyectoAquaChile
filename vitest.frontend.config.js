import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    unstubGlobals: true,
    setupFiles: './src/setupTests.js',
    include: ['src/**/*.test.{js,jsx}'],
    coverage: {
      include: ['src/**/*.{js,jsx}'],
      exclude: ['**/*.test.{js,jsx}', 'src/main.jsx', 'src/setupTests.js'],
      reportsDirectory: './coverage/frontend',
      reporter: ['text', 'json-summary', 'html'],
      thresholds: { lines: 85 },
    },
  },
});
