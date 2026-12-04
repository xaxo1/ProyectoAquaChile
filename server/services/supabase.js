import pg from 'pg';

// Conexión a PostgreSQL externo (Supabase). Con un certificado raíz en texto (DATABASE_CA_CERT,
// útil en Vercel, donde no hay archivos propios) se verifica el servidor con ese certificado;
// si no, se respeta sslrootcert de la URL y se exige TLS verificado para los hosts de Supabase.
export function crearPoolSupabase(databaseUrl, { ca = process.env.DATABASE_CA_CERT, serverless = Boolean(process.env.VERCEL) } = {}) {
  if (!databaseUrl) return null;
  const url = new URL(databaseUrl);
  pg.types.setTypeParser(1082, (valor) => valor);
  const opciones = { connectionTimeoutMillis: 8000, ...(serverless && { max: 3, idleTimeoutMillis: 10000 }) };
  if (ca) {
    for (const parametro of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'ssl']) url.searchParams.delete(parametro);
    return new pg.Pool({ ...opciones, connectionString: url.href,
      ssl: { ca: ca.replace(/\\n/g, '\n'), rejectUnauthorized: true } });
  }
  if (/\.supabase\.(?:co|com)$/i.test(url.hostname)) {
    url.searchParams.set('sslmode', 'verify-full');
  }
  return new pg.Pool({ ...opciones, connectionString: url.href });
}
