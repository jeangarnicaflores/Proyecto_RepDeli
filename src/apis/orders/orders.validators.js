import HttpError from "../../utils/http-error.js";

const PAYMENT_METHODS = new Set(["EFECTIVO", "TARJETA", "TRANSFERENCIA"]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const asOptionalText = (value) => {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean.length ? clean : null;
};

const asRequiredText = (value, fieldName, errorCode) => {
  const clean = asOptionalText(value);

  if (!clean) {
    throw new HttpError(400, `Debes enviar ${fieldName}.`, errorCode);
  }

  return clean;
};

const asBoundedText = ({
  value,
  fieldName,
  errorCode,
  min = 1,
  max,
  required = false,
}) => {
  const clean = required
    ? asRequiredText(value, fieldName, errorCode)
    : asOptionalText(value);

  if (!clean) return null;

  if (clean.length < min || clean.length > max) {
    throw new HttpError(
      400,
      `${fieldName} debe tener entre ${min} y ${max} caracteres.`,
      errorCode,
    );
  }

  return clean;
};

const asPositiveInt = (value, fieldName, errorCode) => {
  const numeric = Number(value);

  if (!Number.isInteger(numeric) || numeric < 1 || numeric > 999) {
    throw new HttpError(
      400,
      `${fieldName} debe ser un numero entero entre 1 y 999.`,
      errorCode,
    );
  }

  return numeric;
};

const asOptionalCoordinate = ({ value, fieldName, errorCode, min, max }) => {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const numeric = Number(value);

  if (!Number.isFinite(numeric) || numeric < min || numeric > max) {
    throw new HttpError(
      400,
      `${fieldName} debe ser una coordenada valida.`,
      errorCode,
    );
  }

  return numeric;
};

const normalizePaymentMethod = (value) => {
  const paymentMethod = asRequiredText(
    value,
    "el metodo de pago",
    "PAYMENT_METHOD_REQUIRED",
  ).toUpperCase();

  if (!PAYMENT_METHODS.has(paymentMethod)) {
    throw new HttpError(
      400,
      "El metodo de pago debe ser EFECTIVO, TARJETA o TRANSFERENCIA.",
      "INVALID_PAYMENT_METHOD",
    );
  }

  return paymentMethod;
};

const normalizeOptionalEmail = (value) => {
  const email = asOptionalText(value)?.toLowerCase() || null;

  if (!email) return null;

  if (!EMAIL_REGEX.test(email)) {
    throw new HttpError(
      400,
      "El correo para el comprobante no tiene un formato valido.",
      "INVALID_CONTACT_EMAIL",
    );
  }

  return email;
};

const validateOrderItems = (items) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw new HttpError(
      400,
      "No se puede confirmar un pedido sin productos.",
      "ORDER_ITEMS_REQUIRED",
    );
  }

  if (items.length > 50) {
    throw new HttpError(
      400,
      "El pedido no puede tener mas de 50 productos distintos.",
      "TOO_MANY_ORDER_ITEMS",
    );
  }

  const grouped = new Map();

  items.forEach((item) => {
    const productId = asRequiredText(
      item?.productId,
      "el identificador del producto",
      "PRODUCT_ID_REQUIRED",
    );
    const quantity = asPositiveInt(
      item?.quantity,
      "La cantidad",
      "INVALID_QUANTITY",
    );

    grouped.set(productId, (grouped.get(productId) || 0) + quantity);
  });

  return [...grouped.entries()].map(([productId, quantity]) => ({
    productId,
    quantity,
  }));
};

