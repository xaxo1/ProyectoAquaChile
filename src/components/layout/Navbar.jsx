import { useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../data/catalogos';
import { abrirTutorial } from '../tutorial/Tutorial';

const ENLACES = [
  { to: '/', texto: 'Panel', icono: 'bi-speedometer2', end: true },
  { to: '/candidatos', texto: 'Candidatos', icono: 'bi-people' },
  { to: '/solicitudes', texto: 'Solicitudes', icono: 'bi-clipboard2-check' },
];
const ENLACES_ANALISTA = [
  { to: '/ofertas', texto: 'Ofertas', icono: 'bi-briefcase' },
  { to: '/postulaciones', texto: 'Postulaciones', icono: 'bi-file-earmark-person' },
  { to: '/equipo', texto: 'Equipo', icono: 'bi-person-gear' },
];

export default function Navbar() {
  const [abierto, setAbierto] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const [errorSesion, setErrorSesion] = useState('');
  const { usuario, cerrarSesion } = useAuth();
  const cerrarMenu = () => setAbierto(false);
  const enlaces = usuario?.rol === 'analista' ? [...ENLACES, ...ENLACES_ANALISTA] : ENLACES;
  const salir = async () => {
    setSaliendo(true);
    setErrorSesion('');
    try {
      await cerrarSesion();
    } catch (error) {
      setErrorSesion(error.message);
      setSaliendo(false);
    }
  };

  return (
    <nav className="navbar navbar-expand-xl aq-navbar" aria-label="Navegación principal">
      <div className="container-fluid aq-navbar__contenedor">
        <Link className="navbar-brand aq-brand" to="/" onClick={cerrarMenu}>
          <img src="/logo-aquachile.png" alt="Logo AquaChile" className="aq-brand__logo" />
          <span className="aq-brand__texto">
            AquaChile
            <small>Evaluaciones psicolaborales</small>
          </span>
        </Link>

        <button
          className="navbar-toggler"
          type="button"
          aria-controls="menu-principal"
          aria-expanded={abierto}
          aria-label="Abrir menú"
          onClick={() => setAbierto((v) => !v)}
        >
          <i className={`bi ${abierto ? 'bi-x-lg' : 'bi-list'}`} />
        </button>

        <div className={`collapse navbar-collapse ${abierto ? 'show' : ''}`} id="menu-principal">
          <ul className="navbar-nav ms-auto gap-xl-1">
            {enlaces.map((e) => (
              <li className="nav-item" key={e.to}>
                <NavLink className="nav-link" to={e.to} end={e.end} onClick={cerrarMenu} data-tutorial={e.to}>
                  <i className={`bi ${e.icono}`} aria-hidden="true" />
                  {e.texto}
                </NavLink>
              </li>
            ))}
            <li className="nav-item">
              <Link className="nav-link aq-nav-publico" to="/oportunidades" target="_blank" rel="noopener" onClick={cerrarMenu}>
                <i className="bi bi-box-arrow-up-right" aria-hidden="true" />
                Oportunidades
              </Link>
            </li>
          </ul>

          <div className="aq-usuario">
            <Link to="/cuenta" className="aq-usuario__cuenta" title="Mi cuenta: cambiar contraseña" onClick={cerrarMenu}>
              {usuario?.nombre}
              <small>{ROLES[usuario?.rol]}</small>
            </Link>
            <button type="button" className="btn btn-sm aq-btn-salir aq-btn-tutorial" data-tutorial="tutorial" title="Ver el recorrido guiado"
              aria-label="Tutorial" onClick={() => { cerrarMenu(); abrirTutorial(); }}>
              <i className="bi bi-question-circle" aria-hidden="true" /><span className="aq-btn-tutorial__texto">Tutorial</span>
            </button>
            <button type="button" className="btn btn-sm aq-btn-salir" onClick={salir} disabled={saliendo}>
              <i className="bi bi-box-arrow-right me-1" aria-hidden="true" />
              {saliendo ? 'Saliendo…' : 'Salir'}
            </button>
          </div>
        </div>
        {errorSesion && <p className="alert alert-danger w-100 my-2" role="alert">{errorSesion}</p>}
      </div>
    </nav>
  );
}
