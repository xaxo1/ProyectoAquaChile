const id = { type: 'integer', minimum: 1 };
const texto = { type: 'string' };
const fecha = { type: 'string', format: 'date' };
const formulario = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const ref = (nombre) => ({ $ref: '#/components/schemas/' + nombre });

const datosOferta = {
  cargo: 'Técnico de mantenimiento', familiaCargo: 'Técnico A', ubicacion: 'Planta Calbuco',
  modalidad: 'Presencial', cupos: 2, descripcion: 'Mantenimiento preventivo en planta',
  funciones: 'Inspeccionar y mantener equipos', requisitos: 'Formación técnica y seguridad industrial',
  beneficios: 'Alimentación y transporte', sueldo: '$950.000 a $1.150.000 CLP',
};
const candidato = {
  nombre: 'Isabel Fuentes', email: 'isabel.fuentes@example.test', telefono: '+56911112222',
  cargo: datosOferta.cargo, familiaCargo: datosOferta.familiaCargo, ubicacion: datosOferta.ubicacion, origen: 'Externo',
};
const solicitud = { candidatoId: 1, cargo: datosOferta.cargo, familiaCargo: 'Técnico A',
  ubicacion: 'Planta Calbuco', analista: 'Paula Herrera', responsableId: 3, observaciones: 'Caso de demostración.' };
const evaluacion = { fechaEvaluacion: '2026-11-28', resultado: 'Recomendado',
  observaciones: 'La persona explicó los procedimientos de seguridad con ejemplos concretos.' };
const esquemaOferta = formulario({
  ...Object.fromEntries(Object.keys(datosOferta).map((campo) => [campo, texto])),
  modalidad: { type: 'string', enum: ['Presencial', 'Híbrida', 'Remota'] },
  cupos: { ...id, maximum: 999 },
});
const esquemaCandidato = formulario({ ...Object.fromEntries(Object.keys(candidato).map((campo) => [campo, texto])),
  email: { type: 'string', format: 'email' }, origen: { type: 'string', enum: ['Interno', 'Externo'] },
}, ['nombre', 'email', 'telefono', 'cargo', 'familiaCargo']);
const esquemaSolicitud = formulario({ candidatoId: id, cargo: texto, familiaCargo: texto, ubicacion: texto, analista: texto,
  responsableId: { ...id, nullable: true }, observaciones: texto }, ['candidatoId', 'cargo', 'familiaCargo', 'analista']);
const esquemaEvaluacion = formulario({ fechaEvaluacion: fecha,
  resultado: { type: 'string', enum: ['Recomendado', 'Recomendado con observaciones', 'No recomendado'] }, observaciones: texto });

const errores = {
  400: 'Datos inválidos', 401: 'Sesión ausente, revocada o vencida', 403: 'Acción u origen no autorizado',
  404: 'Recurso no encontrado', 409: 'Conflicto con un registro existente', 413: 'Carga demasiado grande',
};
const ejemploError = {
  400: 'Revisa los datos del formulario.', 401: 'Debes iniciar sesión.', 403: 'No tienes permiso para realizar esta acción.',
  404: 'Recurso no encontrado.', 409: 'Ya existe un registro asociado.', 413: 'La carga supera el límite.',
};
const json = (schema, example) => ({ 'application/json': { schema, ...(example !== undefined && { example }) } });
const lista = (nombre) => ({ type: 'array', items: ref(nombre) });
function op(tag, summary, opciones = {}) {
  const { publico = false, parametros, cuerpo, ejemploCuerpo, codigo = 200, salida, ejemplo,
    multipart = false, campoAdjunto = 'cv', pdf = false, fallos = [] } = opciones;
  const responses = { [codigo]: {
    description: codigo === 201 ? 'Registro creado' : codigo === 204 ? 'Operación completada' : 'Operación exitosa',
    ...(salida && { content: json(salida, ejemplo) }),
    ...(pdf && { headers: { 'Content-Disposition': { schema: texto, description: 'Descarga como archivo adjunto' } },
      content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } }),
  } };
  for (const estado of new Set([...(publico ? [] : [401, 403]), ...fallos])) {
    responses[estado] = { description: errores[estado], content: json(ref('Error'), { error: ejemploError[estado] }) };
  }
  return {
    tags: [tag], summary, ...(publico && { security: [] }), ...(parametros && { parameters: parametros }),
    ...(cuerpo && { requestBody: { required: true, content: multipart
      ? { 'multipart/form-data': { schema: cuerpo, encoding: { [campoAdjunto]: { contentType: 'application/pdf' } } } }
      : json(cuerpo, ejemploCuerpo) } }), responses,
  };
}

