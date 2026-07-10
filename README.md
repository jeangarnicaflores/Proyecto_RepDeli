# RepDeli

Backend Express + Prisma + SQLite con cliente Expo incluido en `expo-client/`.

## Stack

- Node.js + Express
- Prisma ORM
- SQLite
- Expo / React Native
- Socket.IO para seguimiento en tiempo real
- Cloudinary para imagenes
- Gmail/Nodemailer para correos

## Variables de entorno

Crea un archivo `.env` en la raiz. Usa valores reales solo en tu maquina local; no subas `.env`.

```env
DATABASE_URL="file:./RepDeli.base"
PORT=3001
EXPO_PUBLIC_API_PORT=3001
# Opcional si Expo no logra detectar la IP local:
# EXPO_PUBLIC_API_BASE_URL=http://TU_IP_LOCAL:3001/api/v1
EXPO_PUBLIC_API_TIMEOUT_MS=10000
# Opcional: activa sugerencias de direcciones con Google Places.
# Si queda vacio, la app usa proveedores libres como respaldo.
EXPO_PUBLIC_GOOGLE_MAPS_API_KEY=""

NODE_ENV=development
EMAIL_TOKEN_TTL_MINUTES=30
LOGIN_MAX_FAILED_ATTEMPTS=5
LOGIN_LOCK_MINUTES=5
SESSION_TTL_HOURS=24
SESSION_SECRET="cambia-este-secreto-por-uno-largo-y-unico"

GMAIL_USER="tu-correo@gmail.com"
APP_PASSWORD_GMAIL="tu-contrasena-de-aplicacion"

CLOUDINARY_CLOUD_NAME="tu-cloud-name"
CLOUDINARY_API_KEY="tu-api-key"
CLOUDINARY_API_SECRET="tu-api-secret"
```

Gmail y Cloudinary son necesarios solo para correos e imagenes. El resto de la app puede funcionar aunque esos servicios no esten configurados.

## Instalacion

```bash
npm install
npm --prefix expo-client install
npm run prisma:sync
npm run db:seed
```

`npm run db:seed` carga el catalogo inicial y crea las cuentas de prueba.

## Correr el proyecto

```bash
npm run dev
```

Este comando:

- detiene procesos previos en los puertos usados por el proyecto;
- ejecuta `prisma:sync` (`prisma db push` + `prisma generate`);
- levanta backend y Expo en paralelo.

Importante: `npm run dev` no instala dependencias y no ejecuta `db:seed`.

Comandos utiles:

```bash
npm run dev:api      # solo backend
npm run dev:expo     # solo Expo
npm run dev:stop     # detener procesos del proyecto
npm run db:seed      # regenerar catalogo y cuentas demo
npm run prisma:sync  # sincronizar Prisma
```

## Cuentas de prueba

Se crean o actualizan con `npm run db:seed`.

| Rol | Correo | Contrasena |
| --- | --- | --- |
| Cliente | `cliente@repdeli.test` | `RepDeli1!` |
| Vendedor | `vendedor@repdeli.test` | `RepDeli1!` |
| Repartidor | `repartidor@repdeli.test` | `RepDeli1!` |

Notas:

- La cuenta vendedora queda enlazada a `Tienda Demo RepDeli`.
- La cuenta repartidora queda disponible para entregas.
- Son cuentas normales del sistema; si no puedes subir imagenes, revisa Cloudinary.

## API

Base URL:

```text
http://localhost:3001/api/v1
```

Rutas principales:

- `GET /health`
- `POST /auth/register/email`
- `POST /auth/register/verify-email`
- `POST /auth/login`
- `POST /auth/recover-password`
- `PATCH /auth/change-password`
- `POST /auth/logout`
- `PATCH /auth/profile`
- `PATCH /auth/preferences`
- `GET /catalog/products`
- `GET /catalog/products/:productId`
- `GET /favorites`
- `POST /favorites`
- `DELETE /favorites`
- `POST /orders`
- `GET /orders`
- `GET /orders/:orderId/tracking`
- `GET /orders/vendor`
- `POST /uploads/profile-image`
- `POST /uploads/product-image`
- `GET /vendor-products`
- `POST /vendor-products`
- `PATCH /vendor-products/:productId`
- `GET /deliveries/me`
- `PATCH /deliveries/availability`
- `GET /deliveries/available-orders`
- `GET /notifications`

La API responde normalmente como:

```json
{ "ok": true, "data": {} }
```

o:

```json
{ "ok": false, "error": { "code": "ERROR_CODE", "message": "Mensaje" } }
```

## Flujo de prueba rapido

1. Ejecuta `npm run db:seed` si necesitas datos demo.
2. Ejecuta `npm run dev`.
3. Abre Expo en el celular o emulador.
4. Inicia sesion con una cuenta demo.
5. Prueba catalogo, carrito, pedidos, productos de vendedor o entregas segun el rol.

## Problemas comunes

- Si el celular no conecta con la API, confirma que PC y telefono esten en la misma red Wi-Fi.
- Si Expo detecta mal la IP, define `EXPO_PUBLIC_API_BASE_URL=http://TU_IP_LOCAL:3001/api/v1`.
- Si falla Cloudinary, revisa `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` y `CLOUDINARY_API_SECRET`.
- Si falla Gmail, revisa `GMAIL_USER` y `APP_PASSWORD_GMAIL`.
- Si aparece `EADDRINUSE`, ejecuta `npm run dev:stop`.
- Despues de un merge con dependencias nuevas, ejecuta `npm install` y `npm --prefix expo-client install`.
