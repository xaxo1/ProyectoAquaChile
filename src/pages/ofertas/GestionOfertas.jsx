import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PageHeader from '../../components/common/PageHeader';
import { Cargando, ErrorCarga } from '../../components/common/EstadoCarga';
import { api } from '../../services/api';
import { useConsulta } from '../../services/useConsulta';
import { CAMPOS_OFERTA, validarOferta } from '../../utils/reclutamiento';
import { formatearFecha } from '../../utils/formatters';

export default function GestionOfertas() {
  const { datos: ofertas, error, cargando, recargar } = useConsulta(api.listarOfertas);
  const [aviso, setAviso] = useState('');
  const [errorAccion, setErrorAccion] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [eliminar, setEliminar] = useState(null);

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
      {cargando && <Cargando />}
      {error && <ErrorCarga mensaje={error.message} onReintentar={recargar} />}
      {ofertas && (
        <section className="aq-panel">
          {ofertas.length === 0 ? <p className="mb-0">Aún no hay ofertas registradas.</p> : (
            <div className="table-responsive">
              <table className="table align-middle mb-0">
                <thead>
                  <tr><th scope="col">Cargo</th><th scope="col">Ubicación y modalidad</th><th scope="col">Cupos</th>
                    <th scope="col">Estado</th><th scope="col">Última publicación</th><th scope="col">Acciones</th></tr>
                </thead>
                <tbody>
                  {ofertas.map((oferta) => (
                    <tr key={oferta.id}>
                      <th scope="row">{oferta.cargo}<small className="d-block fw-normal text-body-secondary">{oferta.familiaCargo}</small></th>
                      <td>{oferta.ubicacion} · {oferta.modalidad}</td>
                      <td>{oferta.cupos}</td>
                      <td><span className={`badge ${oferta.publicada ? 'text-bg-success' : 'text-bg-secondary'}`}>
                        {oferta.publicada ? 'Publicada' : oferta.fechaPublicacion ? 'Despublicada' : 'Borrador'}
                      </span></td>
                      <td>{formatearFecha(oferta.fechaPublicacion)}</td>
                      <td>
                        <div className="d-flex flex-wrap gap-2">
                          <Link className="btn btn-sm btn-outline-primary" to={`/ofertas/${oferta.id}/editar`}>Editar</Link>
                          <button type="button" className="btn btn-sm btn-outline-primary" disabled={ocupado}
                            onClick={() => ejecutar(() => api.cambiarPublicacion(oferta.id, !oferta.publicada),
                              oferta.publicada ? 'Oferta despublicada.' : 'Oferta publicada.')}>
                            {oferta.publicada ? 'Despublicar' : 'Publicar'}
                          </button>
                          {!oferta.publicada && <button type="button" className="btn btn-sm btn-outline-danger" disabled={ocupado}
                            onClick={() => setEliminar(oferta)}>Eliminar</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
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
