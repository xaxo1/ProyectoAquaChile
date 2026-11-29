import pg from 'pg';

export function crearPoolSupabase(databaseUrl) {
  if (!databaseUrl) return null;
  const url = new URL(databaseUrl);
  if (/\.supabase\.(?:co|com)$/i.test(url.hostname)) {
    url.searchParams.set('sslmode', 'verify-full');
  }
  pg.types.setTypeParser(1082, (valor) => valor);
  return new pg.Pool({ connectionString: url.href, connectionTimeoutMillis: 8000 });
}
