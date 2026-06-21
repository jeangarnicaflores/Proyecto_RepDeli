import HttpError from "../../utils/http-error.js";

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

const asBoolean = (value, fieldName, errorCode) => {
  if (typeof value === "boolean") return value;

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true") return true;
    if (normalized === "false") return false;
  }

  throw new HttpError(400, `${fieldName} debe ser true o false.`, errorCode);
};

const asCoordinate = (value, fieldName, errorCode, min, max) => {
  const numberValue = Number(value);

  if (!Number.isFinite(numberValue)) {
    throw new HttpError(
      400,
      `${fieldName} debe ser un numero valido.`,
      errorCode,
    );
  }

  if (numberValue < min || numberValue > max) {
    throw new HttpError(
      400,
      `${fieldName} esta fuera del rango permitido.`,
      errorCode,
    );
  }

  return numberValue;
};

const requireUserId = (source) =>
  asRequiredText(
    source?.userId,
    "el identificador del repartidor",
    "USER_ID_REQUIRED",
  );

const validateOrderParams = (params) => ({
  orderId: asRequiredText(
    params?.orderId,
    "el identificador del pedido",
    "ORDER_ID_REQUIRED",
  ),
});

export const validateDriverQuery = (query) => ({
  userId: requireUserId(query),
});

export const validateAvailabilityPayload = (body) => ({
  userId: requireUserId(body),
  isAvailable: asBoolean(
    body?.isAvailable,
    "La disponibilidad",
    "INVALID_DRIVER_AVAILABILITY",
  ),
});

export const validateDeliveryOrderActionPayload = ({ params, body }) => ({
  ...validateOrderParams(params),
  userId: requireUserId(body),
});

export const validateDeliveryLocationPayload = ({ params, body }) => ({
  ...validateOrderParams(params),
  userId: requireUserId(body),
  latitude: asCoordinate(
    body?.latitude,
    "La latitud",
    "INVALID_DRIVER_LATITUDE",
    -90,
    90,
  ),
  longitude: asCoordinate(
    body?.longitude,
    "La longitud",
    "INVALID_DRIVER_LONGITUDE",
    -180,
    180,
  ),
  sector: asBoundedText({
    value: body?.sector,
    fieldName: "El sector",
    errorCode: "INVALID_DRIVER_SECTOR",
    min: 2,
    max: 80,
    required: false,
  }),
});