const login = { email: 'analista@aquachile.cl', password: 'tu contraseña' };
const perfil = { id: 1, nombre: 'Paula Herrera', email: login.email, rol: 'analista' };
const oferta = { id: 1, ...datosOferta, fechaPublicacion: '2026-11-28', publicada: true, cerradaEn: null, motivoCierre: null };
const conId = [{ name: 'id', in: 'path', required: true, schema: id, example: 1 }];
const estadoTarea = { ...texto, enum: ['pendiente', 'procesando', 'enviado', 'fallo'], nullable: true };
const hora = { ...texto, example: '10:30' };
const duracion = { type: 'integer', minimum: 15, maximum: 240, example: 45 };
const fechaHora = { ...texto, format: 'date-time' };
const query = [
  { name: 'q', in: 'query', schema: { ...texto, maxLength: 100 }, example: 'mantenimiento' },
  { name: 'categoria', in: 'query', schema: texto, example: 'Técnico A' },
];

export default {
  openapi: '3.0.3',
  info: { title: 'AquaChile · Reclutamiento y Selección', version: '1.0.0',
    description: 'API de reclutamiento y selección de AquaChile. Para probar rutas privadas, ejecuta el login desde esta página. El navegador enviará la cookie JWT marcada como HttpOnly en el mismo origen.' },
  servers: [{ url: '/api' }],
  security: [{ cookieJWT: [] }],
  components: {
    securitySchemes: { cookieJWT: { type: 'apiKey', in: 'cookie', name: 'aquachile_sesion' } },
    schemas: {
      Error: formulario({ error: texto, errores: { type: 'object', additionalProperties: texto } }, ['error']),
      Id: formulario({ id }),
      Perfil: formulario({ id, nombre: texto, email: texto, rol: { type: 'string', enum: ['analista', 'evaluador'] } }),
      Oferta: formulario({ id, ...esquemaOferta.properties, publicada: { type: 'boolean' }, fechaPublicacion: { ...fecha, nullable: true },
        cerradaEn: { type: 'string', format: 'date-time', nullable: true },
        motivoCierre: { type: 'string', enum: ['sin_cupos', 'administrativa'], nullable: true } }),
      Candidato: formulario({ id, ...esquemaCandidato.properties, fechaRegistro: fecha }),
      Solicitud: formulario({ id, ...esquemaSolicitud.properties, fechaSolicitud: fecha,
        fechaEntrevista: { ...fecha, nullable: true }, etapa: { type: 'string', enum: ['recibida', 'agendada', 'realizada', 'enviado'] },
        horaEntrevista: { ...hora, nullable: true }, duracionMinutos: { ...duracion, nullable: true },
        urlCalendario: { ...texto, nullable: true }, urlMeet: { ...texto, nullable: true }, estadoCalendario: estadoTarea, zonaEntrevista: texto,
        calendarioDisponible: { type: 'boolean' },
        historial: { type: 'array', items: formulario({ etapa: texto, fecha, comentario: texto, usuario: texto }) } }),
      Evaluacion: formulario({ id, solicitudId: id, ...esquemaEvaluacion.properties, estado: texto }),
      Postulacion: formulario({ id, ofertaId: id, candidatoId: id, solicitudId: { ...id, nullable: true },
        fecha: fechaHora, nombre: texto, email: texto, telefono: texto, cargo: texto, carpeta: texto, nombreCv: texto,
        cvConsideradoEn: { ...fechaHora, nullable: true }, correoRecepcion: estadoTarea, correoCvConsiderado: estadoTarea,
        correoDisponible: { type: 'boolean' }, proveedorCorreo: { type: 'string', enum: ['Resend', 'Gmail'], nullable: true } }),
      ExpedienteDrive: formulario({
        disponible: { type: 'boolean' },
        carpeta: { ...formulario({ url: { ...texto, nullable: true }, estado: estadoTarea, error: { ...texto, nullable: true } }), nullable: true },
        documentos: { type: 'array', items: formulario({ id, nombre: texto, url: { ...texto, nullable: true },
          estado: estadoTarea, error: { ...texto, nullable: true }, postulacionId: { ...id, nullable: true } }) },
      }),
      Sugerencias: formulario({ modelo: texto, criterio: texto, limitacion: texto, sugerencias: { type: 'array',
        items: formulario({ tema: texto, pregunta: texto, terminos: { type: 'array', items: texto },
          similitud: { type: 'number', minimum: 0, maximum: 1 } }) } }),
      SugerenciasCv: formulario({ modelo: texto, criterio: texto, limitacion: texto, cvLeido: { type: 'boolean' },
        aviso: texto,
        adecuacion: { ...formulario({ porcentaje: { type: 'integer', minimum: 0, maximum: 100 },
          encontrados: { type: 'array', items: texto }, faltantes: { type: 'array', items: texto } }), nullable: true },
        sugerencias: { type: 'array', items: formulario({
          tipo: { type: 'string', enum: ['experiencia', 'competencia', 'brecha', 'oferta'] },
          tema: texto, pregunta: texto, fundamento: texto, terminos: { type: 'array', items: texto } }) },
      }, ['modelo', 'criterio', 'limitacion', 'cvLeido', 'adecuacion', 'sugerencias']),
    },
  },
  paths: {
    '/salud': { get: op('Sistema', 'Comprueba la conexión a la base', { publico: true, salida: formulario({ ok: { type: 'boolean' } }), ejemplo: { ok: true } }) },
    '/auth/login': { post: op('Sesión', 'Inicia sesión y establece la cookie JWT', { publico: true,
      cuerpo: formulario({ email: { ...texto, format: 'email' }, password: { ...texto, format: 'password' } }),
      ejemploCuerpo: login, salida: formulario({ usuario: ref('Perfil') }), ejemplo: { usuario: perfil }, fallos: [400, 401, 403] }) },
    '/auth/corporativo': {
      get: op('Sesión', 'Indica si el acceso corporativo (simulación de Microsoft Entra ID) está habilitado', { publico: true,
        salida: formulario({ disponible: { type: 'boolean' }, proveedor: texto, inquilino: texto }),
        ejemplo: { disponible: true, proveedor: 'Microsoft Entra ID (simulación)', inquilino: '00000000-0000-4000-8000-0000000a9ac1' } }),
      post: op('Sesión', 'Acceso corporativo simulado: emite y valida un ID token OIDC y abre la sesión con el rol del App Role', {
        publico: true, cuerpo: formulario({ email: { ...texto, format: 'email' } }), ejemploCuerpo: { email: 'camila.rojas@demo.cl' },
        salida: formulario({ usuario: ref('Perfil'), proveedor: texto, reclamaciones: { type: 'object' } }),
        ejemplo: { usuario: perfil, proveedor: 'Microsoft Entra ID (simulación)' }, fallos: [400, 401, 404] }),
    },
    '/auth/perfil': { get: op('Sesión', 'Consulta la sesión activa', { salida: ref('Perfil'), ejemplo: perfil }) },
    '/auth/password': { put: op('Sesión', 'Cambia la contraseña propia y cierra las demás sesiones', {
      cuerpo: formulario({ actual: { ...texto, format: 'password' }, nueva: { ...texto, format: 'password', minLength: 8, maxLength: 72 } }),
      ejemploCuerpo: { actual: 'contraseña actual', nueva: 'NuevaClave2026' }, codigo: 204, fallos: [400] }) },
    '/auth/logout': { post: op('Sesión', 'Revoca la sesión y retira la cookie', { publico: true, codigo: 204, fallos: [403] }) },
    '/publico/ofertas': { get: op('Portal público', 'Busca ofertas publicadas por texto o categoría',
      { publico: true, parametros: query, salida: lista('Oferta'), ejemplo: [oferta], fallos: [400] }) },
    '/publico/ofertas/{id}': { get: op('Portal público', 'Consulta una oferta publicada',
      { publico: true, parametros: conId, salida: ref('Oferta'), ejemplo: oferta, fallos: [404] }) },
    '/postulaciones': { post: op('Portal público', 'Postula con un CV PDF de hasta 4 MB', {
      publico: true, multipart: true, cuerpo: formulario({ ofertaId: id, nombre: texto, email: { ...texto, format: 'email' },
        telefono: texto, cv: { ...texto, format: 'binary' } }), codigo: 201, salida: ref('Id'), ejemplo: { id: 1 }, fallos: [400, 403, 404, 409, 413],
    }) },
    '/ofertas': {
      get: op('Ofertas · Analista', 'Lista ofertas internas', { salida: lista('Oferta'), ejemplo: [oferta] }),
      post: op('Ofertas · Analista', 'Crea un borrador', { cuerpo: esquemaOferta, ejemploCuerpo: datosOferta,
        codigo: 201, salida: ref('Oferta'), ejemplo: { ...oferta, fechaPublicacion: null, publicada: false }, fallos: [400] }),
    },
    '/ofertas/{id}': {
      get: op('Ofertas · Analista', 'Consulta una oferta interna', { parametros: conId, salida: ref('Oferta'), ejemplo: oferta, fallos: [404] }),
      put: op('Ofertas · Analista', 'Edita el contenido de una oferta', { parametros: conId, cuerpo: esquemaOferta,
        ejemploCuerpo: datosOferta, salida: ref('Oferta'), ejemplo: oferta, fallos: [400, 404] }),
      delete: op('Ofertas · Analista', 'Elimina una oferta despublicada y sin postulaciones', { parametros: conId, codigo: 204, fallos: [404, 409] }),
    },
    '/ofertas/{id}/publicacion': { patch: op('Ofertas · Analista', 'Publica o despublica', { parametros: conId, cuerpo: formulario({
      publicada: { type: 'boolean' } }), ejemploCuerpo: { publicada: true }, salida: ref('Oferta'), ejemplo: oferta, fallos: [400, 404, 409] }) },
    '/ofertas/{id}/cierre': { patch: op('Ofertas · Analista',
      'Cierra la oferta por falta de cupos o decisión administrativa (motivo null la reabre)', { parametros: conId,
        cuerpo: formulario({ motivo: { type: 'string', enum: ['sin_cupos', 'administrativa'], nullable: true } }),
        ejemploCuerpo: { motivo: 'sin_cupos' }, salida: ref('Oferta'),
        ejemplo: { ...oferta, publicada: false, cerradaEn: '2026-12-14T12:00:00.000Z', motivoCierre: 'sin_cupos' }, fallos: [400, 404] }) },
    '/ofertas/{id}/preguntas': { get: op('Ofertas · Analista', 'Sugiere preguntas de entrevista a partir de la oferta',
      { parametros: conId, salida: ref('Sugerencias'), fallos: [404] }) },
    '/gestion/postulaciones': { get: op('Postulaciones · Analista', 'Consulta postulaciones recibidas', { salida: lista('Postulacion') }) },
    '/gestion/postulaciones/{id}/cv': { get: op('Postulaciones · Analista', 'Descarga un CV privado', { parametros: conId, pdf: true, fallos: [404] }) },
    '/gestion/postulaciones/{id}/preguntas': { get: op('Postulaciones · Analista',
      'IA: sugiere preguntas de entrevista comparando el CV del postulante con la oferta',
      { parametros: conId, salida: ref('SugerenciasCv'), fallos: [404] }) },
    '/gestion/postulaciones/{id}/considerar-cv': { post: op('Postulaciones · Analista',
      'Marca el CV como considerado y registra el aviso de contacto', { parametros: conId, codigo: 204, fallos: [404] }) },
    '/gestion/postulaciones/{id}/reintentar-recepcion': { post: op('Postulaciones · Analista',
      'Reintenta el aviso de recepción si el envío falló', { parametros: conId, codigo: 204, fallos: [404] }) },
    '/gestion/postulaciones/{id}/solicitud': { post: {
      ...op('Postulaciones · Analista', 'Crea una solicitud de evaluación para la postulación',
        { parametros: conId, codigo: 201, salida: ref('Id'), ejemplo: { id: 15 }, fallos: [404] }),
      responses: { ...op('', '', { codigo: 201, salida: ref('Id'), fallos: [404] }).responses,
        200: { description: 'Solicitud ya vinculada', content: json(ref('Id'), { id: 15 }) } },
    } },
    '/candidatos': {
      get: op('Candidatos', 'Lista candidatos', { salida: lista('Candidato') }),
      post: op('Candidatos', 'Registra un candidato', { cuerpo: esquemaCandidato, ejemploCuerpo: candidato,
        codigo: 201, salida: ref('Candidato'), fallos: [400] }),
    },
    '/candidatos/{id}': {
      get: op('Candidatos', 'Consulta un candidato', { parametros: conId, salida: ref('Candidato'), fallos: [404] }),
      put: op('Candidatos', 'Actualiza un candidato', { parametros: conId, cuerpo: esquemaCandidato,
        ejemploCuerpo: candidato, salida: ref('Candidato'), fallos: [400, 404] }),
    },
    '/candidatos/{id}/documentos-drive': {
      get: op('Documentos · Analista', 'Consulta el expediente privado y su sincronización',
        { parametros: conId, salida: ref('ExpedienteDrive'), fallos: [404] }),
      post: op('Documentos · Analista', 'Adjunta un PDF y lo encola para Google Drive',
        { parametros: conId, codigo: 201, salida: ref('Id'), multipart: true, campoAdjunto: 'documento',
          cuerpo: formulario({ documento: { ...texto, format: 'binary' } }), fallos: [400, 404, 413] }),
    },
    '/candidatos/{id}/documentos-drive/sincronizar': { post: op('Documentos · Analista',
      'Prepara la carpeta privada, registra los CV y reintenta sincronizaciones fallidas',
      { parametros: conId, codigo: 204, fallos: [404] }) },
    '/candidatos/{id}/documentos-drive/{documentoId}/archivo': { get: op('Documentos · Analista',
      'Descarga el documento desde el panel privado', { parametros: [...conId,
        { name: 'documentoId', in: 'path', required: true, schema: id }], pdf: true, fallos: [404] }) },
    '/solicitudes': {
      get: op('Evaluación', 'Lista solicitudes con historial', { salida: lista('Solicitud') }),
      post: op('Evaluación', 'Crea una solicitud interna', { cuerpo: esquemaSolicitud, ejemploCuerpo: solicitud,
        codigo: 201, salida: ref('Solicitud'), fallos: [400] }),
    },
    '/solicitudes/{id}': {
      get: op('Evaluación', 'Consulta una solicitud y su evaluación', { parametros: conId,
        salida: { allOf: [ref('Solicitud'), formulario({ evaluacion: { allOf: [ref('Evaluacion')], nullable: true } })] }, fallos: [404] }),
      put: op('Evaluación', 'El analista actualiza responsable, fecha u observaciones', { parametros: conId,
        cuerpo: formulario({ responsableId: { ...id, nullable: true }, fechaEntrevista: { ...fecha, nullable: true },
          horaEntrevista: { ...hora, nullable: true }, duracionMinutos: duracion, observaciones: texto }, []),
        ejemploCuerpo: { responsableId: 3, fechaEntrevista: '2026-11-28', horaEntrevista: '10:30', duracionMinutos: 45 },
        salida: ref('Solicitud'), fallos: [400, 404] }),
    },
    '/solicitudes/{id}/etapa': { patch: op('Evaluación', 'El analista o evaluador responsable transita una etapa', { parametros: conId,
      cuerpo: formulario({ etapa: texto, comentario: texto }, ['etapa']), ejemploCuerpo: { etapa: 'agendada', comentario: 'Fecha confirmada' },
      salida: formulario({ solicitud: ref('Solicitud'), evaluacion: { allOf: [ref('Evaluacion')], nullable: true } }), fallos: [400, 404] }) },
    '/solicitudes/{id}/evaluacion': { put: op('Evaluación', 'Guarda la evaluación como profesional responsable', { parametros: conId,
      cuerpo: esquemaEvaluacion, ejemploCuerpo: evaluacion, salida: ref('Evaluacion'), fallos: [400, 404] }) },
    '/solicitudes/{id}/calendario/reintentar': { post: op('Evaluación · Analista',
      'Reintenta una sincronización fallida con Google Calendar', { parametros: conId, codigo: 204, fallos: [404] }) },
    '/solicitudes/evaluaciones': { get: op('Evaluación', 'Lista las evaluaciones registradas', { salida: lista('Evaluacion') }) },
    '/usuarios': {
      get: op('Equipo', 'Lista las cuentas internas (solo analistas)', { salida: lista('Perfil'), ejemplo: [perfil] }),
      post: op('Equipo', 'Crea una cuenta de analista o evaluador (solo analistas)', {
        cuerpo: formulario({ nombre: texto, email: { ...texto, format: 'email' }, rol: { type: 'string', enum: ['analista', 'evaluador'] },
          password: { ...texto, format: 'password', minLength: 8, maxLength: 72, description: 'Contraseña inicial: letras y números' } }),
        ejemploCuerpo: { nombre: 'Camila Rojas', email: 'camila.rojas@aquachile.cl', rol: 'evaluador', password: 'Inicial2026' },
        codigo: 201, salida: ref('Perfil'), ejemplo: { id: 2, nombre: 'Camila Rojas', email: 'camila.rojas@aquachile.cl', rol: 'evaluador' },
        fallos: [400, 409] }),
    },
    '/usuarios/evaluadores': { get: op('Evaluación', 'Lista profesionales disponibles para asignación', { salida: lista('Perfil') }) },
  },
};
