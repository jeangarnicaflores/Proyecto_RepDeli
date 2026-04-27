# RepDeli Backend (Expo + Prisma + SQLite)

<<<<<<< HEAD
Backend API para las tarjetas `ACC-01` (registro), `ACC-02` (iniciar sesion) y `ACC-03` (cerrar sesion), pensado para consumo desde Expo.
=======
Backend API para la tarjeta `ACC-01` (registro), pensado para consumo desde Expo.
>>>>>>> a60ee05ca1aaa5d318799d3ee575ea8018d0635b

## Stack

- Node.js + Express
- Prisma ORM
- SQLite (`RepDeli.base`)

## Configuracion

Archivo `.env` en la raiz:

```env
DATABASE_URL="file:C:/Users/Mayisus/Documents/GitHub/Proyecto_RepDeli/RepDeli.base"
PORT=3000
NODE_ENV=development
EMAIL_TOKEN_TTL_MINUTES=30
<<<<<<< HEAD
LOGIN_MAX_FAILED_ATTEMPTS=5
LOGIN_LOCK_MINUTES=5
SESSION_TTL_HOURS=24
```

## Uso para correr el programa

Ejecuta el sistema en 2 terminales: una para backend y otra para Expo.

### 1) Preparacion inicial (solo la primera vez)
=======
```

## Comandos
>>>>>>> a60ee05ca1aaa5d318799d3ee575ea8018d0635b

```bash
# en la raiz del repo
npm install
npm run prisma:generate
npm run prisma:push

# frontend expo
cd expo-client
npm install
<<<<<<< HEAD
```

### 2) Levantar backend

```bash
# terminal 1 (raiz del repo)
npm run dev
```

Backend activo en:

- `http://localhost:3000`
- `http://localhost:3000/api/v1/health`

### 3) Levantar app Expo

```bash
# terminal 2
cd expo-client
npx expo start --clear
```

Escanea QR con Expo Go o abre emulador.

### 4) Flujo de prueba recomendado

1. Abre la app y entra a `Registrarse`.
2. Crea una cuenta.
3. Vuelve e inicia sesion con el mismo correo y contrasena.
4. Prueba `Cerrar sesion`.

### 5) Errores comunes

- `EADDRINUSE: 3000`: ya hay otro backend corriendo en ese puerto. Cierra el proceso anterior.
- Si falla conexion desde celular fisico, verifica que PC y celular esten en la misma red Wi-Fi.

## Estructura actual del proyecto

```text
prisma/
  schema.prisma

src/
  app.js
  server.js
  apis/
    index.js
    health/
      health.routes.js
    auth/
      auth.routes.js
      auth.controller.js
      auth.service.js
      auth.validators.js
  connections/
    prisma.js
  middlewares/
    error-handler.js
  utils/
    http-error.js
    security.js
```

Nota: esta base ya no usa Sequelize ni carpetas antiguas como `src/config/database.js`, `src/models`, `src/routes` o `src/database`.

## Endpoints de autenticacion

Base URL: `http://localhost:3000/api/v1`

- `POST /auth/register/check-account`
- `POST /auth/register/email`
- `POST /auth/register/verify-email`
- `POST /auth/register/resend-verification`
- `POST /auth/register/oauth`
- `POST /auth/login`
- `POST /auth/logout`

## Notas para Expo

- Respuesta estandar: `{ ok, data }` o `{ ok, error }`.
- En `NODE_ENV=development` se devuelve `debug.verificationToken` para probar verificacion de correo sin SMTP.
- `POST /auth/login` devuelve `accessToken` para usar como `Authorization: Bearer <token>`.

## Expo frontend incluido

Este repo incluye un frontend Expo en `expo-client/` con pantalla de bienvenida, registro, login y cierre de sesion conectados a la API.

La app detecta automaticamente la IP host de Expo para conectarse al backend.
=======
npm run prisma:generate
npm run prisma:push
npm run dev
```

## Estructura actual del proyecto

```text
prisma/
  schema.prisma

src/
  app.js
  server.js
  apis/
    index.js
    health/
      health.routes.js
    auth/
      auth.routes.js
      auth.controller.js
      auth.service.js
      auth.validators.js
  connections/
    prisma.js
  middlewares/
    error-handler.js
  utils/
    http-error.js
    security.js
```

Nota: esta base ya no usa Sequelize ni carpetas antiguas como `src/config/database.js`, `src/models`, `src/routes` o `src/database`.

## Endpoints ACC-01

Base URL: `http://localhost:3000/api/v1`

- `POST /auth/register/check-account`
- `POST /auth/register/email`
- `POST /auth/register/verify-email`
- `POST /auth/register/resend-verification`
- `POST /auth/register/oauth`

## Notas para Expo

- Respuesta estandar: `{ ok, data }` o `{ ok, error }`.
- En `NODE_ENV=development` se devuelve `debug.verificationToken` para probar verificacion de correo sin SMTP.
>>>>>>> a60ee05ca1aaa5d318799d3ee575ea8018d0635b
