import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PageHeader from '../../components/common/PageHeader';
import { Cargando, ErrorCarga } from '../../components/common/EstadoCarga';
import { useData } from '../../context/DataContext';
import { api } from '../../services/api';
import { useConsulta } from '../../services/useConsulta';
import PreguntasCv from '../../components/postulaciones/PreguntasCv';
import MenuAcciones from '../../components/common/MenuAcciones';

const fecha = new Intl.DateTimeFormat('es-CL', { dateStyle: 'short' });
const estadoCorreo = { pendiente: 'En cola', procesando: 'Enviando', enviado: 'Enviado', fallo: 'Fallo de envío' };

export default function GestionPostulaciones() {
  const { datos: postulaciones, error, cargando, recargar } = useConsulta(api.listarPostulaciones);
  const { cargarDatos } = useData();
  const navigate = useNavigate();
  const [ocupada, setOcupada] = useState(null);
  const [errorAccion, setErrorAccion] = useState('');
  const [confirmarCv, setConfirmarCv] = useState(null);
  const [preguntasDe, setPreguntasDe] = useState(null);

  const actualizarAviso = async (postulacion, accion) => {
    setOcupada(postulacion.id);
    setErrorAccion('');
    try {
      await accion(postulacion.id);
      setConfirmarCv(null);
      recargar();
    } catch (error) {
      setErrorAccion(error.message);
    } finally {
      setOcupada(null);
    }
  };

  const iniciar = async (postulacion) => {
    setOcupada(postulacion.id);
    setErrorAccion('');
    try {
      const { id } = await api.crearSolicitudPostulacion(postulacion.id);
      await cargarDatos();
      navigate(`/solicitudes/${id}`, { state: { aviso: 'Solicitud vinculada a la postulación.' } });
    } catch (error) {
      setErrorAccion(error.message);
      setOcupada(null);
    }
  };

  return (
    <>
      <PageHeader titulo="Postulaciones recibidas" descripcion="Revisa el CV de cada postulante y crea su solicitud de evaluación. Las demás acciones están en el menú ⋯ de cada fila." />
      {errorAccion && <p className="alert alert-danger" role="alert">{errorAccion}</p>}
      {confirmarCv && <section className="alert alert-info" aria-label="Confirmar aviso al postulante">
        <p>Confirma que el equipo contactará a <strong>{confirmarCv.nombre}</strong> por la oferta de {confirmarCv.cargo}.</p>
        <div className="d-flex gap-2">
          <button className="btn btn-primary btn-sm" disabled={ocupada !== null}
            onClick={() => actualizarAviso(confirmarCv, api.considerarCv)}>Confirmar aviso</button>
          <button className="btn btn-outline-secondary btn-sm" disabled={ocupada !== null} onClick={() => setConfirmarCv(null)}>Cancelar</button>
        </div>
      </section>}
      {cargando && <Cargando />}
      {error && <ErrorCarga mensaje={error.message} onReintentar={recargar} />}
      {postulaciones && (
        <section className="aq-panel">
          {postulaciones.length === 0 ? <p className="mb-0">Aún no hay postulaciones recibidas.</p> : (
            <div className="table-responsive">
              <table className="table align-middle mb-0">
                <thead><tr><th scope="col">Postulante</th><th scope="col">Oferta</th><th scope="col">Recepción</th>
                  <th scope="col">Carpeta y CV</th><th scope="col">Avisos al postulante</th>
                  <th scope="col" className="text-end">Siguiente paso</th></tr></thead>
                <tbody>
                  {postulaciones.map((p) => {
                    const falloAviso = p.correoRecepcion === 'fallo' || p.correoCvConsiderado === 'fallo';
                    return (
                      <tr key={p.id}>
                        <th scope="row">
                          <Link to={`/candidatos/${p.candidatoId}`}>{p.nombre}</Link>
                          <small className="d-block fw-normal text-body-secondary">{p.email}<br />{p.telefono}</small>
                        </th>
                        <td>{p.cargo}</td>
                        <td className="text-nowrap">{fecha.format(new Date(p.fecha))}</td>
                        <td>
                          <a className="aq-enlace-icono" href={`/api/gestion/postulaciones/${p.id}/cv`} download={p.nombreCv}>
                            <i className="bi bi-file-earmark-arrow-down" aria-hidden="true" />Descargar CV
                          </a>
                          <small className="d-block text-body-secondary mt-1 aq-carpeta">Carpeta {p.carpeta}</small>
                        </td>
                        <td>
                          {p.correoDisponible === false && <small className="d-block text-body-secondary">Correo sin configurar (quedan en cola)</small>}
                          {p.correoDisponible && p.proveedorCorreo && <small className="d-block text-body-secondary">Envío por {p.proveedorCorreo}</small>}
                          {p.correoRecepcion && <small className={`d-block${p.correoRecepcion === 'fallo' ? ' text-danger' : ''}`}>
                            Recepción: {estadoCorreo[p.correoRecepcion]}</small>}
                          {p.cvConsideradoEn
                            ? <small className={`d-block${p.correoCvConsiderado === 'fallo' ? ' text-danger' : ''}`}>
                              CV considerado: {estadoCorreo[p.correoCvConsiderado] ?? 'Registrado'}</small>
                            : <small className="d-block text-body-secondary">CV aún sin revisar</small>}
                        </td>
                        <td>
                          <div className="aq-acciones-fila">
                            {p.solicitudId
                              ? <Link className="btn btn-sm btn-outline-primary aq-btn-cta" to={`/solicitudes/${p.solicitudId}`}>Ver solicitud</Link>
                              : <button type="button" className="btn btn-sm btn-primary aq-btn-cta" disabled={ocupada !== null} onClick={() => iniciar(p)}>
                                {ocupada === p.id ? 'Creando…' : 'Crear solicitud'}
                              </button>}
                            <MenuAcciones etiqueta={`Más acciones para ${p.nombre}`} aviso={falloAviso} acciones={[
                              { texto: 'Preguntas con IA según CV', icono: 'bi-stars', onClick: () => setPreguntasDe(p) },
                              !p.cvConsideradoEn && { texto: 'Considerar CV y avisar', icono: 'bi-envelope-check',
                                disabled: ocupada !== null, onClick: () => setConfirmarCv(p) },
                              p.correoRecepcion === 'fallo' && { texto: 'Reintentar recepción', icono: 'bi-arrow-repeat', separado: true,
                                disabled: ocupada !== null, onClick: () => actualizarAviso(p, api.reintentarRecepcion) },
                              p.correoCvConsiderado === 'fallo' && { texto: 'Reintentar aviso', icono: 'bi-arrow-repeat',
                                separado: p.correoRecepcion !== 'fallo', disabled: ocupada !== null, onClick: () => actualizarAviso(p, api.considerarCv) },
                            ]} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {preguntasDe && <PreguntasCv postulacion={preguntasDe} onCerrar={() => setPreguntasDe(null)} />}
    </>
  );
}
