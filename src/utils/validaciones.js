/**
 * Reglas de validación compartidas por los formularios y por la API.
 * Cada función devuelve un objeto { campo: 'mensaje' } solo con los campos
 * que tienen error. Si el objeto está vacío, los datos son válidos.
 */
import { ETAPAS, FAMILIAS_CARGO, ORIGENES, RESULTADOS } from '../data/catalogos.js';

export const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Celular chileno: 9 dígitos que comienzan con 9, con o sin +56.
export const REGEX_TELEFONO = /^(\+?56)?9\d{8}$/;
export const REGEX_NOMBRE = /^[A-Za-zÁÉÍÓÚáéíóúÑñÜü' ]+$/;
const REGEX_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const texto = (valor) => typeof valor === 'string' ? valor.trim() : '';

export function idValido(valor) {
  return ['string', 'number'].includes(typeof valor) && /^\d{1,10}$/.test(valor)
    && Number(valor) > 0 && Number(valor) <= 2147483647;
}

export function fechaValida(valor) {
  if (!REGEX_FECHA.test(valor ?? '')) return false;
  const fecha = new Date(valor + 'T00:00:00Z');
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor && !valor.startsWith('0000');
}

export function tieneErrores(errores) {
  return Object.keys(errores).length > 0;
}

export function validarLogin(datos) {
  const errores = {};
  const email = texto(datos.email);
  if (!email) errores.email = 'Ingresa tu correo.';
  else if (email.length > 120 || !REGEX_EMAIL.test(email)) errores.email = 'El correo no tiene un formato válido.';
  if (typeof datos.password !== 'string' || !datos.password) errores.password = 'Ingresa tu contraseña.';
  else if (datos.password.length > 72) errores.password = 'Usa una contraseña de hasta 72 caracteres.';
  return errores;
}

// Contraseña de cuentas internas: 8 a 72 caracteres (límite de bcrypt), con letras y números.
export function errorPassword(password) {
  if (typeof password !== 'string' || !password) return 'Ingresa una contraseña.';
  if (password.length < 8) return 'Usa al menos 8 caracteres.';
  if (password.length > 72) return 'Usa una contraseña de hasta 72 caracteres.';
  if (!/\p{L}/u.test(password) || !/\d/.test(password)) return 'Combina letras y números.';
  return '';
}

export function validarUsuario(datos) {
  const errores = {};
  const nombre = texto(datos.nombre);
  if (nombre.length < 3) errores.nombre = 'Ingresa el nombre completo.';
  else if (nombre.length > 100 || !REGEX_NOMBRE.test(nombre)) errores.nombre = 'Usa solo letras y espacios, hasta 100 caracteres.';
  const email = texto(datos.email);
  if (!email) errores.email = 'Ingresa el correo.';
  else if (email.length > 120 || !REGEX_EMAIL.test(email)) errores.email = 'El correo no tiene un formato válido.';
  if (!['analista', 'evaluador'].includes(datos.rol)) errores.rol = 'Selecciona un rol.';
  const password = errorPassword(datos.password);
  if (password) errores.password = password;
  return errores;
}

export function validarCambioPassword(datos) {
  const errores = {};
  if (typeof datos.actual !== 'string' || !datos.actual) errores.actual = 'Ingresa tu contraseña actual.';
  const nueva = errorPassword(datos.nueva);
  if (nueva) errores.nueva = nueva;
  else if (datos.nueva === datos.actual) errores.nueva = 'La nueva contraseña debe ser distinta de la actual.';
  return errores;
}

export function validarCandidato(datos) {
  const errores = {};
  const nombre = texto(datos.nombre);
  const email = texto(datos.email);
  const telefono = texto(datos.telefono).replace(/\s/g, '');

  if (!nombre) errores.nombre = 'Ingresa el nombre del candidato.';
  else if (nombre.length < 3) errores.nombre = 'El nombre debe tener al menos 3 letras.';
  else if (nombre.length > 100) errores.nombre = 'El nombre debe tener hasta 100 caracteres.';
  else if (!REGEX_NOMBRE.test(nombre)) errores.nombre = 'El nombre solo puede tener letras y espacios.';

  if (!email) errores.email = 'Ingresa un correo electrónico.';
  else if (email.length > 120 || !REGEX_EMAIL.test(email)) errores.email = 'Usa un correo válido, por ejemplo nombre@correo.cl.';

  if (!telefono) errores.telefono = 'Ingresa un teléfono de contacto.';
  else if (!REGEX_TELEFONO.test(telefono)) errores.telefono = 'Usa un celular chileno, por ejemplo +56912345678.';

  if (!texto(datos.cargo) || texto(datos.cargo).length > 100) errores.cargo = 'Indica el cargo al que postula.';
  if (!FAMILIAS_CARGO.includes(datos.familiaCargo)) errores.familiaCargo = 'Selecciona la familia de cargo.';
  if (datos.origen && !ORIGENES.includes(datos.origen)) errores.origen = 'El origen debe ser Interno o Externo.';
  if (datos.ubicacion != null && (typeof datos.ubicacion !== 'string' || datos.ubicacion.length > 60)) {
    errores.ubicacion = 'Usa una ubicación de hasta 60 caracteres.';
  }

  return errores;
}

export function validarSolicitud(datos) {
  const errores = {};
  if (!idValido(datos.candidatoId)) errores.candidatoId = 'Selecciona un candidato.';
  if (!texto(datos.cargo) || texto(datos.cargo).length > 100) errores.cargo = 'Indica el cargo.';
  if (!FAMILIAS_CARGO.includes(datos.familiaCargo)) errores.familiaCargo = 'Selecciona la familia de cargo.';
  if (!texto(datos.analista) || texto(datos.analista).length > 100) errores.analista = 'Indica el analista que solicita.';
  if (datos.ubicacion != null && (typeof datos.ubicacion !== 'string' || datos.ubicacion.length > 60)) {
    errores.ubicacion = 'Usa una ubicación de hasta 60 caracteres.';
  }
  return { ...errores, ...validarAsignacion(datos) };
}

export function validarAsignacion(datos) {
  const errores = {};
  if (datos.responsableId != null && datos.responsableId !== '' && !idValido(datos.responsableId)) {
    errores.responsableId = 'Selecciona un evaluador válido.';
  }
  if (datos.fechaEntrevista != null && datos.fechaEntrevista !== '' && !fechaValida(datos.fechaEntrevista)) {
    errores.fechaEntrevista = 'Ingresa una fecha de entrevista válida.';
  }
  if (datos.observaciones != null && (typeof datos.observaciones !== 'string' || datos.observaciones.length > 5000)) {
    errores.observaciones = 'Usa hasta 5000 caracteres de observaciones.';
  }
  return errores;
}

export function validarEvaluacion(datos) {
  const errores = {};
  if (!fechaValida(datos.fechaEvaluacion)) errores.fechaEvaluacion = 'Indica la fecha de la evaluación.';
  if (!RESULTADOS.includes(datos.resultado)) errores.resultado = 'Selecciona un resultado.';
  const obs = texto(datos.observaciones);
  if (obs.length < 20) errores.observaciones = 'Escribe al menos 20 caracteres de observaciones.';
  else if (obs.length > 5000) errores.observaciones = 'Usa hasta 5000 caracteres de observaciones.';
  return errores;
}

/**
 * Reglas del negocio para mover una solicitud de etapa.
 * Devuelve un mensaje de error o null si el cambio está permitido.
 */
export function validarCambioEtapa(solicitud, etapaNueva, evaluacion) {
  const orden = ETAPAS.map((e) => e.id);
  const actual = orden.indexOf(solicitud.etapa);
  const nueva = orden.indexOf(etapaNueva);

  if (nueva === -1) return 'La etapa indicada no existe.';
  if (nueva === actual) return 'La solicitud ya está en esa etapa.';
  // Solo se avanza o retrocede de a una etapa, igual que en el Planner.
  if (Math.abs(nueva - actual) > 1) return 'Solo puedes avanzar o retroceder una etapa a la vez.';

  if (etapaNueva === 'agendada' && nueva > actual) {
    if (!solicitud.responsableId) return 'Asigna un evaluador antes de agendar la entrevista.';
    if (!solicitud.fechaEntrevista) return 'Indica la fecha de la entrevista antes de agendarla.';
  }
  if (etapaNueva === 'enviado' && !evaluacion) {
    return 'Registra la evaluación antes de marcar el informe como enviado.';
  }
  return null;
}
