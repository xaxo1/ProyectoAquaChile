import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['server/**/*.test.js'],
    env: {
      DB_LOCAL_DIR: 'memory://', DATABASE_URL: '', JWT_SECRET: '',
      GOOGLE_CALENDAR_ID: '', GOOGLE_CLIENT_ID: '', RESEND_API_KEY: '', GMAIL_REMITENTE: '', CORREO_EQUIPO: '',
      DATABASE_CA_CERT: '', ENTRA_SIMULADO: '', VERCEL: '', VERCEL_PROJECT_PRODUCTION_URL: '', CRON_SECRET: '',
    },
    testTimeout: 12000,
    hookTimeout: 20000,
    coverage: {
      include: ['server/**/*.js'],
      exclude: ['**/*.test.js', 'server/index.js', 'server/db/init.js', 'server/db/datosPrueba.js'],
      reportsDirectory: './coverage/backend',
      reporter: ['text', 'json-summary', 'html'],
      thresholds: { lines: 85 },
    },
  },
});
