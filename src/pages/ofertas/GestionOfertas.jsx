import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PageHeader from '../../components/common/PageHeader';
import MenuAcciones from '../../components/common/MenuAcciones';
import { Cargando, ErrorCarga } from '../../components/common/EstadoCarga';
import { api } from '../../services/api';
import { useConsulta } from '../../services/useConsulta';
import { CAMPOS_OFERTA, validarOferta } from '../../utils/reclutamiento';
import { formatearFecha } from '../../utils/formatters';

export const MOTIVOS_CIERRE = { sin_cupos: 'Falta de cupos', administrativa: 'Decisión administrativa' };

function estadoOferta(oferta) {
  if (oferta.motivoCierre) return { texto: 'Cerrada', clase: 'text-bg-dark' };
  if (oferta.publicada) return { texto: 'Publicada', clase: 'text-bg-success' };
  return { texto: oferta.fechaPublicacion ? 'Despublicada' : 'Borrador', clase: 'text-bg-secondary' };
}

export default function GestionOfertas() {
  const { datos: ofertas, error, cargando, recargar } = useConsulta(api.listarOfertas);
  const [aviso, setAviso] = useState('');
  const [errorAccion, setErrorAccion] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [eliminar, setEliminar] = useState(null);
  const [cerrar, setCerrar] = useState(null);
  const [motivo, setMotivo] = useState('sin_cupos');

  const ejecutar = async (accion, mensaje) => {
    setOcupado(true);
    setErrorAccion('');
    setAviso('');
    try {
      await accion();
      setAviso(mensaje);
      recargar();
    } catch (error) {
      setErrorAccion(error.message);
    } finally {
      setOcupado(false);
      setEliminar(null);
      setCerrar(null);
    }
  };

  return (
    <>
      <PageHeader titulo="Ofertas laborales" descripcion="Edita las vacantes y controla cuáles aparecen en el portal público.">
        <Link className="btn btn-primary" to="/ofertas/nueva">Nueva oferta</Link>
      </PageHeader>
      {aviso && <p className="alert alert-success" role="status">{aviso}</p>}
      {errorAccion && <p className="alert alert-danger" role="alert">{errorAccion}</p>}
      {eliminar && (
        <div className="alert alert-warning">
          <p>¿Eliminar la oferta de {eliminar.cargo}?</p>
          <div className="d-flex gap-2">
            <button className="btn btn-sm btn-danger" disabled={ocupado}
              onClick={() => ejecutar(() => api.eliminarOferta(eliminar.id), 'Oferta eliminada.')}>Confirmar eliminación</button>
            <button className="btn btn-sm btn-outline-secondary" onClick={() => setEliminar(null)} disabled={ocupado}>Cancelar</button>
          </div>
        </div>
      )}
      {cerrar && (
        <form className="alert alert-warning" ref={(el) => el?.focus()} tabIndex={-1} aria-labelledby="titulo-cierre"
          onSubmit={(e) => {
            e.preventDefault();
            ejecutar(() => api.cerrarOferta(cerrar.id, motivo), `Oferta cerrada: ${MOTIVOS_CIERRE[motivo].toLowerCase()}.`);
          }}>
          <p className="fw-semibold mb-1" id="titulo-cierre">¿Cerrar la oferta de {cerrar.cargo}?</p>
          <p className="small mb-2">Sale del portal y deja de recibir postulaciones. Las postulaciones y solicitudes que ya tiene se mantienen.</p>
          <fieldset className="mb-2">
            <legend className="form-label small fw-semibold mb-1">Motivo del cierre</legend>
            {Object.entries(MOTIVOS_CIERRE).map(([valor, texto]) => (
              <div className="form-check form-check-inline" key={valor}>
                <input className="form-check-input" type="radio" name="motivo-cierre" id={`motivo-${valor}`} value={valor}
                  checked={motivo === valor} onChange={() => setMotivo(valor)} />
                <label className="form-check-label" htmlFor={`motivo-${valor}`}>{texto}</label>
              </div>
            ))}
          </fieldset>
          <div className="d-flex gap-2">
            <button type="submit" className="btn btn-sm btn-dark" disabled={ocupado}>Confirmar cierre</button>
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setCerrar(null)} disabled={ocupado}>Cancelar</button>
          </div>
        </form>
      )}
      {cargando && <Cargando />}
      {error && <ErrorCarga mensaje={error.message} onReintentar={recargar} />}
      {ofertas && (
        <section className="aq-panel">
          {ofertas.length === 0 ? <p className="mb-0">Aún no hay ofertas registradas.</p> : (
            <div className="table-responsive">
              <table className="table align-middle mb-0">
                <thead>
                  <tr><th scope="col">Cargo</th><th scope="col">Ubicación y modalidad</th><th scope="col">Cupos y postulaciones</th>
                    <th scope="col">Estado</th><th scope="col">Última publicación</th><th scope="col" className="text-end">Acciones</th></tr>
                </thead>
                <tbody>
                  {ofertas.map((oferta) => {
                    const estado = estadoOferta(oferta);
                    const abrirCierre = { texto: 'Cerrar oferta', icono: 'bi-lock', separado: true, disabled: ocupado,
                      onClick: () => { setMotivo(oferta.postulaciones >= oferta.cupos ? 'sin_cupos' : 'administrativa'); setCerrar(oferta); } };
                    return (
                    <tr key={oferta.id}>
                      <th scope="row">{oferta.cargo}<small className="d-block fw-normal text-body-secondary">{oferta.familiaCargo}</small></th>
                      <td>{oferta.ubicacion} · {oferta.modalidad}</td>
                      <td className="text-nowrap">
                        {oferta.cupos} {oferta.cupos === 1 ? 'cupo' : 'cupos'}
                        <small className="d-block text-body-secondary">
                          {oferta.postulaciones ?? 0} {oferta.postulaciones === 1 ? 'postulación' : 'postulaciones'}
                        </small>
                      </td>
                      <td>
                        <span className={`badge ${estado.clase}`}>{estado.texto}</span>
                        {oferta.motivoCierre && <small className="d-block text-body-secondary mt-1">{MOTIVOS_CIERRE[oferta.motivoCierre]}</small>}
                      </td>
                      <td>{formatearFecha(oferta.fechaPublicacion)}</td>
                      <td>
                        <div className="aq-acciones-fila">
                          {oferta.motivoCierre
                            ? <button type="button" className="btn btn-sm btn-outline-primary" disabled={ocupado}
                              onClick={() => ejecutar(() => api.cerrarOferta(oferta.id, null), 'Oferta reabierta. Puedes publicarla de nuevo.')}>
                              Reabrir
                            </button>
                            : oferta.publicada
                              ? <Link className="btn btn-sm btn-outline-primary" to={`/ofertas/${oferta.id}/editar`}>Editar</Link>
                              : <button type="button" className="btn btn-sm btn-primary" disabled={ocupado}
                                onClick={() => ejecutar(() => api.cambiarPublicacion(oferta.id, true), 'Oferta publicada.')}>
                                Publicar
                              </button>}
                          <MenuAcciones etiqueta={`Más acciones para ${oferta.cargo}`} acciones={oferta.publicada ? [
                            { texto: 'Ver en el portal', icono: 'bi-box-arrow-up-right', href: `/oportunidades/${oferta.id}` },
                            { texto: 'Despublicar', icono: 'bi-eye-slash', disabled: ocupado,
                              onClick: () => ejecutar(() => api.cambiarPublicacion(oferta.id, false), 'Oferta despublicada.') },
                            abrirCierre,
                          ] : [
                            { texto: 'Editar', icono: 'bi-pencil', to: `/ofertas/${oferta.id}/editar` },
                            !oferta.motivoCierre && abrirCierre,
                            !oferta.postulaciones && { texto: 'Eliminar', icono: 'bi-trash', peligro: true, separado: true, disabled: ocupado,
                              onClick: () => setEliminar(oferta) },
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
    </>
  );
}

const ofertaVacia = Object.fromEntries(CAMPOS_OFERTA.map(({ campo }) => [campo, campo === 'cupos' ? 1 : '']));

export function EdicionOferta() {
  const { id } = useParams();
  const cargar = useCallback(() => id ? api.obtenerOferta(id) : Promise.resolve(ofertaVacia), [id]);
  const { datos, error, cargando, recargar } = useConsulta(cargar);
  if (cargando) return <Cargando />;
  if (error) return <ErrorCarga mensaje={error.message} onReintentar={recargar} />;
  return <FormularioOferta key={id ?? 'nueva'} id={id} inicial={datos} />;
}

function FormularioOferta({ id, inicial }) {
  const [form, setForm] = useState(inicial);
  const [errores, setErrores] = useState({});
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const navigate = useNavigate();

  const guardar = async (e) => {
    e.preventDefault();
    const invalidos = validarOferta(form);
    setErrores(invalidos);
    setError('');
    if (Object.keys(invalidos).length) return;
    setGuardando(true);
    try {
      if (id) await api.editarOferta(id, form);
      else await api.crearOferta(form);
      navigate('/ofertas', { replace: true });
    } catch (fallo) {
      setError(fallo.message);
      setErrores(fallo.errores);
      setGuardando(false);
    }
  };

  return (
    <>
      <PageHeader titulo={id ? 'Editar oferta' : 'Nueva oferta'}>
        <Link to="/ofertas" className="btn btn-outline-secondary">Volver a ofertas</Link>
      </PageHeader>
      <div className="row g-4">
        <div className={id ? 'col-lg-7' : 'col-lg-8'}>
          <form className="aq-panel" onSubmit={guardar} noValidate>
            {error && <p className="alert alert-danger" role="alert">{error}</p>}
            <div className="row g-3">
              {CAMPOS_OFERTA.map(({ campo, etiqueta, limite, opciones, tipo, multilinea }) => {
                const comun = {
                  id: 'oferta-' + campo,
                  value: form[campo],
                  required: true,
                  'aria-invalid': Boolean(errores[campo]),
                  'aria-describedby': errores[campo] ? 'error-' + campo : undefined,
                  onChange: (e) => setForm({ ...form, [campo]: e.target.value }),
                };
                const invalido = errores[campo] ? ' is-invalid' : '';
                return (
                  <div className={multilinea ? 'col-12' : 'col-md-6'} key={campo}>
                    <label htmlFor={comun.id} className="form-label">{etiqueta}</label>
                    {opciones ? <select {...comun} className={'form-select' + invalido}>
                      <option value="">Selecciona una opción</option>
                      {opciones.map((opcion) => <option key={opcion}>{opcion}</option>)}
                    </select> : multilinea ? <textarea {...comun} className={'form-control' + invalido} rows={3} maxLength={limite} />
                      : <input {...comun} className={'form-control' + invalido} type={tipo ?? 'text'} maxLength={limite}
                        min={tipo === 'number' ? 1 : undefined} max={tipo === 'number' ? 999 : undefined} />}
                    {errores[campo] && <div className="invalid-feedback" id={'error-' + campo}>{errores[campo]}</div>}
                  </div>
                );
              })}
            </div>
            <button className="btn btn-primary mt-4" type="submit" disabled={guardando}>
              {guardando ? 'Guardando…' : id ? 'Guardar cambios' : 'Crear borrador'}
            </button>
          </form>
        </div>
        {id && <aside className="col-lg-5"><AsistenteEntrevista id={id} /></aside>}
      </div>
    </>
  );
}

function AsistenteEntrevista({ id }) {
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const sugerir = async () => {
    setOcupado(true);
    setError('');
    try {
      setResultado(await api.sugerirPreguntas(id));
    } catch (error) {
      setError(error.message);
    } finally {
      setOcupado(false);
    }
  };
  return (
    <section className="aq-panel">
      <h2 className="h5">Preguntas para la entrevista</h2>
      <p className="text-body-secondary small">Usa la última versión guardada de la oferta. Revisa cada pregunta antes de utilizarla.</p>
      <button className="btn btn-outline-primary" onClick={sugerir} disabled={ocupado}>
        {ocupado ? 'Analizando oferta…' : 'Sugerir preguntas con IA'}
      </button>
      {error && <p className="alert alert-danger mt-3" role="alert">{error}</p>}
      {resultado && (
        <div className="mt-4" aria-live="polite">
          <p className="fw-semibold mb-1">{resultado.modelo}</p>
          <p className="small">{resultado.criterio}</p>
          <ol className="ps-3">
            {resultado.sugerencias.map(({ tema, pregunta, terminos }) => (
              <li key={tema} className="mb-3">
                <strong>{tema}</strong>
                <p className="mb-1">{pregunta}</p>
                <small className="text-body-secondary">{terminos.length ? `Términos relacionados: ${terminos.join(', ')}` : 'Pregunta general por falta de coincidencias.'}</small>
              </li>
            ))}
          </ol>
          <p className="small text-body-secondary mb-0">{resultado.limitacion}</p>
        </div>
      )}
    </section>
  );
}
