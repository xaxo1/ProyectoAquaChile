import { describe, expect, it, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { DataProvider } from './context/DataContext';

const analista = { id: 1, nombre: 'Paula Herrera', email: 'paula.herrera@demo.cl', rol: 'analista' };
const evaluador = { id: 2, nombre: 'Camila Rojas', email: 'camila.rojas@demo.cl', rol: 'evaluador' };
const fecha = '2026-11-28';
const oferta = {
  id: 1, cargo: 'Técnico de mantenimiento', familiaCargo: 'Técnico A', ubicacion: 'Planta Calbuco',
  modalidad: 'Presencial', cupos: 2, descripcion: 'Mantenimiento preventivo.', funciones: 'Revisar equipos.',
  requisitos: 'Formación técnica.', beneficios: 'Transporte de acercamiento.', sueldo: '$1.000.000',
  publicada: true, fechaPublicacion: fecha,
};
const persona = {
  id: 1, nombre: 'Isabel Fuentes', email: 'isabel@example.test', telefono: '+56911112222', cargo: oferta.cargo,
  familiaCargo: oferta.familiaCargo, ubicacion: oferta.ubicacion, origen: 'Externo', fechaRegistro: fecha,
};
const etapaInicial = { etapa: 'recibida', fecha, usuario: analista.nombre, comentario: 'Solicitud creada' };
const solicitud = {
  id: 1, candidatoId: 1, cargo: oferta.cargo, familiaCargo: oferta.familiaCargo, ubicacion: oferta.ubicacion,
  analista: analista.nombre, responsableId: null, etapa: 'recibida', fechaSolicitud: fecha, fechaEntrevista: null,
  observaciones: '', historial: [etapaInicial],
};
const postulacion = {
  id: 1, ofertaId: 1, candidatoId: 1, solicitudId: null, fecha: fecha + 'T12:00:00Z',
  nombre: persona.nombre, email: persona.email, telefono: persona.telefono, cargo: oferta.cargo,
  carpeta: 'isabel-fuentes-uuid-demo', nombreCv: 'cv-isabel.pdf',
};
const sugerencia = {
  modelo: 'Similitud TF-IDF con perfiles de competencia', criterio: 'Compara el contenido de la oferta.',
  limitacion: 'Revisa las preguntas.', sugerencias: [
    { tema: 'Mantenimiento técnico', pregunta: '¿Cómo verificaste el estado del equipo?', terminos: ['mantenimiento'] },
    { tema: 'Experiencia', pregunta: 'Describe una tarea del cargo.', terminos: [] },
  ],
};
const ir = (nombre) => userEvent.click(screen.getByRole('link', { name: nombre }));
const boton = (nombre) => screen.getByRole('button', { name: nombre });
// Las acciones secundarias de cada fila viven en el menú «⋯»
const menu = async (fila, accion, user = userEvent) => {
  await user.click(await screen.findByRole('button', { name: `Más acciones para ${fila}` }));
  await user.click(screen.getByRole('menuitem', { name: accion }));
};
const campo = (etiqueta) => screen.getByLabelText(etiqueta);
const titulo = (name) => screen.findByRole('heading', { name, level: 1 });
const dormirRespuesta = (status, datos) => ({ status, ok: status < 400, json: async () => datos });

function montar(ruta, peticiones, usuario = null) {
  const datos = {
    'GET /api/candidatos': [persona],
    'GET /api/solicitudes': [solicitud],
    'GET /api/solicitudes/evaluaciones': [],
    'GET /api/usuarios/evaluadores': [evaluador],
  };
  const fetch = vi.fn(async (url, opciones) => {
    const clave = opciones.method + ' ' + url;
    if (clave === 'GET /api/auth/perfil') return usuario
      ? dormirRespuesta(200, usuario) : dormirRespuesta(401, { error: 'Debes iniciar sesión.' });
    const procesar = peticiones[clave];
    if (procesar) return procesar(opciones, datos);
    if (clave === 'POST /api/auth/logout') return dormirRespuesta(204);
    if (Object.hasOwn(datos, clave)) return dormirRespuesta(200, datos[clave]);
    throw new Error('Petición inesperada: ' + clave);
  });
  vi.stubGlobal('fetch', fetch);
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <AuthProvider><DataProvider><App /></DataProvider></AuthProvider>
    </MemoryRouter>
  );
  return fetch;
}

async function llenarCandidato(user, datos, vista = screen) {
  await user.type(vista.getByLabelText('Nombre completo'), datos.nombre);
  await user.type(vista.getByLabelText('Correo electrónico'), datos.email);
  await user.type(vista.getByLabelText('Teléfono'), datos.telefono);
  await user.type(vista.getByLabelText('Cargo al que postula'), datos.cargo);
  await user.selectOptions(vista.getByLabelText('Familia de cargo'), datos.familiaCargo);
  await user.selectOptions(vista.getByLabelText('Ubicación del cargo'), datos.ubicacion);
  await user.click(vista.getByLabelText('Externo'));
}

