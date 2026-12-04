import { useCallback, useEffect, useState } from 'react';
import PageHeader from '../../components/common/PageHeader';
import AvisoExito from '../../components/common/AvisoExito';
import { Cargando, ErrorCarga } from '../../components/common/EstadoCarga';
import { ROLES } from '../../data/catalogos';
import { api } from '../../services/api';
import { tieneErrores, validarUsuario } from '../../utils/validaciones';

const VACIO = { nombre: '', email: '', rol: 'evaluador', password: '' };

/** Cuentas internas: el analista crea las cuentas de analistas y evaluadores del equipo. */
export default function Equipo() {
  const [usuarios, setUsuarios] = useState(null);
  const [errorCarga, setErrorCarga] = useState('');
  const [form, setForm] = useState(VACIO);
  const [enviado, setEnviado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorApi, setErrorApi] = useState('');
  const [erroresApi, setErroresApi] = useState({});
  const [exito, setExito] = useState('');

  const cargar = useCallback(() => {
    setErrorCarga('');
    api.listarUsuarios().then(setUsuarios).catch((err) => setErrorCarga(err.message));
  }, []);
  useEffect(cargar, [cargar]);

  const errores = { ...validarUsuario(form), ...erroresApi };
  const error = (campo) => enviado && errores[campo];
  const cambiar = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setErroresApi({});
  };

  const crear = async (e) => {
    e.preventDefault();
    setEnviado(true);
    setExito('');
    if (tieneErrores(errores)) return;
    setGuardando(true);
    setErrorApi('');
    try {
      const nuevo = await api.crearUsuario(form);
      setUsuarios((lista) => [...(lista ?? []), nuevo]);
      setForm(VACIO);
      setEnviado(false);
      setExito(`Cuenta creada para ${nuevo.nombre}. Entrégale la contraseña inicial por un canal privado y pídele cambiarla en "Mi cuenta".`);
    } catch (err) {
      setErroresApi(err.errores ?? {});
      setErrorApi(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      <PageHeader titulo="Equipo" descripcion="Cuentas de analistas y profesionales evaluadores con acceso al panel interno." />
      <div className="row g-4">
        <div className="col-12 col-lg-7">
          <section className="aq-panel" aria-label="Cuentas del equipo">
            <h2 className="h5 fw-bold">Cuentas activas</h2>
            {errorCarga ? <ErrorCarga mensaje={errorCarga} onReintentar={cargar} />
              : !usuarios ? <Cargando texto="Cargando cuentas…" />
                : (
                  <div className="table-responsive">
                    <table className="table align-middle mb-0">
                      <thead><tr><th scope="col">Nombre</th><th scope="col">Correo</th><th scope="col">Rol</th></tr></thead>
                      <tbody>
                        {usuarios.map((u) => (
                          <tr key={u.id}><td>{u.nombre}</td><td>{u.email}</td><td>{ROLES[u.rol]}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
          </section>
        </div>
        <div className="col-12 col-lg-5">
          <form className="aq-panel" onSubmit={crear} noValidate aria-label="Nueva cuenta">
            <h2 className="h5 fw-bold">Nueva cuenta</h2>
            <AvisoExito mensaje={exito} />
            {errorApi && <div className="alert alert-danger py-2" role="alert">{errorApi}</div>}
            <div className="mb-3">
              <label htmlFor="equipo-nombre" className="form-label">Nombre completo</label>
              <input id="equipo-nombre" name="nombre" className={`form-control ${error('nombre') ? 'is-invalid' : ''}`}
                value={form.nombre} onChange={cambiar} autoComplete="off" />
              <div className="invalid-feedback">{errores.nombre}</div>
            </div>
            <div className="mb-3">
              <label htmlFor="equipo-email" className="form-label">Correo</label>
              <input id="equipo-email" name="email" type="email" className={`form-control ${error('email') ? 'is-invalid' : ''}`}
                value={form.email} onChange={cambiar} autoComplete="off" />
              <div className="invalid-feedback">{errores.email}</div>
            </div>
            <div className="mb-3">
              <label htmlFor="equipo-rol" className="form-label">Rol</label>
              <select id="equipo-rol" name="rol" className={`form-select ${error('rol') ? 'is-invalid' : ''}`}
                value={form.rol} onChange={cambiar}>
                <option value="evaluador">{ROLES.evaluador}</option>
                <option value="analista">{ROLES.analista}</option>
              </select>
              <div className="invalid-feedback">{errores.rol}</div>
            </div>
            <div className="mb-3">
              <label htmlFor="equipo-password" className="form-label">Contraseña inicial</label>
              <input id="equipo-password" name="password" type="password" autoComplete="new-password"
                className={`form-control ${error('password') ? 'is-invalid' : ''}`} value={form.password} onChange={cambiar} />
              <div className="form-text">Mínimo 8 caracteres, con letras y números.</div>
              <div className="invalid-feedback">{errores.password}</div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={guardando}>
              <i className="bi bi-person-plus me-1" aria-hidden="true" />
              {guardando ? 'Creando…' : 'Crear cuenta'}
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
