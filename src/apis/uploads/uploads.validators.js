import HttpError from "../../utils/http-error.js";

const MAX_IMAGE_DATA_URI_LENGTH = 10 * 1024 * 1024;
const IMAGE_DATA_URI_REGEX = /^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=\r\n]+$/i;

const asOptionalString = (value) => {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length ? text : null;
};

const normalizeImageDataUri = (value) => {
  if (typeof value !== "string") {
    throw new HttpError(
      400,
      "Debes enviar una imagen en formato base64.",
      "IMAGE_REQUIRED",
    );
  }

  const imageDataUri = value.trim();

  if (!IMAGE_DATA_URI_REGEX.test(imageDataUri)) {
    throw new HttpError(
      400,
      "La imagen debe enviarse como data:image/...;base64,...",
      "INVALID_IMAGE_DATA_URI",
    );
  }

  if (imageDataUri.length > MAX_IMAGE_DATA_URI_LENGTH) {
    throw new HttpError(
      413,
      "La imagen es demasiado grande. Selecciona una foto mas liviana.",
      "IMAGE_TOO_LARGE",
    );
  }

  return imageDataUri.replace(/\s/g, "");
};

export const validateProfileImageUploadPayload = (body) => ({
  userId: asOptionalString(body?.userId),
  imageDataUri: normalizeImageDataUri(body?.imageDataUri),
});

export const validateProductImageUploadPayload = (body) => ({
  productId: asOptionalString(body?.productId),
  imageDataUri: normalizeImageDataUri(body?.imageDataUri),
});
