import { actualizarGoogleCalendar } from './agenda.js';
import { subirADrive } from './documentos.js';

export function manejadoresDeIntegraciones(servicios) {
  return {
    ...(servicios.activas.correo && { correo: (datos, clave) => servicios.correo(datos.idempotencia ?? clave, datos) }),
    ...(servicios.activas.calendario && { calendario: (datos) => actualizarGoogleCalendar(datos, servicios) }),
    ...(servicios.activas.drive && { drive: (datos) => subirADrive(datos, servicios) }),
  };
}
