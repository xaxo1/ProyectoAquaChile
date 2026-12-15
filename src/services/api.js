export class ErrorApi extends Error {
  constructor(mensaje, status, errores = {}) {
    super(mensaje);
    this.status = status;
    this.errores = errores;
  }
}

let alExpirarSesion = () => {};
export function onSesionExpirada(fn) {
  alExpirarSesion = fn;
  return () => { alExpirarSesion = () => {}; };
}

async function peticion(metodo, ruta, cuerpo, { interna = true } = {}) {
  const multipart = cuerpo instanceof FormData;
  let respuesta;
  try {
    respuesta = await fetch(`/api${ruta}`, {
      method: metodo, credentials: 'same-origin',
      ...(cuerpo !== undefined && !multipart && { headers: { 'Content-Type': 'application/json' } }),
      body: multipart ? cuerpo : JSON.stringify(cuerpo),
    });
  } catch {
    throw new ErrorApi('No se pudo conectar con el servidor.', 0);
  }

  if (respuesta.status === 204) return null;
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) {
    if (respuesta.status === 401 && interna) alExpirarSesion();
    throw new ErrorApi(datos.error ?? 'Ocurrió un error inesperado.', respuesta.status, datos.errores);
  }
  return datos;
}

const publica = { interna: false };

export const api = {
  login: (credenciales) => peticion('POST', '/auth/login', credenciales, publica),
  perfil: () => peticion('GET', '/auth/perfil', undefined, publica),
  logout: () => peticion('POST', '/auth/logout', undefined, publica),
  accesoCorporativo: () => peticion('GET', '/auth/corporativo', undefined, publica),
  loginCorporativo: (email) => peticion('POST', '/auth/corporativo', { email }, publica),
  cambiarPassword: (datos) => peticion('PUT', '/auth/password', datos),
  listarUsuarios: () => peticion('GET', '/usuarios'),
  crearUsuario: (datos) => peticion('POST', '/usuarios', datos),

  listarCandidatos: () => peticion('GET', '/candidatos'),
  crearCandidato: (datos) => peticion('POST', '/candidatos', datos),
  actualizarCandidato: (id, datos) => peticion('PUT', `/candidatos/${id}`, datos),
  documentosDrive: (id) => peticion('GET', `/candidatos/${id}/documentos-drive`),
  sincronizarDrive: (id) => peticion('POST', `/candidatos/${id}/documentos-drive/sincronizar`),
  subirDocumentoDrive: (id, datos) => peticion('POST', `/candidatos/${id}/documentos-drive`, datos),

  listarSolicitudes: () => peticion('GET', '/solicitudes'),
  crearSolicitud: (datos) => peticion('POST', '/solicitudes', datos),
  actualizarSolicitud: (id, datos) => peticion('PUT', `/solicitudes/${id}`, datos),
  cambiarEtapa: (id, etapa, comentario) => peticion('PATCH', `/solicitudes/${id}/etapa`, { etapa, comentario }),
  reintentarCalendario: (id) => peticion('POST', `/solicitudes/${id}/calendario/reintentar`),

  listarEvaluaciones: () => peticion('GET', '/solicitudes/evaluaciones'),
  guardarEvaluacion: (solicitudId, datos) => peticion('PUT', `/solicitudes/${solicitudId}/evaluacion`, datos),

  listarEvaluadores: () => peticion('GET', '/usuarios/evaluadores'),

  buscarOfertas: (filtros) => peticion('GET', '/publico/ofertas?' + new URLSearchParams(filtros), undefined, publica),
  ofertaPublica: (id) => peticion('GET', `/publico/ofertas/${encodeURIComponent(id)}`, undefined, publica),
  enviarPostulacion: (datos) => peticion('POST', '/postulaciones', datos, publica),

  listarOfertas: () => peticion('GET', '/ofertas'),
  obtenerOferta: (id) => peticion('GET', `/ofertas/${encodeURIComponent(id)}`),
  crearOferta: (datos) => peticion('POST', '/ofertas', datos),
  editarOferta: (id, datos) => peticion('PUT', `/ofertas/${id}`, datos),
  cambiarPublicacion: (id, publicada) => peticion('PATCH', `/ofertas/${id}/publicacion`, { publicada }),
  eliminarOferta: (id) => peticion('DELETE', `/ofertas/${id}`),
  cerrarOferta: (id, motivo) => peticion('PATCH', `/ofertas/${id}/cierre`, { motivo }),
  sugerirPreguntas: (id) => peticion('GET', `/ofertas/${id}/preguntas`),

  listarPostulaciones: () => peticion('GET', '/gestion/postulaciones'),
  considerarCv: (id) => peticion('POST', `/gestion/postulaciones/${id}/considerar-cv`),
  reintentarRecepcion: (id) => peticion('POST', `/gestion/postulaciones/${id}/reintentar-recepcion`),
  crearSolicitudPostulacion: (id) => peticion('POST', `/gestion/postulaciones/${id}/solicitud`),
  preguntasCv: (id) => peticion('GET', `/gestion/postulaciones/${id}/preguntas`),
};
