# RepDeli Backend (Expo + Prisma + SQLite)

Backend API para las tarjetas `ACC-01` (registro), `ACC-02` (iniciar sesion), `ACC-03` (cerrar sesion), `CAT-01` (catalogo de productos y busqueda), `PED-01` (confirmar pedido) y `PED-02` (seguimiento en tiempo real), pensado para consumo desde Expo.

## Stack

- Node.js + Express
- Prisma ORM
- SQLite (`RepDeli.base`)

## Configuracion

Archivo `.env` en la raiz:

```env
DATABASE_URL="file:C:/Users/mario/OneDrive/Documentos/GitHub/Proyecto_RepDeli/RepDeli.base"
PORT=3001
EXPO_PUBLIC_API_PORT=3001
# Opcional si Expo no logra inferir la IP de tu PC:
# EXPO_PUBLIC_API_BASE_URL=http://TU_IP_LOCAL:3001/api/v1
EXPO_PUBLIC_API_TIMEOUT_MS=10000
NODE_ENV=development
EMAIL_TOKEN_TTL_MINUTES=30
LOGIN_MAX_FAILED_ATTEMPTS=5
LOGIN_LOCK_MINUTES=5
SESSION_TTL_HOURS=24
# Secreto usado para firmar o cifrar sesiones/tokens internos.
# Conviene reemplazarlo por un valor largo, unico y privado en produccion.
SESSION_SECRET="cambia-este-secreto-por-uno-largo-y-unico-32-chars-min"
# Cuenta Gmail usada por la API para enviar correos.
GMAIL_USER="proyectomovilesmodoserio@gmail.com"
# Contrasena de aplicacion de Gmail.
APP_PASSWORD_GMAIL="xxxx xxxx xxxx xxxx"
# Cloudinary para guardar imagenes de perfil y productos.
CLOUDINARY_CLOUD_NAME="tu-cloud-name"
CLOUDINARY_API_KEY="tu-api-key"
CLOUDINARY_API_SECRET="tu-api-secret"
```

## Uso para correr el programa

Ahora puedes ejecutar backend + Expo en una sola terminal con un solo comando.

### 1) Preparacion inicial (solo la primera vez)

```bash
# en la raiz del repo
npm install
npm install socket.io
npm run prisma:sync
npm run db:seed
```

```bash
# en expo-client/
cd expo-client
npx expo install expo-location
npx expo install react-native-maps
npm install socket.io-client
```

`prisma:sync` ejecuta `prisma:push` + `prisma:generate`.
`db:seed` carga el catalogo inicial (50 productos).

### 2) Levantar todo en una sola terminal (backend + Expo)

```bash
# raiz del repo
npm run dev
```

Backend activo en:

- `http://localhost:<PORT>`
- `http://localhost:<PORT>/api/v1/health`

Expo se abre desde el mismo comando en paralelo (QR / emulador).
Si estas en terminal local, veras la interfaz completa de Expo (QR y atajos de teclado).
`npm run dev` sincroniza Prisma automaticamente (`db push` + `generate`) antes de iniciar.

### 3) Opcional: levantar solo una parte

```bash
# solo backend
npm run dev:api

# solo Expo
npm run dev:expo
```

### 4) Flujo de prueba recomendado

1. Abre la app y entra a `Registrarse`.
2. Crea una cuenta.
3. Vuelve e inicia sesion con el mismo correo y contrasena.
4. En dashboard entra a `Catalogo de productos (CAT-01)` y prueba busqueda/filtros/detalle.
5. Agrega productos al carrito, completa direccion/metodo de pago y confirma el pedido (`PED-01`).
6. Entra a `Mis pedidos` para revisar historial y seguimiento en tiempo real (`PED-02`).
7. Revisa el correo de la cuenta registrada: debe llegar bienvenida y, al comprar, resumen del pedido.
8. Prueba `Cerrar sesion`.

Si usas una cuenta antigua sin correo guardado o con correo incorrecto, completa el campo `Correo para comprobante` en el carrito antes de confirmar el pedido.

### 5) Errores comunes

- `EADDRINUSE` en `<PORT>`: ya hay otro backend corriendo en ese puerto. Cierra el proceso anterior.
- Si falla conexion desde celular fisico, verifica que PC y celular esten en la misma red Wi-Fi. Si usas modo tunnel o la IP no se infiere bien, define `EXPO_PUBLIC_API_BASE_URL=http://TU_IP_LOCAL:3001/api/v1` en `.env`.
- Si la terminal queda "pegada" o no responde al detener, abre otra terminal en la raiz y ejecuta `npm run dev:stop`.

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
    catalog/
      catalog.routes.js
      catalog.controller.js
      catalog.service.js
      catalog.validators.js
    orders/
      orders.routes.js
      orders.controller.js
      orders.service.js
      orders.validators.js
    uploads/
      uploads.routes.js
      uploads.controller.js
      uploads.service.js
      uploads.validators.js
  connections/
    prisma.js
  middlewares/
    error-handler.js
  utils/
    cloudinary-service.js
    email-service.js
    http-error.js
    security.js
```

Nota: esta base ya no usa Sequelize ni carpetas antiguas como `src/config/database.js`, `src/models`, `src/routes` o `src/database`.

## Endpoints de autenticacion

Base URL: `http://localhost:<PORT>/api/v1`