describe('portal y administración', () => {
  it('filtra, abre la oferta y envía un PDF mediante el formulario público', async () => {
    let intentos = 0;
    const fetch = montar('/oportunidades', {
      'GET /api/publico/ofertas?q=&categoria=': () => dormirRespuesta(200, [oferta, { ...oferta, id: 2, cargo: 'Operario de planta' }]),
      'GET /api/publico/ofertas?q=&categoria=T%C3%A9cnico+A': () => dormirRespuesta(200, [oferta]),
      'GET /api/publico/ofertas?q=ausente&categoria=T%C3%A9cnico+A': () => dormirRespuesta(200, []),
      'GET /api/publico/ofertas/1': () => dormirRespuesta(200, oferta),
      'POST /api/postulaciones': ({ body }) => {
        expect(body.get('ofertaId')).toBe('1');
        expect(body.get('email')).toBe(persona.email);
        expect(body.get('cv').name).toBe('cv.pdf');
        return ++intentos === 1 ? dormirRespuesta(400, { error: 'Revisa el archivo.', errores: { cv: 'PDF inválido.' } })
          : dormirRespuesta(201, { id: 42 });
      },
    });
    const user = userEvent.setup();
    await titulo('Oportunidades laborales');
    expect(await screen.findByText('2 ofertas disponibles')).toBeInTheDocument();
    await user.selectOptions(campo('Categoría'), oferta.familiaCargo);
    expect(await screen.findByText('1 oferta disponible')).toBeInTheDocument();
    await user.type(campo('Buscar ofertas'), 'ausente');
    await user.click(boton('Buscar'));
    expect(await screen.findByText('No hay ofertas para esta búsqueda.')).toBeInTheDocument();
    await user.clear(campo('Buscar ofertas'));
    await user.click(boton('Buscar'));
    await user.click(await screen.findByRole('link', { name: 'Ver oferta de ' + oferta.cargo }));
    await titulo(oferta.cargo);
    expect(screen.getByText(oferta.sueldo)).toBeInTheDocument();
    await ir('Postular');
    await titulo('Postula a esta oferta');
    await user.click(boton('Confirmar postulación'));
    expect(screen.getByText('Adjunta tu CV en PDF.')).toBeInTheDocument();
    await user.type(campo('Nombre completo'), persona.nombre);
    await user.type(campo('Correo electrónico'), persona.email);
    await user.type(campo('Teléfono de contacto'), persona.telefono);
    await user.upload(campo('CV en PDF'), new File(['%PDF-1.4'], 'cv.pdf', { type: 'application/pdf' }));
    await user.click(boton('Confirmar postulación'));
    expect(await screen.findByText('Revisa el archivo.')).toBeInTheDocument();
    await user.click(boton('Confirmar postulación'));
    await titulo('Postulación recibida');
    expect(screen.getByText(/Folio 42/)).toBeInTheDocument();
    expect(fetch.mock.calls.filter(([url]) => url === '/api/postulaciones')).toHaveLength(2);
    await ir('Ver otras oportunidades');
    await titulo('Oportunidades laborales');
  });

  it('muestra la oferta inexistente y recupera una búsqueda luego de un fallo de conexión', async () => {
    let consultas = 0;
    montar('/oportunidades/999', {
      'GET /api/publico/ofertas/999': () => dormirRespuesta(404, { error: 'Oferta no encontrada.' }),
      'GET /api/publico/ofertas?q=&categoria=': () => {
        if (++consultas === 1) throw new Error('No hay red');
        return dormirRespuesta(200, [oferta]);
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Oferta no encontrada.');
    await ir('Volver a oportunidades');
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar');
    await userEvent.click(boton('Reintentar'));
    expect(await screen.findByText('1 oferta disponible')).toBeInTheDocument();
  });

  it('crea, modifica y publica ofertas, consulta la IA y confirma la eliminación', async () => {
    let ofertas = [];
    let guardar = 0;
    let consultaIa = 0;
    montar('/ofertas', {
      'GET /api/ofertas': () => dormirRespuesta(200, ofertas),
      'GET /api/ofertas/1': () => dormirRespuesta(200, ofertas[0]),
      'GET /api/ofertas/1/preguntas': () => ++consultaIa === 1
        ? dormirRespuesta(500, { error: 'El modelo no respondió.' }) : dormirRespuesta(200, sugerencia),
      'POST /api/ofertas': ({ body }) => {
        if (++guardar === 1) return dormirRespuesta(400, { error: 'Revisa la oferta.', errores: { cargo: 'Campo inválido.' } });
        ofertas = [{ ...JSON.parse(body), id: 1, publicada: false, fechaPublicacion: null }];
        return dormirRespuesta(201, ofertas[0]);
      },
      'PUT /api/ofertas/1': ({ body }) => {
        ofertas = [{ ...ofertas[0], ...JSON.parse(body) }];
        return dormirRespuesta(200, ofertas[0]);
      },
      'PATCH /api/ofertas/1/publicacion': ({ body }) => {
        ofertas = [{ ...ofertas[0], ...JSON.parse(body), fechaPublicacion: fecha }];
        return dormirRespuesta(200, ofertas[0]);
      },
      'DELETE /api/ofertas/1': () => {
        ofertas = [];
        return dormirRespuesta(204);
      },
    }, analista);
    const user = userEvent.setup();
    await titulo('Ofertas laborales');
    await screen.findByText('Aún no hay ofertas registradas.');
    await ir('Nueva oferta');
    await titulo('Nueva oferta');
    await user.click(boton('Crear borrador'));
    expect(campo('Cargo')).toHaveAttribute('aria-invalid', 'true');

    for (const [label, valor] of [
      ['Cargo', 'Técnico'], ['Ubicación', 'Calbuco'], ['Sueldo o rango salarial', '$950.000'],
      ['Descripción', 'Vacante'], ['Funciones principales', 'Inspección'], ['Requisitos', 'Mantención'], ['Beneficios', 'Bus'],
    ]) await user.type(campo(label), valor);
    await user.selectOptions(campo('Categoría'), 'Técnico A');
    await user.selectOptions(campo('Modalidad'), 'Presencial');
    await user.clear(campo('Cupos'));
    await user.type(campo('Cupos'), '2');
    await user.click(boton('Crear borrador'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Revisa la oferta.');
    await user.click(boton('Crear borrador'));
    await titulo('Ofertas laborales');
    await screen.findByText('Borrador');
    await user.click(boton('Publicar'));
    expect(await screen.findByText('Oferta publicada.')).toBeInTheDocument();
    await screen.findByText('Publicada');
    await ir('Editar');
    await titulo('Editar oferta');
    await user.click(boton('Sugerir preguntas con IA'));
    expect(await screen.findByText('El modelo no respondió.')).toBeInTheDocument();
    await user.click(boton('Sugerir preguntas con IA'));
    expect(await screen.findByText('Mantenimiento técnico')).toBeInTheDocument();
    await user.clear(campo('Cargo'));
    await user.type(campo('Cargo'), 'Técnico eléctrico');
    await user.click(boton('Guardar cambios'));
    await titulo('Ofertas laborales');
    await screen.findByRole('rowheader', { name: /Técnico eléctrico/ });
    await menu('Técnico eléctrico', 'Despublicar', user);
    await screen.findByText('Despublicada');
    await menu('Técnico eléctrico', 'Eliminar', user);
    await user.click(boton('Cancelar'));
    await menu('Técnico eléctrico', 'Eliminar', user);
    await user.click(boton('Confirmar eliminación'));
    expect(await screen.findByText('Oferta eliminada.')).toBeInTheDocument();
  }, 15000);

  it('cierra una oferta indicando el motivo y la reabre', async () => {
    let oferta = { id: 1, cargo: 'Operario de planta', familiaCargo: 'Operario', ubicacion: 'Puerto Montt', modalidad: 'Presencial',
      cupos: 2, postulaciones: 3, publicada: true, fechaPublicacion: fecha, cerradaEn: null, motivoCierre: null };
    const cuerpos = [];
    montar('/ofertas', {
      'GET /api/ofertas': () => dormirRespuesta(200, [oferta]),
      'PATCH /api/ofertas/1/cierre': ({ body }) => {
        const { motivo } = JSON.parse(body);
        cuerpos.push(motivo);
        oferta = { ...oferta, motivoCierre: motivo, cerradaEn: motivo ? '2026-12-14T12:00:00Z' : null,
          publicada: motivo ? false : oferta.publicada };
        return dormirRespuesta(200, oferta);
      },
    }, analista);
    const user = userEvent.setup();
    expect(await screen.findByText('3 postulaciones')).toBeInTheDocument();
    await menu('Operario de planta', 'Cerrar oferta', user);
    expect(screen.getByRole('radio', { name: 'Falta de cupos' })).toBeChecked();
    await user.click(boton('Cancelar'));
    expect(screen.queryByText(/¿Cerrar la oferta/)).not.toBeInTheDocument();
    await menu('Operario de planta', 'Cerrar oferta', user);
    await user.click(screen.getByRole('radio', { name: 'Decisión administrativa' }));
    await user.click(boton('Confirmar cierre'));
    expect(await screen.findByText('Oferta cerrada: decisión administrativa.')).toBeInTheDocument();
    expect(await screen.findByText('Cerrada')).toBeInTheDocument();
    expect(screen.getByText('Decisión administrativa')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Más acciones para Operario de planta' }));
    expect(screen.queryByRole('menuitem', { name: 'Eliminar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Cerrar oferta' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(boton('Reabrir'));
    expect(await screen.findByText('Oferta reabierta. Puedes publicarla de nuevo.')).toBeInTheDocument();
    expect(cuerpos).toEqual(['administrativa', null]);
  });

  it('muestra el tutorial guiado la primera vez y permite volver a verlo', async () => {
    localStorage.removeItem('aquachile:tutorial:v1:1');
    const rectOriginal = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      return this.dataset?.tutorial === '/ofertas'
        ? { top: 10, bottom: 40, left: 500, right: 600, width: 100, height: 30 } : rectOriginal.call(this);
    });
    montar('/', {}, analista);
    const user = userEvent.setup();
    const dialogo = await screen.findByRole('dialog', { name: 'Hola, Paula' });
    expect(dialogo).toHaveTextContent('Paso 1 de 8');
    await user.click(boton('Comenzar'));
    expect(screen.getByRole('dialog', { name: 'Panel' })).toBeInTheDocument();
    await user.click(boton('Siguiente'));
    expect(screen.getByRole('dialog', { name: '1. Publica la oferta' }).style.top).toBe('52px');
    await user.click(boton('Anterior'));
    expect(screen.getByRole('dialog', { name: 'Panel' })).toBeInTheDocument();
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowLeft}');
    expect(screen.getByRole('dialog', { name: '1. Publica la oferta' })).toBeInTheDocument();
    for (let i = 0; i < 5; i += 1) await user.click(boton('Siguiente'));
    expect(screen.getByRole('dialog', { name: 'Siempre disponible' })).toHaveTextContent('Paso 8 de 8');
    await user.click(boton('Terminar'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(localStorage.getItem('aquachile:tutorial:v1:1')).toBe('visto');

    await user.click(boton('Tutorial'));
    expect(screen.getByRole('dialog', { name: 'Hola, Paula' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(boton('Tutorial'));
    await user.click(boton('Omitir tutorial'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('adapta el tutorial al evaluador', async () => {
    localStorage.removeItem('aquachile:tutorial:v1:2');
    montar('/', {}, evaluador);
    expect(await screen.findByRole('dialog', { name: 'Hola, Camila' })).toHaveTextContent('Paso 1 de 5');
    await userEvent.click(boton('Comenzar'));
    await userEvent.click(boton('Siguiente'));
    expect(screen.getByRole('dialog', { name: 'Tus evaluaciones' })).toHaveTextContent('Google Meet');
  });

  it('limita la gestión a analistas y cierra la sesión desde el menú', async () => {
    montar('/ofertas', {}, evaluador);
    expect(await screen.findByRole('alert')).toHaveTextContent('reservada para analistas');
    expect(screen.queryByRole('link', { name: 'Ofertas' })).not.toBeInTheDocument();
    await userEvent.click(boton('Abrir menú'));
    expect(boton('Abrir menú')).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(boton('Salir'));
    await titulo('Iniciar sesión');
    expect(screen.getByRole('link', { name: 'Ver oportunidades laborales' })).toBeInTheDocument();
  });

  it('descarga con una ruta privada e inicia la evaluación desde una postulación', async () => {
    let intentos = 0;
    montar('/postulaciones', {
      'GET /api/gestion/postulaciones': () => dormirRespuesta(200, [postulacion]),
      'POST /api/gestion/postulaciones/1/solicitud': () => ++intentos === 1
        ? dormirRespuesta(500, { error: 'La solicitud no pudo crearse.' }) : dormirRespuesta(201, { id: 1 }),
    }, analista);
    await titulo('Postulaciones recibidas');
    const descarga = await screen.findByRole('link', { name: 'Descargar CV' });
    expect(descarga).toHaveAttribute('href', '/api/gestion/postulaciones/1/cv');
    expect(descarga).toHaveAttribute('download', 'cv-isabel.pdf');
    await userEvent.click(boton('Crear solicitud'));
    expect(await screen.findByRole('alert')).toHaveTextContent('La solicitud no pudo crearse.');
    await userEvent.click(boton('Crear solicitud'));
    await titulo(persona.nombre);
    expect(await screen.findByText('Solicitud vinculada a la postulación.')).toBeInTheDocument();
    expect(boton('Pasar a entrevista agendada')).toBeDisabled();
  });

  it('pide confirmación al analista y muestra el estado del correo', async () => {
    let aviso = { ...postulacion, correoRecepcion: 'fallo', correoDisponible: true };
    const fetch = montar('/postulaciones', {
      'GET /api/gestion/postulaciones': () => dormirRespuesta(200, [aviso]),
      'POST /api/gestion/postulaciones/1/considerar-cv': () => {
        aviso = { ...aviso, cvConsideradoEn: fecha, correoCvConsiderado: 'pendiente' };
        return dormirRespuesta(204);
      },
      'POST /api/gestion/postulaciones/1/reintentar-recepcion': () => {
        aviso = { ...aviso, correoRecepcion: 'pendiente' };
        return dormirRespuesta(204);
      },
    }, analista);
    const user = userEvent.setup();
    expect(await screen.findByRole('button', { name: `Más acciones para ${postulacion.nombre}` }))
      .toHaveClass('aq-menu__boton--aviso');
    await menu(postulacion.nombre, 'Considerar CV y avisar', user);
    await user.click(boton('Cancelar'));
    expect(fetch.mock.calls.some(([url]) => url.endsWith('considerar-cv'))).toBe(false);
    await menu(postulacion.nombre, 'Considerar CV y avisar', user);
    await user.click(boton('Confirmar aviso'));
    expect(await screen.findByText('CV considerado: En cola')).toBeInTheDocument();
    await menu(postulacion.nombre, 'Reintentar recepción', user);
    expect(await screen.findByText('Recepción: En cola')).toBeInTheDocument();
  });

  it('sugiere preguntas con IA a partir del CV y exige revisión humana', async () => {
    const preguntasCv = {
      modelo: 'Comparación de CV y oferta con similitud TF-IDF', criterio: 'Busca en el CV los términos de la oferta.',
      limitacion: 'El porcentaje es orientativo y no decide la contratación.', cvLeido: true,
      adecuacion: { porcentaje: 60, encontrados: ['mantenimiento', 'equipos'], faltantes: ['licencia'] },
      sugerencias: [
        { tipo: 'experiencia', tema: 'Experiencia', pregunta: 'En tu CV indicas: «Inspección de equipos». ¿Qué hiciste tú personalmente?',
          fundamento: 'Línea del CV con términos de la oferta.', terminos: ['equipos'] },
        { tipo: 'brecha', tema: 'Brecha', pregunta: 'La oferta menciona licencia, pero tu CV no lo hace.',
          fundamento: 'Términos de la oferta ausentes en el CV.', terminos: ['licencia'] },
      ],
    };
    montar('/postulaciones', {
      'GET /api/gestion/postulaciones': () => dormirRespuesta(200, [{ ...postulacion, correoDisponible: true, proveedorCorreo: 'Gmail' }]),
      'GET /api/gestion/postulaciones/1/preguntas': () => dormirRespuesta(200, preguntasCv),
    }, analista);
    const user = userEvent.setup();
    expect(await screen.findByText('Envío por Gmail')).toBeInTheDocument();
    await menu(postulacion.nombre, 'Preguntas con IA según CV', user);
    const panel = await screen.findByRole('region', { name: 'Preguntas sugeridas según el CV' });
    expect(await within(panel).findByText(/En tu CV indicas: «Inspección de equipos»/)).toBeInTheDocument();
    expect(within(panel).getByText('Coincidencia orientativa con la oferta: 60%')).toBeInTheDocument();
    expect(within(panel).getByText('No aparecen en el CV: licencia')).toBeInTheDocument();
    expect(within(panel).getByText('Revisión humana obligatoria.')).toBeInTheDocument();
    expect(within(panel).getByText('Requisito no mencionado en el CV')).toBeInTheDocument();
    await user.click(within(panel).getByText('Cómo se generan estas preguntas'));
    expect(within(panel).getByText('El porcentaje es orientativo y no decide la contratación.')).toBeInTheDocument();
    await user.click(boton('Cerrar preguntas'));
    expect(screen.queryByRole('region', { name: 'Preguntas sugeridas según el CV' })).not.toBeInTheDocument();
  });

  it('avisa si el CV no tiene texto legible y muestra errores del servidor', async () => {
    const otra = { ...postulacion, id: 2, nombre: 'Tomás Rivas' };
    montar('/postulaciones', {
      'GET /api/gestion/postulaciones': () => dormirRespuesta(200, [{ ...postulacion, correoDisponible: false }, otra]),
      'GET /api/gestion/postulaciones/1/preguntas': () => dormirRespuesta(200, {
        modelo: 'M', criterio: 'C', limitacion: 'L', cvLeido: false, adecuacion: null,
        aviso: 'No se pudo leer texto en el CV (por ejemplo, si es un documento escaneado).',
        sugerencias: [{ tipo: 'oferta', tema: 'Experiencia en el cargo', pregunta: 'Describe una tarea del cargo.', fundamento: 'Basada solo en la oferta.', terminos: [] }],
      }),
      'GET /api/gestion/postulaciones/2/preguntas': () => dormirRespuesta(404, { error: 'Postulación no encontrada.' }),
    }, analista);
    const user = userEvent.setup();
    expect(await screen.findByText('Correo sin configurar (quedan en cola)')).toBeInTheDocument();
    await menu(postulacion.nombre, 'Preguntas con IA según CV', user);
    expect(await screen.findByText(/documento escaneado/)).toBeInTheDocument();
    expect(screen.getByText('Basada en la oferta')).toBeInTheDocument();
    await menu('Tomás Rivas', 'Preguntas con IA según CV', user);
    expect(await screen.findByText('Postulación no encontrada.')).toBeInTheDocument();
  });

  it('sincroniza el expediente y admite un PDF privado', async () => {
    let expediente = { disponible: true, carpeta: null, documentos: [] };
    montar('/candidatos/1', {
      'GET /api/candidatos/1/documentos-drive': () => dormirRespuesta(200, expediente),
      'POST /api/candidatos/1/documentos-drive/sincronizar': () => {
        expediente = { ...expediente, carpeta: { estado: 'enviado', url: 'https://drive.google.com/drive/folders/prueba' } };
        return dormirRespuesta(204);
      },
      'POST /api/candidatos/1/documentos-drive': ({ body }) => {
        expect(body.get('documento').name).toBe('informe.pdf');
        expediente = { ...expediente, documentos: [{ id: 4, nombre: 'informe.pdf', estado: 'pendiente' }] };
        return dormirRespuesta(201, { id: 4 });
      },
    }, analista);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Ver carpeta y documentos' }));
    await user.click(await screen.findByRole('button', { name: 'Preparar carpeta privada' }));
    expect(await screen.findByRole('link', { name: 'Abrir carpeta en Google Drive' }))
      .toHaveAttribute('href', 'https://drive.google.com/drive/folders/prueba');
    await user.click(boton('Adjuntar documento'));
    expect(screen.getByRole('alert')).toHaveTextContent('Selecciona un documento PDF.');
    await user.upload(campo('Documento PDF'), new File(['%PDF-1.4'], 'informe.pdf', { type: 'application/pdf' }));
    await user.click(boton('Adjuntar documento'));
    expect(await screen.findByRole('link', { name: 'informe.pdf' }))
      .toHaveAttribute('href', '/api/candidatos/1/documentos-drive/4/archivo');
  });

  it('expone el estado de la citación y permite reintentar', async () => {
    let agendada = { ...solicitud, responsableId: 2, etapa: 'agendada', fechaEntrevista: fecha, estadoCalendario: 'fallo',
      horaEntrevista: '10:30', duracionMinutos: 45, zonaEntrevista: 'America/Santiago', calendarioDisponible: true };
    montar('/solicitudes/1', {
      'GET /api/solicitudes': () => dormirRespuesta(200, [agendada]),
      'POST /api/solicitudes/1/calendario/reintentar': () => {
        agendada = { ...agendada, estadoCalendario: 'enviado', urlCalendario: 'https://calendar.google.com/calendar/event?eid=fi',
          urlMeet: 'https://meet.google.com/abc-defg-hij' };
        return dormirRespuesta(204);
      },
    }, analista);
    const user = userEvent.setup();
    await titulo(persona.nombre);
    expect(await screen.findByText('10:30 · America/Santiago · 45 min')).toBeInTheDocument();
    await user.click(boton('Reintentar invitación'));
    expect(await screen.findByRole('link', { name: 'Abrir en Calendar' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Unirse a Google Meet' })).toHaveAttribute('href', 'https://meet.google.com/abc-defg-hij');
    expect(screen.getByText('https://meet.google.com/abc-defg-hij')).toBeInTheDocument();
  });
});

describe('seguimiento interno', () => {
  it('filtra el panel y registra un candidato con su solicitud desde el modal', async () => {
    const nuevo = { ...persona, id: 3, nombre: 'Mario Báez', email: 'mario@example.test' };
    let intentos = 0;
    montar('/', {
      'POST /api/candidatos': () => ++intentos === 1
        ? dormirRespuesta(400, { error: 'Error de validación del candidato.' }) : dormirRespuesta(201, nuevo),
      'POST /api/solicitudes': ({ body }) => dormirRespuesta(201, { ...solicitud, ...JSON.parse(body), id: 3 }),
    }, analista);
    const user = userEvent.setup();
    await titulo('Panel de evaluaciones');
    await user.click(boton(/Evaluación recibida/));
    await user.type(campo('Buscar'), 'ausente');
    await user.selectOptions(campo('Familia de cargo'), 'Técnico A');
    expect(screen.getByText('0 de 1 solicitudes')).toBeInTheDocument();
    await user.click(boton('Limpiar'));
    expect(screen.getByText('1 de 1 solicitudes')).toBeInTheDocument();

    await user.click(boton('Registrar candidato'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(boton('Registrar candidato'));
    const dialogo = within(screen.getByRole('dialog'));
    await user.click(dialogo.getByRole('button', { name: 'Registrar candidato' }));
    expect(dialogo.getByText('Ingresa el nombre del candidato.')).toBeInTheDocument();
    await llenarCandidato(user, nuevo, dialogo);
    const interruptor = screen.getByRole('switch');
    await user.click(interruptor);
    expect(screen.queryByLabelText('Analista que solicita')).not.toBeInTheDocument();
    await user.click(interruptor);
    await user.selectOptions(campo('Evaluador responsable'), '2');
    await user.click(dialogo.getByRole('button', { name: 'Registrar candidato' }));
    expect(await dialogo.findByRole('alert')).toHaveTextContent('Error de validación');
    await user.click(dialogo.getByRole('button', { name: 'Registrar candidato' }));
    expect(await screen.findByText(/Mario Báez quedó registrado/)).toBeInTheDocument();
    await user.click(boton('Cerrar aviso'));
    expect(await screen.findByRole('link', { name: nuevo.nombre })).toBeInTheDocument();
  }, 15000);

  it('gestiona fichas, búsqueda y nueva solicitud interna', async () => {
    const nuevo = { ...persona, id: 8, nombre: 'Rosa Pinto', email: 'rosa@example.test' };
    let intentos = 0;
    montar('/candidatos', {
      'POST /api/candidatos': () => ++intentos === 1
        ? dormirRespuesta(400, { error: 'Verifica los datos de Rosa.' }) : dormirRespuesta(201, nuevo),
      'PUT /api/candidatos/8': ({ body }) => dormirRespuesta(200, { ...nuevo, ...JSON.parse(body) }),
      'POST /api/solicitudes': ({ body }) => dormirRespuesta(201, { ...solicitud, ...JSON.parse(body), id: 8 }),
    }, analista);
    const user = userEvent.setup();
    await titulo('Candidatos');
    await user.type(screen.getByRole('searchbox'), 'no coincide');
    await user.selectOptions(campo('Familia de cargo'), 'Técnico A');
    await user.selectOptions(campo('Origen'), 'Externo');
    expect(screen.getByText('No hay candidatos que coincidan con la búsqueda.')).toBeInTheDocument();
    await ir(/Nuevo candidato|Registrar candidato/);
    await titulo(/Registrar candidato|Nuevo candidato/);
    const guardar = () => boton(/Guardar|Registrar candidato/);
    await user.click(guardar());
    await llenarCandidato(user, nuevo);
    await user.click(guardar());
    expect(await screen.findByRole('alert')).toHaveTextContent('Verifica los datos de Rosa.');
    await user.click(guardar());
    await titulo(nuevo.nombre);
    expect(screen.getByText('Este candidato aún no tiene solicitudes.')).toBeInTheDocument();
    await ir('Editar');
    await titulo(/Editar candidato/);
    await user.clear(campo('Cargo al que postula'));
    await user.type(campo('Cargo al que postula'), 'Técnica eléctrica');
    await user.click(guardar());
    await titulo(nuevo.nombre);
    expect(screen.getByText('Técnica eléctrica')).toBeInTheDocument();
    await ir('Nueva solicitud');
    await titulo('Nueva solicitud');
    expect(campo('Candidato')).toHaveValue('8');
    await user.selectOptions(campo('Candidato'), '1');
    await user.selectOptions(campo('Evaluador responsable'), '2');
    await user.type(campo(/Observaciones/), 'Caso de prueba.');
    await user.click(boton('Crear solicitud'));
    await titulo(persona.nombre);
    await ir('Solicitudes');
    await titulo('Solicitudes');
    await user.type(screen.getByRole('searchbox'), 'no coincide');
    await user.selectOptions(campo('Etapa'), 'recibida');
    await user.selectOptions(campo('Familia de cargo'), 'Técnico A');
    await user.selectOptions(campo('Responsable'), '2');
    expect(screen.getByText('0 de 2 solicitudes')).toBeInTheDocument();
    await user.click(boton('Limpiar'));
    expect(screen.getByText('2 de 2 solicitudes')).toBeInTheDocument();
  }, 15000);

  it('asigna entrevista y cambia etapas, incluidas las validaciones del servidor', async () => {
    const actual = { ...solicitud };
    let escritura = 0;
    montar('/solicitudes/1', {
      'PUT /api/solicitudes/1': ({ body }) => {
        if (++escritura === 1) return dormirRespuesta(400, { error: 'Fecha no disponible.' });
        Object.assign(actual, JSON.parse(body));
        return dormirRespuesta(200, { ...actual });
      },
      'PATCH /api/solicitudes/1/etapa': ({ body }) => {
        actual.etapa = JSON.parse(body).etapa;
        actual.historial = [...actual.historial, { ...etapaInicial, etapa: actual.etapa, comentario: 'Etapa cambiada' }];
        return dormirRespuesta(200, { solicitud: { ...actual }, evaluacion: null });
      },
    }, analista);
    const user = userEvent.setup();
    await titulo(persona.nombre);
    await user.selectOptions(campo('Evaluador responsable'), '2');
    fireEvent.change(campo('Fecha de entrevista'), { target: { value: fecha } });
    await user.type(campo(/Observaciones de la solicitud/), 'Caso de prueba.');
    await user.click(boton('Guardar'));
    expect(await screen.findByText('Fecha no disponible.')).toBeInTheDocument();
    await user.click(boton('Guardar'));
    const avanzar = boton('Pasar a entrevista agendada');
    expect(avanzar).toBeEnabled();
    await user.type(campo(/Comentario/), 'Fecha confirmada');
    await user.click(avanzar);
    await user.click(await screen.findByRole('button', { name: 'Pasar a entrevista realizada' }));
    expect(boton('Pasar a informe enviado')).toBeDisabled();
    expect(screen.getByText('El evaluador responsable aún no registra la evaluación.')).toBeInTheDocument();
    await ir('Ver ficha del candidato');
    await titulo(persona.nombre);
    expect(screen.getByRole('link', { name: oferta.cargo })).toBeInTheDocument();
  });

  it('permite que el evaluador responsable registre y finalice el caso', async () => {
    const realizada = { ...solicitud, responsableId: 2, fechaEntrevista: fecha, etapa: 'realizada' };
    const evaluacion = { id: 1, solicitudId: 1, estado: 'En proceso' };
    let intentos = 0;
    montar('/solicitudes/1', {
      'GET /api/solicitudes': () => dormirRespuesta(200, [realizada]),
      'PUT /api/solicitudes/1/evaluacion': ({ body }) => {
        if (++intentos === 1) return dormirRespuesta(400, { error: 'Revisa el informe.' });
        Object.assign(evaluacion, JSON.parse(body));
        return dormirRespuesta(200, { ...evaluacion });
      },
      'PATCH /api/solicitudes/1/etapa': () => dormirRespuesta(200,
        { solicitud: { ...realizada, etapa: 'enviado' }, evaluacion: { ...evaluacion, estado: 'Finalizada' } }),
    }, evaluador);
    const user = userEvent.setup();
    await titulo(persona.nombre);
    await user.click(boton('Guardar evaluación'));
    expect(screen.getByText('Selecciona un resultado.')).toBeInTheDocument();
    await user.selectOptions(campo('Resultado'), 'Recomendado');
    await user.type(campo('Observaciones de la entrevista'), 'Describe con claridad la seguridad industrial.');
    await user.click(boton('Guardar evaluación'));
    expect(await screen.findByText('Revisa el informe.')).toBeInTheDocument();
    await user.click(boton('Guardar evaluación'));
    await screen.findByRole('button', { name: 'Actualizar evaluación' });
    await user.click(boton('Pasar a informe enviado'));
    expect(await screen.findByText('Estado: Finalizada')).toBeInTheDocument();
  });

  it('recupera una carga de datos fallida y muestra errores al cerrar sesión', async () => {
    let intentos = 0;
    montar('/', {
      'GET /api/candidatos': () => ++intentos === 1
        ? dormirRespuesta(500, { error: 'Datos no disponibles.' }) : dormirRespuesta(200, [persona]),
      'POST /api/auth/logout': () => dormirRespuesta(500, { error: 'No se pudo cerrar la sesión.' }),
    }, analista);
    expect(await screen.findByRole('alert')).toHaveTextContent('Datos no disponibles.');
    await userEvent.click(boton('Reintentar'));
    await titulo('Panel de evaluaciones');
    await userEvent.click(boton('Salir'));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cerrar la sesión.');
  });

  it('redirige al login si se revoca la sesión y muestra una ruta inexistente', async () => {
    const vista = montar('/no-existe', {}, analista);
    expect(await screen.findByText('La página que buscas no existe.')).toBeInTheDocument();
    vista.mockImplementationOnce(async () => dormirRespuesta(401, { error: 'Sesión revocada.' }));
    await ir('Ofertas');
    await titulo('Iniciar sesión');
    expect(screen.getByText('Tu sesión expiró. Vuelve a ingresar.')).toBeInTheDocument();
  });
});

describe('cuentas del equipo', () => {
  it('el analista crea una cuenta con validaciones y ve el correo repetido', async () => {
    const user = userEvent.setup();
    const cuerpos = [];
    montar('/', {
      'GET /api/usuarios': () => dormirRespuesta(200, [analista, evaluador]),
      'POST /api/usuarios': (opciones) => {
        const cuerpo = JSON.parse(opciones.body);
        cuerpos.push(cuerpo);
        return cuerpo.email === 'camila.rojas@demo.cl'
          ? dormirRespuesta(409, { error: 'Ya existe una cuenta con ese correo.', errores: { email: 'Ya existe una cuenta con ese correo.' } })
          : dormirRespuesta(201, { id: 9, nombre: cuerpo.nombre, email: cuerpo.email, rol: cuerpo.rol });
      },
    }, analista);
    await userEvent.click(await screen.findByRole('link', { name: 'Equipo' }));
    await titulo('Equipo');
    expect(await screen.findByRole('cell', { name: 'camila.rojas@demo.cl' })).toBeInTheDocument();

    await user.click(boton('Crear cuenta'));
    expect(screen.getByText('Ingresa el nombre completo.')).toBeInTheDocument();
    expect(cuerpos).toHaveLength(0);

    await user.type(campo('Nombre completo'), 'Josefa Pérez');
    await user.type(campo('Correo'), 'camila.rojas@demo.cl');
    await user.type(campo('Contraseña inicial'), 'soloLetras');
    await user.click(boton('Crear cuenta'));
    expect(screen.getByText('Combina letras y números.')).toBeInTheDocument();
    await user.type(campo('Contraseña inicial'), '1');
    await user.click(boton('Crear cuenta'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe una cuenta con ese correo.');

    await user.clear(campo('Correo'));
    await user.type(campo('Correo'), 'josefa@aquachile.test');
    await user.selectOptions(campo('Rol'), 'analista');
    await user.click(boton('Crear cuenta'));
    expect(await screen.findByRole('status')).toHaveTextContent('Cuenta creada para Josefa Pérez');
    expect(screen.getByRole('cell', { name: 'josefa@aquachile.test' })).toBeInTheDocument();
    expect(cuerpos.at(-1)).toEqual({ nombre: 'Josefa Pérez', email: 'josefa@aquachile.test', rol: 'analista', password: 'soloLetras1' });
    expect(campo('Nombre completo')).toHaveValue('');
  });

  it('muestra el error de carga del equipo y permite reintentar', async () => {
    let intentos = 0;
    montar('/equipo', {
      'GET /api/usuarios': () => (++intentos === 1
        ? dormirRespuesta(500, { error: 'Ocurrió un error en el servidor.' })
        : dormirRespuesta(200, [analista])),
    }, analista);
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('cell', { name: analista.email })).toBeInTheDocument();
  });

  it('oculta Equipo al evaluador y cambia la contraseña desde Mi cuenta', async () => {
    const user = userEvent.setup();
    const cuerpos = [];
    montar('/', {
      'PUT /api/auth/password': (opciones) => {
        const cuerpo = JSON.parse(opciones.body);
        cuerpos.push(cuerpo);
        if (cuerpo.actual === 'Mala2026x') {
          return dormirRespuesta(400, { error: 'La contraseña actual no es correcta.', errores: { actual: 'La contraseña actual no es correcta.' } });
        }
        if (cuerpo.actual === 'Caida2026x') return dormirRespuesta(500, { error: 'Ocurrió un error en el servidor.' });
        return dormirRespuesta(204);
      },
    }, evaluador);
    await user.click(await screen.findByRole('link', { name: /Camila Rojas/ }));
    expect(screen.queryByRole('link', { name: 'Equipo' })).not.toBeInTheDocument();
    await titulo('Mi cuenta');

    await user.type(campo('Contraseña actual'), 'Mala2026x');
    await user.type(campo('Nueva contraseña'), 'Segura2026x');
    await user.type(campo('Repite la nueva contraseña'), 'Distinta2026x');
    await user.click(boton('Cambiar contraseña'));
    expect(screen.getByText('Las contraseñas no coinciden.')).toBeInTheDocument();
    expect(cuerpos).toHaveLength(0);

    await user.clear(campo('Repite la nueva contraseña'));
    await user.type(campo('Repite la nueva contraseña'), 'Segura2026x');
    await user.click(boton('Cambiar contraseña'));
    expect(await screen.findByText('La contraseña actual no es correcta.')).toBeInTheDocument();
    expect(campo('Contraseña actual')).toHaveClass('is-invalid');

    await user.clear(campo('Contraseña actual'));
    await user.type(campo('Contraseña actual'), 'Caida2026x');
    await user.click(boton('Cambiar contraseña'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ocurrió un error en el servidor.');

    await user.clear(campo('Contraseña actual'));
    await user.type(campo('Contraseña actual'), 'Actual2026x');
    await user.click(boton('Cambiar contraseña'));
    expect(await screen.findByRole('status')).toHaveTextContent('Contraseña actualizada');
    expect(cuerpos.at(-1)).toEqual({ actual: 'Actual2026x', nueva: 'Segura2026x' });
    expect(campo('Nueva contraseña')).toHaveValue('');
  });
});
