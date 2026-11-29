import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FAMILIAS_CARGO } from '../../data/catalogos';
import { api } from '../../services/api';
import { useConsulta } from '../../services/useConsulta';
import { Cargando, ErrorCarga } from '../../components/common/EstadoCarga';

export default function Portal() {
  const [filtros, setFiltros] = useSearchParams();
  const q = filtros.get('q') ?? '';
  const categoria = filtros.get('categoria') ?? '';
  const [busqueda, setBusqueda] = useState(q);
  const cargar = useCallback(() => api.buscarOfertas({ q, categoria }), [q, categoria]);
  const { datos: ofertas, error, cargando, recargar } = useConsulta(cargar);

  const filtrar = (buscar, familia) => {
    const parametros = {};
    if (buscar.trim()) parametros.q = buscar.trim();
    if (familia) parametros.categoria = familia;
    setFiltros(parametros);
  };

  return (
    <div className="aq-portal">
      <header className="aq-portal__hero">
        <h1>Oportunidades laborales</h1>
        <p>Encuentra el próximo paso de tu carrera en AquaChile.</p>
        <form className="aq-portal__filtros" onSubmit={(e) => { e.preventDefault(); filtrar(busqueda, categoria); }}>
          <div>
            <label htmlFor="portal-buscar" className="form-label">Buscar ofertas</label>
            <input type="search" id="portal-buscar" className="form-control" placeholder="Cargo o ubicación"
              maxLength={100} value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          </div>
          <div>
            <label htmlFor="portal-categoria" className="form-label">Categoría</label>
            <select id="portal-categoria" className="form-select" value={categoria}
              onChange={(e) => filtrar(busqueda, e.target.value)}>
              <option value="">Todas las categorías</option>
              {FAMILIAS_CARGO.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
          <button className="btn btn-primary" type="submit">Buscar</button>
        </form>
      </header>
      <section className="aq-portal__resultados" aria-label="Ofertas publicadas">
        {cargando && <Cargando />}
        {error && <ErrorCarga mensaje={error.message} onReintentar={recargar} />}
        {ofertas?.length === 0 && <p className="text-body-secondary mb-0">No hay ofertas para esta búsqueda.</p>}
        {ofertas?.length > 0 && (
          <>
            <p className="small text-body-secondary mb-3" aria-live="polite">{ofertas.length} {ofertas.length === 1 ? 'oferta disponible' : 'ofertas disponibles'}</p>
            <div className="row g-3">
              {ofertas.map((oferta) => (
                <div className="col-md-6 col-xl-4" key={oferta.id}>
                  <article className="aq-panel aq-oferta-card h-100 d-flex flex-column gap-2">
                    <p className="aq-oferta-card__familia mb-0">{oferta.familiaCargo}</p>
                    <h2 className="h5 mb-0">{oferta.cargo}</h2>
                    <p className="small text-body-secondary"><i className="bi bi-geo-alt me-1" aria-hidden="true" />{oferta.ubicacion} · {oferta.modalidad}</p>
                    <p className="aq-oferta-card__descripcion">{oferta.descripcion}</p>
                    <Link className="btn btn-outline-primary align-self-start mt-auto" to={`/oportunidades/${oferta.id}`} aria-label={`Ver oferta de ${oferta.cargo}`}>Ver oferta</Link>
                  </article>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
