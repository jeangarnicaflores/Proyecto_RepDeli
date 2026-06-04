import HttpError from "../../utils/http-error.js";

const asOptionalText = (value) => {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean.length ? clean : null;
};

const normalizeSlug = (value) => {
  const text = asOptionalText(value)?.toLowerCase() || null;
  if (!text) return null;

  if (!/^[a-z0-9-]+$/.test(text)) {
    throw new HttpError(
      400,
      "El filtro debe usar solo letras minusculas, numeros y guion.",
      "INVALID_FILTER",
    );
  }

  return text;
};

const toBoundedInt = ({
  value,
  fallback,
  min,
  max,
  errorCode,
  errorMessage,
}) => {
  if (value === undefined || value === null || value === "") return fallback;

  const numeric = Number(value);
  if (!Number.isInteger(numeric) || numeric < min || numeric > max) {
    throw new HttpError(400, errorMessage, errorCode);
  }

  return numeric;
};

const toOptionalPrice = (value, errorCode, errorMessage) => {
  if (value === undefined || value === null || value === "") return null;

  const numeric = Number(value);

  if (!Number.isInteger(numeric) || numeric < 0) {
    throw new HttpError(400, errorMessage, errorCode);
  }

  return numeric;
};

const normalizeFeatured = (value) => {
  if (value === undefined || value === null || value === "") return null;

  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;

  throw new HttpError(
    400,
    "El filtro featured debe ser true o false.",
    "INVALID_FEATURED_FILTER",
  );
};

export const validateCatalogListQuery = (query) => {
  const page = toBoundedInt({
    value: query?.page,
    fallback: 1,
    min: 1,
    max: 500,
    errorCode: "INVALID_PAGE",
    errorMessage: "La pagina debe ser un numero entero entre 1 y 500.",
  });

  const limit = toBoundedInt({
    value: query?.limit,
    fallback: 20,
    min: 1,
    max: 50,
    errorCode: "INVALID_LIMIT",
    errorMessage: "El limite debe ser un numero entero entre 1 y 50.",
  });

  const minPrice = toOptionalPrice(
    query?.minPrice,
    "INVALID_MIN_PRICE",
    "El precio minimo debe ser un numero entero mayor o igual a 0.",
  );

  const maxPrice = toOptionalPrice(
    query?.maxPrice,
    "INVALID_MAX_PRICE",
    "El precio maximo debe ser un numero entero mayor o igual a 0.",
  );

  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    throw new HttpError(
      400,
      "El precio minimo no puede ser mayor que el precio maximo.",
      "INVALID_PRICE_RANGE",
    );
  }

  const q = asOptionalText(query?.q);
  const categorySlug = normalizeSlug(query?.category);
  const vendorSlug = normalizeSlug(query?.vendor);
  const brand = asOptionalText(query?.brand);
  const location = asOptionalText(query?.location);
  const productType = asOptionalText(query?.productType);
  const featured = normalizeFeatured(query?.featured);
  const onlyAvailable =
    query?.available === true || query?.available === "true";

  return {
    q,
    page,
    limit,
    skip: (page - 1) * limit,
    categorySlug,
    vendorSlug,
    brand,
    location,
    productType,
    minPrice,
    maxPrice,
    featured,
    onlyAvailable,
  };
};

export const validateCatalogSuggestionsQuery = (query) => {
  const q = asOptionalText(query?.q);
  return { q };
};

export const validateProductIdParams = (params) => {
  const productId = asOptionalText(params?.productId);
  if (!productId) {
    throw new HttpError(
      400,
      "Debes enviar el identificador del producto.",
      "PRODUCT_ID_REQUIRED",
    );
  }

  return { productId };
};
