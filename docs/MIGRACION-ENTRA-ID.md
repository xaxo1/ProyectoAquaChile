# Acceso corporativo con Microsoft Entra ID: simulación y migración

AquaChile usa cuentas corporativas de Microsoft. El MVP mantiene el inicio de sesión propio (correo y contraseña con JWT en cookie HttpOnly) y agrega un **acceso corporativo simulado**. La simulación sigue el mismo flujo OpenID Connect (OIDC) que usaría Microsoft Entra ID, así que migrar consiste en reemplazar piezas, no en rediseñar.

## 1. Qué hace hoy la simulación

| Paso | Flujo real con Entra ID | En la simulación (`server/services/entraSimulado.js`) |
|---|---|---|
| 1 | La persona presiona «Ingresar con cuenta corporativa» y la app la redirige a `login.microsoftonline.com` | Se abre en el login el paso «Cuenta corporativa AquaChile», marcado como **Simulación** |
| 2 | Microsoft autentica (contraseña, MFA, políticas de acceso condicional) | El «directorio» es la tabla `usuarios`: si el correo no existe, se rechaza |
| 3 | Microsoft devuelve un **ID token** (JWT) con los claims `iss`, `aud`, `tid`, `oid`, `preferred_username`, `name`, `roles`, `nonce`, `iat`, `nbf` y `exp` | `emitirTokenSimulado()` genera un JWT con esos mismos claims |
| 4 | El backend valida la firma con las claves públicas de Microsoft (JWKS) y luego los claims | `validarTokenSimulado()` valida la firma (HMAC), el emisor, el inquilino (`tid`), la audiencia (`aud`), el `nonce` y la vigencia |
| 5 | El rol se toma del claim `roles` (App Roles `AquaChile.Analista` y `AquaChile.Evaluador`) | Igual: sin App Role válido no hay acceso |
| 6 | El backend abre su propia sesión (cookie HttpOnly de 8 horas) | Igual: reutiliza `iniciarSesion()` |

**Endpoints:**
- `GET /api/auth/corporativo` indica si el acceso está disponible.
- `POST /api/auth/corporativo` recibe `{ email }` y abre la sesión.

Ambos están documentados en Swagger (`/api/docs`).

**Seguridad de la simulación.** La simulación no pide contraseña, por eso **está deshabilitada en producción** (`NODE_ENV=production`) salvo que se active explícitamente con `ENTRA_SIMULADO=true`. Para desactivarla en desarrollo, usa `ENTRA_SIMULADO=false`. No se debe activar en un despliegue con datos reales.

**Cómo probarla:** ejecuta `npm run dev`, abre el login, presiona «Ingresar con cuenta corporativa» y escribe `camila.rojas@demo.cl` (evaluadora) o `paula.herrera@demo.cl` (analista).

## 2. Pasos para migrar a Entra ID real

1. **Registrar la aplicación** en el centro de administración de Microsoft Entra:
   - Ir a **App registrations → New registration**, con cuentas solo de este directorio (single tenant).
   - Configurar como Redirect URI (tipo *Web*) `https://<dominio>/api/auth/corporativo/callback`.
   - Anotar el *Application (client) ID* y el *Directory (tenant) ID*.
   - Crear un secreto de cliente, o mejor un certificado.
2. **Definir los App Roles** `AquaChile.Analista` y `AquaChile.Evaluador` en el registro. Luego asignarlos a personas o grupos en **Enterprise applications → Users and groups**. Así el área de TI administra quién es analista o evaluador, sin pasar por la app.
3. **Variables de entorno** nuevas: `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET` y `ENTRA_REDIRECT_URI`. Dejar `ENTRA_SIMULADO=false`.
4. **Reemplazar el emisor simulado** por el flujo *Authorization Code* con PKCE, usando la librería oficial `@azure/msal-node`:
   - `GET /api/auth/corporativo/inicio` genera `state`, `nonce` y el verificador PKCE. Los guarda en una cookie firmada de corta duración y redirige a `https://login.microsoftonline.com/<tenant>/oauth2/v2.0/authorize` con los scopes `openid profile email`.
   - `GET /api/auth/corporativo/callback` comprueba el `state` y canjea el código en `/oauth2/v2.0/token`.
5. **Validar el ID token real.** Cambiar la verificación HMAC de `validarTokenSimulado()` por la firma RS256 con las claves del JWKS que publica el documento `/.well-known/openid-configuration` del inquilino. El resto de las reglas se conserva tal cual: emisor, `tid`, `aud`, `nonce`, vigencia y `roles`.
6. **Vincular las cuentas por identificador inmutable.** Agregar a `usuarios` las columnas `entra_tid` y `entra_oid`, y vincular la cuenta por el par `tid` + `oid`, no por el correo, que puede cambiar. En el primer ingreso se enlaza por `preferred_username`; desde ahí se usa el `oid`.
7. **Retirar las contraseñas locales.** Dejar una sola cuenta local de emergencia (*break-glass*) y quitar la gestión de contraseñas de la pantalla Equipo, porque Entra ID pasa a encargarse de MFA, bloqueo de cuentas y bajas.
8. **Cierre de sesión:** además de borrar la cookie propia, redirigir al *end_session_endpoint* de Microsoft.

## 3. Qué no cambia

La cookie de sesión propia, el middleware `verificarToken`, los permisos por rol (`soloRol`), la API y toda la interfaz se mantienen. Solo cambia **cómo se demuestra la identidad** antes de `iniciarSesion()`.

## Referencias

- [OAuth 2.0 y OpenID Connect en la plataforma de identidad de Microsoft](https://learn.microsoft.com/entra/identity-platform/v2-protocols)
- [ID tokens en la plataforma de identidad de Microsoft](https://learn.microsoft.com/entra/identity-platform/id-tokens)
- [Tokens y claims](https://learn.microsoft.com/entra/identity-platform/security-tokens)
- [Autenticación de usuarios y claims `tid`/`oid`](https://learn.microsoft.com/security/zero-trust/develop/user-authentication)