- `POST /auth/register/check-account`
- `POST /auth/register/email`
- `POST /auth/register/verify-email`
- `POST /auth/register/resend-verification`
- `POST /auth/register/oauth`
- `POST /auth/login`
- `POST /auth/logout`

## Endpoints de catalogo (CAT-01)

Base URL: `http://localhost:<PORT>/api/v1`

- `GET /catalog/products`
- `GET /catalog/products/:productId`
- `GET /catalog/suggestions`

### Query params de `GET /catalog/products`

- `page` (default `1`)
- `limit` (default `20`, max `50`)
- `q` (texto de busqueda)
- `category` (slug de categoria)
- `vendor` (slug de vendedor)
- `featured` (`true` o `false`)
- `available` (`true` para solo stock > 0)

## Endpoints de pedidos (PED-01)

Base URL: `http://localhost:<PORT>/api/v1`

- `POST /orders`
- `GET /orders?userId=<USER_ID>`
- `GET /orders/:orderId?userId=<USER_ID>`
- `GET /orders/:orderId/tracking?userId=<USER_ID>`

### Body de `POST /orders`

```json
{
  "userId": "USER_ID",
  "deliveryAddress": "Calle 123, comuna",
  "paymentMethod": "TARJETA",
  "contactName": "Nombre contacto",
  "contactPhone": "+56912345678",
  "contactEmail": "correo@dominio.com",
  "notes": "Observaciones opcionales",
  "items": [
    {
      "productId": "PRODUCT_ID",
      "quantity": 1
    }
  ]
}
```

Validaciones principales:

- No se puede confirmar sin direccion valida.
- Debe existir un metodo de pago: `EFECTIVO`, `TARJETA` o `TRANSFERENCIA`.
- El carrito debe incluir al menos un producto.
- Se valida que los productos existan, esten activos y tengan stock suficiente.
- Al confirmar, se genera un identificador unico del pedido, se descuenta stock y se guarda el estado inicial `RECIBIDO`.
- Al confirmar, se envia un correo con numero de pedido, estado, direccion, metodo de pago, entrega estimada, productos y total.
- El carrito permite indicar `Correo para comprobante`; si se deja vacio, la API intenta usar el correo guardado en la cuenta.

## Seguimiento en tiempo real (PED-02)

El seguimiento utiliza ubicación GPS real del repartidor cuando el pedido está en estado `EN_CAMINO`.

El frontend envía la ubicación del repartidor al backend cada 4 segundos mediante Socket.IO. El backend guarda la última ubicación válida y la retransmite al cliente conectado al pedido.

Etapas visibles:

- `RECIBIDO`: pedido recibido.
- `EN_PREPARACION`: pedido en preparacion.
- `DESPACHADO`: pedido despachado.
- `EN_CAMINO`: repartidor en camino.
- `ENTREGADO`: pedido entregado.
- `CANCELADO`: pedido cancelado.

La app muestra:

- estado actual y etiqueta visible;
- historial de estados;
- mapa real con `react-native-maps`;
- marcador del repartidor;
- marcador del destino;
- ruta visual entre ambos puntos;
- distancia estimada y coordenadas GPS;
- ultima ubicacion valida del repartidor.

Para dibujar la ruta por calles se consulta OSRM desde el frontend:

````text
https://router.project-osrm.org/route/v1/driving/

## Correos automaticos

La API envia correos con Gmail usando `GMAIL_USER` y `APP_PASSWORD_GMAIL`.

- Registro (`ACC-01`): al verificar/finalizar la cuenta se envia un correo de bienvenida.
- Pedido (`PED-01`): al confirmar una compra se envia un resumen/comprobante del pedido.

Si Gmail no esta configurado o falla el envio, la operacion principal no se cancela: el usuario queda registrado o el pedido queda confirmado, y el backend registra el fallo en consola.

## Imagenes en Cloudinary

La API sube imagenes a Cloudinary usando `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` y `CLOUDINARY_API_SECRET`.

- `POST /uploads/profile-image`: sube foto de perfil a `proyecto_repdeli/perfiles`.
- `POST /uploads/product-image`: sube imagen de producto a `proyecto_repdeli/productos`.

Body esperado:

```json
{
  "userId": "USER_ID",
  "imageDataUri": "data:image/jpeg;base64,..."
}
````

En productos puedes enviar `productId` en lugar de `userId`. La respuesta entrega `imageUrl`, que es la URL segura que se debe guardar en `photoUrl` o `imageUrl`.

## Notas para Expo

- Respuesta estandar: `{ ok, data }` o `{ ok, error }`.
- En `NODE_ENV=development` se devuelve `debug.verificationToken` para probar verificacion de correo sin SMTP.
- `POST /auth/login` devuelve `accessToken` para usar como `Authorization: Bearer <token>`.

## Expo frontend incluido

Este repo incluye un frontend Expo en `expo-client/` con pantalla de bienvenida, registro, login, cierre de sesion, catalogo CAT-01, carrito, confirmacion de pedido PED-01, historial y seguimiento PED-02 conectado a la API.

La app detecta automaticamente la IP host de Expo para conectarse al backend.
