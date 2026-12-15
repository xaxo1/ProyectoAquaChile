import { Link, useLocation, useParams } from 'react-router-dom';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import PageHeader from '../../components/common/PageHeader';
import NoEncontrado from '../../components/common/NoEncontrado';
import EtapaBadge from '../../components/common/EtapaBadge';
import AvisoExito from '../../components/common/AvisoExito';
import { Cargando, ErrorCarga } from '../../components/common/EstadoCarga';
import AsignacionSolicitud from '../../components/solicitudes/AsignacionSolicitud';
import CambioEtapa from '../../components/solicitudes/CambioEtapa';
import HistorialEtapas from '../../components/solicitudes/HistorialEtapas';
import FormEvaluacion from '../../components/solicitudes/FormEvaluacion';
import EstadoCalendario from '../../components/solicitudes/EstadoCalendario';
import { diasEntre, formatearFecha, hoyISO } from '../../utils/formatters';

export default function SolicitudDetalle() {
  const { id } = useParams();
  const location = useLocation();
  const { usuario } = useAuth();
  const {
    obtenerSolicitud,
    obtenerCandidato,
    obtenerEvaluacionPorSolicitud,
    evaluadores,
    actualizarSolicitud,
    cambiarEtapa,
    registrarEvaluacion,
    cargando,
    error,
    cargarDatos,
  } = useData();

  if (cargando) return <Cargando />;
  if (error) return <ErrorCarga mensaje={error} onReintentar={cargarDatos} />;
  const solicitud = obtenerSolicitud(id);
  if (!solicitud) return <NoEncontrado />;

  const candidato = obtenerCandidato(solicitud.candidatoId);
  const evaluacion = obtenerEvaluacionPorSolicitud(solicitud.id);
  const esAnalista = usuario?.rol === 'analista';
  const esResponsable = usuario?.rol === 'evaluador' && usuario.id === solicitud.responsableId;
  const cierre = solicitud.etapa === 'enviado' ? solicitud.historial.at(-1)?.fecha : hoyISO();

  const datos = [
    { etiqueta: 'Cargo', valor: solicitud.cargo },
    { etiqueta: 'Familia de cargo', valor: solicitud.familiaCargo },
    { etiqueta: 'Ubicación', valor: solicitud.ubicacion || 'Sin definir' },
    { etiqueta: 'Analista solicitante', valor: solicitud.analista },
    { etiqueta: 'Fecha de solicitud', valor: formatearFecha(solicitud.fechaSolicitud) },
    { etiqueta: 'Evaluador responsable', valor: evaluadores.find((ev) => ev.id === solicitud.responsableId)?.nombre ?? 'Sin asignar' },
    { etiqueta: 'Fecha de entrevista', valor: formatearFecha(solicitud.fechaEntrevista) },
    ...(solicitud.horaEntrevista ? [{ etiqueta: 'Hora de entrevista',
      valor: `${solicitud.horaEntrevista} · ${solicitud.zonaEntrevista} · ${solicitud.duracionMinutos} min` }] : []),
    { etiqueta: 'Días en proceso', valor: diasEntre(solicitud.fechaSolicitud, cierre) },
  ];

  return (
    <>
      <PageHeader titulo={candidato?.nombre ?? 'Solicitud'} descripcion={`Solicitud de evaluación para ${solicitud.cargo}.`}>
        <EtapaBadge etapaId={solicitud.etapa} />
      </PageHeader>

      <AvisoExito mensaje={location.state?.aviso} />

      <div className="d-flex flex-column gap-4">
        {/* Una sola tarjeta a todo el ancho: datos, asignación y citación se leen de arriba hacia abajo */}
        <section className="aq-panel aq-ficha" aria-labelledby="titulo-datos-solicitud">
          <div className="d-flex flex-wrap justify-content-between align-items-baseline gap-2">
            <h2 className="aq-panel__titulo" id="titulo-datos-solicitud">Datos de la solicitud</h2>
            {candidato && <Link to={`/candidatos/${candidato.id}`} className="small">Ver ficha del candidato</Link>}
          </div>
          <dl className="aq-datos aq-datos--3col">
            {datos.map((d) => (
              <div key={d.etiqueta}>
                <dt>{d.etiqueta}</dt>
                <dd>{d.valor}</dd>
              </div>
            ))}
          </dl>
          {solicitud.observaciones && <p className="mb-0 mt-3 aq-texto-multilinea">{solicitud.observaciones}</p>}

          {/* key: si la solicitud cambia en el servidor, el formulario se reinicia con los datos nuevos */}
          {esAnalista && <AsignacionSolicitud
            key={`${solicitud.id}-${solicitud.responsableId}-${solicitud.fechaEntrevista}`}
            className="aq-ficha__seccion"
            solicitud={solicitud}
            evaluadores={evaluadores}
            onGuardar={(cambios) => actualizarSolicitud(solicitud.id, cambios)}
          />}
          {(solicitud.estadoCalendario || solicitud.horaEntrevista) &&
            <EstadoCalendario className="aq-ficha__seccion" solicitud={solicitud} esAnalista={esAnalista} onActualizar={cargarDatos} />}
        </section>

        <section className="aq-panel aq-ficha" aria-label="Avance del proceso">
          <div className="row g-4">
            {(esAnalista || esResponsable) && <div className="col-12 col-lg-7">
              <CambioEtapa
                className=""
                solicitud={solicitud}
                evaluacion={evaluacion}
                onCambiar={(etapa, comentario) => cambiarEtapa(solicitud.id, etapa, comentario)}
              />
            </div>}
            <div className={esAnalista || esResponsable ? 'col-12 col-lg-5 aq-ficha__lateral' : 'col-12'}>
              <HistorialEtapas className="" historial={solicitud.historial} />
            </div>
          </div>
        </section>

        <FormEvaluacion
          key={`ev-${evaluacion?.id ?? 'nueva'}-${solicitud.etapa}`}
          solicitud={solicitud}
          evaluacion={evaluacion}
          puedeEditar={esResponsable}
          onGuardar={(datos) => registrarEvaluacion(solicitud.id, datos)}
        />
      </div>
    </>
  );
}
