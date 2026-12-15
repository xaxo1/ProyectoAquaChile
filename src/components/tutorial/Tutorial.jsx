import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';

/** Evento que abre el tutorial desde cualquier parte (botón «Tutorial» de la barra superior). */
export const EVENTO_TUTORIAL = 'aquachile:tutorial';
export const abrirTutorial = () => window.dispatchEvent(new Event(EVENTO_TUTORIAL));
export const claveTutorial = (usuario) => `aquachile:tutorial:v1:${usuario.id}`;

const PASOS_COMUNES = {
  bienvenida: (nombre) => ({
    titulo: `Hola, ${nombre.split(' ')[0]}`,
    texto: 'Este recorrido de un minuto te muestra dónde está cada parte del proceso. Puedes omitirlo y volver a verlo cuando quieras.',
  }),
  panel: { objetivo: '/', titulo: 'Panel', texto: 'Resumen del proceso: cuántas solicitudes hay en cada etapa y cuáles requieren tu atención.' },
  ayuda: { objetivo: 'tutorial', titulo: 'Siempre disponible', texto: 'Si tienes dudas, vuelve a ver este recorrido desde el botón «Tutorial».' },
};

export function pasosPara(usuario) {
  const inicio = PASOS_COMUNES.bienvenida(usuario.nombre ?? '');
  if (usuario.rol === 'analista') {
    return [
      inicio,
      PASOS_COMUNES.panel,
      { objetivo: '/ofertas', titulo: '1. Publica la oferta', texto: 'Crea la vacante y publícala para que aparezca en el portal de Oportunidades. Ciérrala cuando no queden cupos.' },
      { objetivo: '/postulaciones', titulo: '2. Revisa a los postulantes', texto: 'Descarga el CV, genera preguntas con IA y presiona «Crear solicitud» con quien siga en el proceso. El resto de las acciones está en el menú ⋯ de cada fila.' },
      { objetivo: '/solicitudes', titulo: '3. Agenda y da seguimiento', texto: 'Dentro de la solicitud asigna al evaluador, fija fecha y hora (se envía la invitación con Google Meet) y avanza las etapas.' },
      { objetivo: '/candidatos', titulo: 'Candidatos', texto: 'La ficha de cada persona con su historial de solicitudes y su expediente.' },
      { objetivo: '/equipo', titulo: 'Equipo', texto: 'Crea las cuentas de analistas y evaluadores.' },
      PASOS_COMUNES.ayuda,
    ];
  }
  return [
    inicio,
    PASOS_COMUNES.panel,
    { objetivo: '/solicitudes', titulo: 'Tus evaluaciones', texto: 'Aquí están las solicitudes asignadas a ti. Entra a una para ver la entrevista (con su enlace de Google Meet), registrar la evaluación y avanzar la etapa.' },
    { objetivo: '/candidatos', titulo: 'Candidatos', texto: 'Consulta los antecedentes de cada persona antes de la entrevista.' },
    PASOS_COMUNES.ayuda,
  ];
}

function leerVisto(clave) {
  try { return window.localStorage.getItem(clave) === 'visto'; } catch { return true; }
}
function marcarVisto(clave) {
  try { window.localStorage.setItem(clave, 'visto'); } catch { /* sin almacenamiento: se mostrará de nuevo */ }
}

/** Busca el elemento a destacar; si no se ve (menú colapsado en móvil) el paso se muestra centrado. */
function rectObjetivo(objetivo) {
  if (!objetivo) return null;
  const elemento = document.querySelector(`[data-tutorial="${objetivo}"]`);
  const rect = elemento?.getBoundingClientRect();
  return rect && rect.width > 0 && rect.height > 0 ? rect : null;
}

export default function Tutorial() {
  const { usuario } = useAuth();
  const [paso, setPaso] = useState(null);
  const [rect, setRect] = useState(null);
  const tarjeta = useRef(null);
  const pasos = usuario ? pasosPara(usuario) : [];
  const actual = paso === null ? null : pasos[paso];
  const abierto = actual !== null;
  const objetivo = actual?.objetivo;

  const cerrar = useCallback(() => {
    if (usuario) marcarVisto(claveTutorial(usuario));
    setPaso(null);
  }, [usuario]);

  // Se abre solo la primera vez que la persona entra al panel
  useEffect(() => {
    if (usuario && !leerVisto(claveTutorial(usuario))) setPaso(0);
  }, [usuario]);

  useEffect(() => {
    const abrir = () => setPaso(0);
    window.addEventListener(EVENTO_TUTORIAL, abrir);
    return () => window.removeEventListener(EVENTO_TUTORIAL, abrir);
  }, []);

  useLayoutEffect(() => {
    if (!abierto) return undefined;
    const medir = () => setRect(rectObjetivo(objetivo));
    medir();
    window.addEventListener('resize', medir);
    window.addEventListener('scroll', medir, true);
    return () => {
      window.removeEventListener('resize', medir);
      window.removeEventListener('scroll', medir, true);
    };
  }, [abierto, objetivo, paso]);

  useEffect(() => {
    if (!abierto) return undefined;
    tarjeta.current?.focus();
    const tecla = (e) => {
      if (e.key === 'Escape') cerrar();
      if (e.key === 'ArrowRight') setPaso((p) => Math.min(p + 1, pasos.length - 1));
      if (e.key === 'ArrowLeft') setPaso((p) => Math.max(p - 1, 0));
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [abierto, paso, cerrar, pasos.length]);

  if (!actual) return null;

  const ultimo = paso === pasos.length - 1;
  const margen = 8;
  const ancho = Math.min(360, window.innerWidth - 2 * margen);
  const posicion = rect
    ? {
      top: rect.bottom + 12,
      left: Math.min(Math.max(margen, rect.left + rect.width / 2 - ancho / 2), window.innerWidth - ancho - margen),
      width: ancho,
    }
    : { width: ancho };

  return (
    <div className="aq-tutorial" data-centrado={rect ? undefined : 'true'}>
      {rect
        ? <div className="aq-tutorial__foco" aria-hidden="true"
          style={{ top: rect.top - 4, left: rect.left - 4, width: rect.width + 8, height: rect.height + 8 }} />
        : <div className="aq-tutorial__fondo" aria-hidden="true" />}
      <div ref={tarjeta} className="aq-tutorial__tarjeta" style={posicion} role="dialog" aria-modal="true"
        aria-labelledby="tutorial-titulo" aria-describedby="tutorial-texto" tabIndex={-1}>
        <p className="aq-tutorial__paso">Paso {paso + 1} de {pasos.length}</p>
        <h2 className="aq-tutorial__titulo" id="tutorial-titulo">{actual.titulo}</h2>
        <p id="tutorial-texto">{actual.texto}</p>
        <div className="aq-tutorial__barra" aria-hidden="true">
          {pasos.map((p, i) => <span key={p.titulo} className={i <= paso ? 'activo' : undefined} />)}
        </div>
        <div className="d-flex align-items-center gap-2">
          <button type="button" className="btn btn-sm btn-link px-0 me-auto" onClick={cerrar}>
            {ultimo ? 'Cerrar' : 'Omitir tutorial'}
          </button>
          {paso > 0 && <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setPaso(paso - 1)}>Anterior</button>}
          <button type="button" className="btn btn-sm btn-primary" onClick={() => (ultimo ? cerrar() : setPaso(paso + 1))}>
            {ultimo ? 'Terminar' : paso === 0 ? 'Comenzar' : 'Siguiente'}
          </button>
        </div>
      </div>
    </div>
  );
}
