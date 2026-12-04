import { useState } from 'react';
import PageHeader from '../../components/common/PageHeader';
import AvisoExito from '../../components/common/AvisoExito';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../data/catalogos';
import { api } from '../../services/api';
import { tieneErrores, validarCambioPassword } from '../../utils/validaciones';

const VACIO = { actual: '', nueva: '', repetida: '' };

/** Datos de la cuenta propia y cambio de contraseña. */
export default function MiCuenta() {
  const { usuario } = useAuth();
  const [form, setForm] = useState(VACIO);
  const [enviado, setEnviado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorApi, setErrorApi] = useState('');
  const [erroresApi, setErroresApi] = useState({});
  const [exito, setExito] = useState('');

  const errores = { ...validarCambioPassword(form), ...erroresApi };
  if (!errores.nueva && form.repetida !== form.nueva) errores.repetida = 'Las contraseñas no coinciden.';
  const error = (campo) => enviado && errores[campo];
  const cambiar = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setErroresApi({});
  };

  const guardar = async (e) => {
    e.preventDefault();
    setEnviado(true);
    setExito('');
    if (tieneErrores(errores)) return;
    setGuardando(true);
    setErrorApi('');
    try {
      await api.cambiarPassword({ actual: form.actual, nueva: form.nueva });
      setForm(VACIO);
      setEnviado(false);
      setExito('Contraseña actualizada. Las sesiones abiertas en otros equipos se cerraron.');
    } catch (err) {
      setErroresApi(err.errores ?? {});
      setErrorApi(err.errores?.actual ? '' : err.message);
    } finally {
      setGuardando(false);
    }
  };

  const campo = (nombre, etiqueta, autoComplete) => (
    <div className="mb-3">
      <label htmlFor={`cuenta-${nombre}`} className="form-label">{etiqueta}</label>
      <input id={`cuenta-${nombre}`} name={nombre} type="password" autoComplete={autoComplete}
        className={`form-control ${error(nombre) ? 'is-invalid' : ''}`} value={form[nombre]} onChange={cambiar} />
      <div className="invalid-feedback">{errores[nombre]}</div>
    </div>
  );

  return (
    <>
      <PageHeader titulo="Mi cuenta" descripcion={`${usuario?.nombre} · ${usuario?.email} · ${ROLES[usuario?.rol] ?? ''}`} />
      <div className="row">
        <div className="col-12 col-md-8 col-lg-5">
          <form className="aq-panel" onSubmit={guardar} noValidate aria-label="Cambiar contraseña">
            <h2 className="h5 fw-bold">Cambiar contraseña</h2>
            <p className="text-body-secondary small">Usa al menos 8 caracteres, con letras y números.</p>
            <AvisoExito mensaje={exito} />
            {errorApi && <div className="alert alert-danger py-2" role="alert">{errorApi}</div>}
            {campo('actual', 'Contraseña actual', 'current-password')}
            {campo('nueva', 'Nueva contraseña', 'new-password')}
            {campo('repetida', 'Repite la nueva contraseña', 'new-password')}
            <button type="submit" className="btn btn-primary" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Cambiar contraseña'}
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