export const validateCreateOrderPayload = (body) => {
  const userId = asRequiredText(
    body?.userId,
    "el identificador del usuario",
    "USER_ID_REQUIRED",
  );
  const deliveryAddress = asBoundedText({
    value: body?.deliveryAddress,
    fieldName: "La direccion de entrega",
    errorCode: "INVALID_DELIVERY_ADDRESS",
    min: 8,
    max: 180,
    required: true,
  });
  const destinationLatitude = asOptionalCoordinate({
    value: body?.destinationLatitude,
    fieldName: "La latitud del destino",
    errorCode: "INVALID_DESTINATION_LATITUDE",
    min: -90,
    max: 90,
  });

  const destinationLongitude = asOptionalCoordinate({
    value: body?.destinationLongitude,
    fieldName: "La longitud del destino",
    errorCode: "INVALID_DESTINATION_LONGITUDE",
    min: -180,
    max: 180,
  });

  const destinationSector = asBoundedText({
    value: body?.destinationSector,
    fieldName: "El sector del destino",
    errorCode: "INVALID_DESTINATION_SECTOR",
    min: 2,
    max: 120,
  });

  const paymentMethod = normalizePaymentMethod(body?.paymentMethod);
  const contactName = asBoundedText({
    value: body?.contactName,
    fieldName: "El nombre de contacto",
    errorCode: "INVALID_CONTACT_NAME",
    min: 2,
    max: 80,
  });
  const contactPhone = asBoundedText({
    value: body?.contactPhone,
    fieldName: "El telefono de contacto",
    errorCode: "INVALID_CONTACT_PHONE",
    min: 8,
    max: 20,
  });
  const contactEmail = normalizeOptionalEmail(body?.contactEmail);
  const notes = asBoundedText({
    value: body?.notes,
    fieldName: "Las observaciones",
    errorCode: "INVALID_ORDER_NOTES",
    min: 1,
    max: 300,
  });
  const items = validateOrderItems(body?.items);

  return {
    userId,
    deliveryAddress,
    destinationLatitude,
    destinationLongitude,
    destinationSector,
    paymentMethod,
    contactName,
    contactPhone,
    contactEmail,
    notes,
    items,
  };
};

export const validateListOrdersQuery = (query) => {
  const userId = asRequiredText(
    query?.userId,
    "el identificador del usuario",
    "USER_ID_REQUIRED",
  );

  return { userId };
};

export const validateOrderIdParams = (params) => {
  const orderId = asRequiredText(
    params?.orderId,
    "el identificador del pedido",
    "ORDER_ID_REQUIRED",
  );

  return { orderId };
};

export const validateOrderDetailPayload = ({ params, query }) => ({
  ...validateOrderIdParams(params),
  ...validateListOrdersQuery(query),
});

const ORDER_STATUSES = new Set([
  "PENDIENTE",
  "RECIBIDO",
  "EN_PREPARACION",
  "DESPACHADO",
  "EN_CAMINO",
  "ENTREGADO",
  "CANCELADO",
]);

export const validateUpdateOrderStatusPayload = ({ params, query, body }) => {
  const basePayload = validateOrderDetailPayload({ params, query });

  const status = asRequiredText(
    body?.status,
    "el estado del pedido",
    "ORDER_STATUS_REQUIRED",
  ).toUpperCase();

  if (!ORDER_STATUSES.has(status)) {
    throw new HttpError(
      400,
      "El estado del pedido no es valido.",
      "INVALID_ORDER_STATUS",
    );
  }

  const message = asBoundedText({
    value: body?.message,
    fieldName: "El mensaje del estado",
    errorCode: "INVALID_STATUS_MESSAGE",
    min: 1,
    max: 180,
  });

  return {
    ...basePayload,
    status,
    message,
  };
};

export const validateVendorOrdersQuery = (query) => {
  const userId = asRequiredText(
    query?.userId,
    "el identificador del vendedor",
    "USER_ID_REQUIRED",
  );

  return { userId };
};

export const validateVendorOrderStatusPayload = ({ params, body }) => {
  const orderId = asRequiredText(
    params?.orderId,
    "el identificador del pedido",
    "ORDER_ID_REQUIRED",
  );

  const userId = asRequiredText(
    body?.userId,
    "el identificador del vendedor",
    "USER_ID_REQUIRED",
  );

  const status = asRequiredText(
    body?.status,
    "el estado del pedido",
    "ORDER_STATUS_REQUIRED",
  ).toUpperCase();

  const allowedStatuses = new Set(["EN_PREPARACION", "DESPACHADO"]);

  if (!allowedStatuses.has(status)) {
    throw new HttpError(
      400,
      "El vendedor solo puede cambiar el pedido a EN_PREPARACION o DESPACHADO.",
      "INVALID_VENDOR_ORDER_STATUS",
    );
  }

  const message = asBoundedText({
    value: body?.message,
    fieldName: "El mensaje del estado",
    errorCode: "INVALID_STATUS_MESSAGE",
    min: 1,
    max: 180,
  });

  return {
    orderId,
    userId,
    status,
    message,
  };
};
