// La base local (PGlite) no admite dos procesos a la vez. Los comandos que la abren
// se detienen si el servidor está corriendo con la base local.
export async function exigirServidorDetenido(comando) {
  if (process.env.DATABASE_URL) return;
  const puerto = process.env.PORT || 3001;
  const activo = await fetch(`http://127.0.0.1:${puerto}/api/salud`, { signal: AbortSignal.timeout(1500) })
    .then(() => true).catch(() => false);
  if (activo) {
    console.error(`El servidor está usando la base local en el puerto ${puerto}.\n` +
      `Detenlo con Ctrl+C, ejecuta "${comando}" y vuelve a iniciarlo con "npm start".`);
    process.exit(1);
  }
}
