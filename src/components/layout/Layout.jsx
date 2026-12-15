import { Outlet } from 'react-router-dom';
import Navbar from './Navbar';
import Tutorial from '../tutorial/Tutorial';

export default function Layout() {
  return (
    <div className="aq-app">
      <Navbar />
      <Tutorial />
      <main className="container-xl py-4 py-md-5">
        <Outlet />
      </main>
      <footer className="aq-footer">
        <div className="container-xl">
          AquaChile · Reclutamiento y Selección. Panel interno de uso exclusivo del equipo.
        </div>
      </footer>
    </div>
  );
}
