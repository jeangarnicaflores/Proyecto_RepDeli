# RepDeli Backend (Expo + Prisma + SQLite)

Backend API para la tarjeta `ACC-01` (registro), pensado para consumo desde Expo.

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
```

## Comandos

```bash
npm install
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
