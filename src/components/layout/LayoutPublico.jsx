import { Link, Outlet } from 'react-router-dom';

export default function LayoutPublico() {
  return (
    <div className="aq-app aq-app--publica">
      <div className="aq-publica__fondo" aria-hidden="true">
        <video
          className="aq-publica__video"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
        >
          <source src="/video/acuicultura.mp4" type="video/mp4" />
        </video>
      </div>
      <header className="aq-publica__header">
        <div className="container-xl d-flex align-items-center justify-content-between gap-3">
          <Link className="aq-brand" to="/oportunidades">
            <img src="/logo-aquachile.png" alt="Logo AquaChile" className="aq-brand__logo" />
            <span>
              AquaChile
              <small>Reclutamiento y Selección</small>
            </span>
          </Link>
          <Link className="aq-acceso-interno" to="/login">Acceso interno</Link>
        </div>
      </header>
      <main className="container-xl py-4 py-md-5">
        <Outlet />
      </main>
      <footer className="aq-footer">
        <div className="container-xl">
          AquaChile · Reclutamiento y Selección. Tus datos y tu CV se usan solo para los procesos de selección a los que postulas.
        </div>
      </footer>
    </div>
  );
}
