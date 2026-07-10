import HttpError from "../../utils/http-error.js";

const IMAGE_URL_MAX_LENGTH = 1000;
const OPTIONAL_TEXT_MAX_LENGTH = 120;

const hasOwn = (source, fieldName) =>
  Object.prototype.hasOwnProperty.call(source || {}, fieldName);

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

const asInteger = ({ value, fieldName, errorCode, min, max }) => {
  const numeric = Number(value);

  if (!Number.isInteger(numeric) || numeric < min || numeric > max) {
    throw new HttpError(
      400,
      `${fieldName} debe ser un numero entero entre ${min} y ${max}.`,
      errorCode,
    );
  }

  return numeric;
};

const asOptionalCoordinate = ({ value, fieldName, errorCode, min, max }) => {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  const numeric = Number(value);

  if (!Number.isFinite(numeric) || numeric < min || numeric > max) {
    throw new HttpError(
      400,
      `${fieldName} debe ser un numero valido dentro del rango permitido.`,
      errorCode,
    );
  }

  return numeric;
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

const requireUserId = (source) =>
  asRequiredText(
    source?.userId,
    "el identificador del vendedor",
    "USER_ID_REQUIRED",
  );

const normalizeOptionalEmail = (value) => {
  const clean = asOptionalText(value);

  if (!clean) return null;

  if (clean.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw new HttpError(
      400,
      "El correo del comercio no tiene un formato valido.",
      "INVALID_VENDOR_EMAIL",
    );
  }

  return clean.toLowerCase();
};

const validateOptionalProductFields = (body) => ({
  brand: asBoundedText({
    value: body?.brand,
    fieldName: "La marca",
    errorCode: "INVALID_PRODUCT_BRAND",
    max: OPTIONAL_TEXT_MAX_LENGTH,
  }),
  location: asBoundedText({
    value: body?.location,
    fieldName: "La ubicacion",
    errorCode: "INVALID_PRODUCT_LOCATION",
    max: OPTIONAL_TEXT_MAX_LENGTH,
  }),
  productType: asBoundedText({
    value: body?.productType,
    fieldName: "El tipo de producto",
    errorCode: "INVALID_PRODUCT_TYPE",
    max: OPTIONAL_TEXT_MAX_LENGTH,
  }),
  condition: asBoundedText({
    value: body?.condition,
    fieldName: "La condicion",
    errorCode: "INVALID_PRODUCT_CONDITION",
    max: 40,
  }),
});

export const validateVendorProductCategoriesQuery = (query) => ({
  userId: requireUserId(query),
});

export const validateVendorProductsListQuery = (query) => ({
  userId: requireUserId(query),
});

export const validateUpdateVendorProfilePayload = (body) => ({
  userId: requireUserId(body),
  vendorName: asBoundedText({
    value: body?.vendorName,
    fieldName: "El nombre del comercio",
    errorCode: "INVALID_VENDOR_NAME",
    min: 2,
    max: 80,
    required: true,
  }),
  vendorCity: asBoundedText({
    value: body?.vendorCity,
    fieldName: "La ciudad del comercio",
    errorCode: "INVALID_VENDOR_CITY",
    min: 2,
    max: 80,
  }),
  vendorAddress: asBoundedText({
    value: body?.vendorAddress,
    fieldName: "La direccion del comercio",
    errorCode: "INVALID_VENDOR_ADDRESS",
    min: 8,
    max: 180,
  }),
  vendorPhone: asBoundedText({
    value: body?.vendorPhone,
    fieldName: "El telefono del comercio",
    errorCode: "INVALID_VENDOR_PHONE",
    min: 8,
    max: 20,
  }),
  vendorEmail: normalizeOptionalEmail(body?.vendorEmail),
  vendorLatitude: asOptionalCoordinate({
    value: body?.vendorLatitude,
    fieldName: "La latitud del comercio",
    errorCode: "INVALID_VENDOR_LATITUDE",
    min: -90,
    max: 90,
  }),
  vendorLongitude: asOptionalCoordinate({
    value: body?.vendorLongitude,
    fieldName: "La longitud del comercio",
    errorCode: "INVALID_VENDOR_LONGITUDE",
    min: -180,
    max: 180,
  }),
  vendorSector: asBoundedText({
    value: body?.vendorSector,
    fieldName: "El sector del comercio",
    errorCode: "INVALID_VENDOR_SECTOR",
    min: 2,
    max: 120,
  }),
});

export const validateCreateVendorProductPayload = (body) => ({
  userId: requireUserId(body),
  vendorName: asBoundedText({
    value: body?.vendorName,
    fieldName: "El nombre del comercio",
    errorCode: "INVALID_VENDOR_NAME",
    min: 2,
    max: 80,
  }),
  vendorCity: asBoundedText({
    value: body?.vendorCity,
    fieldName: "La ciudad del comercio",
    errorCode: "INVALID_VENDOR_CITY",
    min: 2,
    max: 80,
  }),
  name: asBoundedText({
    value: body?.name,
    fieldName: "El nombre del producto",
    errorCode: "INVALID_PRODUCT_NAME",
    min: 2,
    max: 100,
    required: true,
  }),
  categoryId: asRequiredText(
    body?.categoryId,
    "la categoria",
    "CATEGORY_ID_REQUIRED",
  ),
  price: asInteger({
    value: body?.price,
    fieldName: "El precio",
    errorCode: "INVALID_PRODUCT_PRICE",
    min: 1,
    max: 999999999,
  }),
  description: asBoundedText({
    value: body?.description,
    fieldName: "La descripcion",
    errorCode: "INVALID_PRODUCT_DESCRIPTION",
    min: 10,
    max: 1200,
    required: true,
  }),
  stock: asInteger({
    value: body?.stock,
    fieldName: "El stock",
    errorCode: "INVALID_PRODUCT_STOCK",
    min: 0,
    max: 999999,
  }),
  imageUrl: asBoundedText({
    value: body?.imageUrl,
    fieldName: "La imagen",
    errorCode: "INVALID_PRODUCT_IMAGE",
    min: 8,
    max: IMAGE_URL_MAX_LENGTH,
    required: true,
  }),
  ...validateOptionalProductFields(body),
});

export const validateVendorProductParams = (params) => ({
  productId: asRequiredText(
    params?.productId,
    "el identificador del producto",
    "PRODUCT_ID_REQUIRED",
  ),
});

export const validateUpdateVendorProductPayload = ({ params, body }) => {
  const payload = {
    ...validateVendorProductParams(params),
    userId: requireUserId(body),
  };

  if (hasOwn(body, "name")) {
    payload.name = asBoundedText({
      value: body?.name,
      fieldName: "El nombre del producto",
      errorCode: "INVALID_PRODUCT_NAME",
      min: 2,
      max: 100,
      required: true,
    });
  }

  if (hasOwn(body, "categoryId")) {
    payload.categoryId = asRequiredText(
      body?.categoryId,
      "la categoria",
      "CATEGORY_ID_REQUIRED",
    );
  }

  if (hasOwn(body, "price")) {
    payload.price = asInteger({
      value: body?.price,
      fieldName: "El precio",
      errorCode: "INVALID_PRODUCT_PRICE",
      min: 1,
      max: 999999999,
    });
  }

  if (hasOwn(body, "description")) {
    payload.description = asBoundedText({
      value: body?.description,
      fieldName: "La descripcion",
      errorCode: "INVALID_PRODUCT_DESCRIPTION",
      min: 10,
      max: 1200,
      required: true,
    });
  }

  if (hasOwn(body, "stock")) {
    payload.stock = asInteger({
      value: body?.stock,
      fieldName: "El stock",
      errorCode: "INVALID_PRODUCT_STOCK",
      min: 0,
      max: 999999,
    });
  }

  if (hasOwn(body, "imageUrl")) {
    payload.imageUrl = asBoundedText({
      value: body?.imageUrl,
      fieldName: "La imagen",
      errorCode: "INVALID_PRODUCT_IMAGE",
      min: 8,
      max: IMAGE_URL_MAX_LENGTH,
      required: true,
    });
  }

  for (const fieldName of ["brand", "location", "productType", "condition"]) {
    if (hasOwn(body, fieldName)) {
      payload[fieldName] = validateOptionalProductFields(body)[fieldName];
    }
  }

  const editableFields = [
    "name",
    "categoryId",
    "price",
    "description",
    "stock",
    "imageUrl",
    "brand",
    "location",
    "productType",
    "condition",
  ];

  if (!editableFields.some((fieldName) => fieldName in payload)) {
    throw new HttpError(
      400,
      "Debes enviar al menos un campo para actualizar.",
      "NO_PRODUCT_FIELDS_TO_UPDATE",
    );
  }

  return payload;
};

export const validateUpdateVendorProductStatusPayload = ({ params, body }) => ({
  ...validateVendorProductParams(params),
  userId: requireUserId(body),
  isActive: asBoolean(
    body?.isActive,
    "El estado activo del producto",
    "INVALID_PRODUCT_STATUS",
  ),
});

export const validatePublicVendorCatalogParams = (params) => ({
  vendorSlug: asRequiredText(
    params?.vendorSlug,
    "el identificador del comercio",
    "VENDOR_SLUG_REQUIRED",
  ),
});
