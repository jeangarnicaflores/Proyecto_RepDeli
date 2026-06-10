import HttpError from "../../utils/http-error.js";

const asRequiredText = (value, fieldName, errorCode) => {
  if (typeof value !== "string") {
    throw new HttpError(400, `Debes enviar ${fieldName}.`, errorCode);
  }

  const clean = value.trim();

  if (!clean) {
    throw new HttpError(400, `Debes enviar ${fieldName}.`, errorCode);
  }

  return clean;
};

export const validateUserIdQuery = (query) => {
  const userId = asRequiredText(
    query?.userId,
    "el identificador del usuario",
    "USER_ID_REQUIRED",
  );

  return { userId };
};

export const validateFavoritePayload = (body) => {
  const userId = asRequiredText(
    body?.userId,
    "el identificador del usuario",
    "USER_ID_REQUIRED",
  );

  const productId = asRequiredText(
    body?.productId,
    "el identificador del producto",
    "PRODUCT_ID_REQUIRED",
  );

  return { userId, productId };
};

export const validateFavoriteCheckQuery = (query) => {
  const userId = asRequiredText(
    query?.userId,
    "el identificador del usuario",
    "USER_ID_REQUIRED",
  );

  const productId = asRequiredText(
    query?.productId,
    "el identificador del producto",
    "PRODUCT_ID_REQUIRED",
  );

  return { userId, productId };
};
