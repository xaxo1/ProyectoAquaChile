import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import Login from './Login';

const usuario = { id: 1, nombre: 'Paula Herrera', email: 'paula.herrera@demo.cl', rol: 'analista' };

function renderLogin(entrada = '/login') {
  return render(
    <MemoryRouter initialEntries={[entrada]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<p>Panel principal</p>} />
          <Route path="/ofertas" element={<p>Administración de ofertas</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

function respuestaApi(status, cuerpo) {
  return { ok: status < 400, status, json: async () => cuerpo };
}

const sinSesion = () => respuestaApi(401, { error: 'Debes iniciar sesión.' });

describe('Login', () => {
  it('muestra errores si se envía vacío y solo consulta el perfil inicial', async () => {
    const fetch = vi.fn().mockResolvedValue(sinSesion());
    vi.stubGlobal('fetch', fetch);
    renderLogin();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Ingresar' }));

    expect(screen.getByText('Ingresa tu correo.')).toBeInTheDocument();
    expect(screen.getByText('Ingresa tu contraseña.')).toBeInTheDocument();
    // Solo se consultan el perfil y si el acceso corporativo está disponible: el formulario vacío no llega a la API
    expect(fetch.mock.calls.map(([url, opciones]) => opciones.method + ' ' + url))
      .toEqual(['GET /api/auth/perfil', 'GET /api/auth/corporativo']);
  });

  it('muestra credenciales incorrectas y permite ver u ocultar la contraseña', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(sinSesion())
      .mockResolvedValue(respuestaApi(401, { error: 'Correo o contraseña incorrectos.' })));
    renderLogin();
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Correo'), usuario.email);
    await user.type(screen.getByLabelText('Contraseña'), 'mala');
    await user.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Ocultar contraseña' }));
    await user.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Correo o contraseña incorrectos.');
  });

  it('regresa a una ruta privada tras iniciar sesión y deja el JWT a cargo de la cookie', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(sinSesion()).mockResolvedValue(respuestaApi(200, { usuario }));
    vi.stubGlobal('fetch', fetch);
    renderLogin({ pathname: '/login', state: { desde: '/ofertas' } });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Correo'), usuario.email);
    await user.type(screen.getByLabelText('Contraseña'), 'Aqua2026');
    await user.click(screen.getByRole('button', { name: 'Ingresar' }));
    expect(await screen.findByText('Administración de ofertas')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/auth/login', expect.objectContaining({ credentials: 'same-origin' }));
    expect(localStorage.getItem('aquachile-sesion')).toBeNull();
  });

  it('restaura la sesión consultando el perfil', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respuestaApi(200, usuario)));
    renderLogin();
    expect(await screen.findByText('Panel principal')).toBeInTheDocument();
  });

  it('ingresa con la cuenta corporativa simulada de Microsoft Entra ID', async () => {
    let intentos = 0;
    const fetch = vi.fn(async (url, opciones) => {
      if (url === '/api/auth/perfil') return sinSesion();
      if (url === '/api/auth/corporativo' && opciones.method === 'GET') return respuestaApi(200, { disponible: true });
      return ++intentos === 1
        ? respuestaApi(401, { error: 'La cuenta no existe en el directorio corporativo de AquaChile.' })
        : respuestaApi(200, { usuario, proveedor: 'Microsoft Entra ID (simulación)' });
    });
    vi.stubGlobal('fetch', fetch);
    renderLogin();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Ingresar con cuenta corporativa' }));
    expect(screen.getByText('Simulación · Microsoft Entra ID')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Volver' }));
    await user.click(screen.getByRole('button', { name: 'Ingresar con cuenta corporativa' }));
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Ingresa tu correo corporativo.');
    await user.type(screen.getByLabelText('Correo corporativo'), 'nadie@demo.cl');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('directorio corporativo');
    await user.clear(screen.getByLabelText('Correo corporativo'));
    await user.type(screen.getByLabelText('Correo corporativo'), usuario.email);
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Panel principal')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/auth/corporativo', expect.objectContaining({ method: 'POST' }));
  });

  it('oculta el acceso corporativo cuando no está habilitado', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => url === '/api/auth/perfil'
      ? sinSesion() : respuestaApi(200, { disponible: false })));
    renderLogin();
    expect(await screen.findByRole('button', { name: 'Ingresar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ingresar con cuenta corporativa' })).not.toBeInTheDocument();
  });
});
