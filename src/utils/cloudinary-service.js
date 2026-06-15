import { v2 as cloudinary } from "cloudinary";
import HttpError from "./http-error.js";

const CLOUDINARY_ROOT_FOLDER = "proyecto_repdeli";

let configured = false;

const getCloudinaryConfig = () => ({
  cloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim(),
  apiKey: process.env.CLOUDINARY_API_KEY?.trim(),
  apiSecret: process.env.CLOUDINARY_API_SECRET?.trim(),
});

const ensureCloudinaryConfigured = () => {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();

  if (!cloudName || !apiKey || !apiSecret) {
    throw new HttpError(
      500,
      "Cloudinary no esta configurado. Revisa CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY y CLOUDINARY_API_SECRET en .env.",
      "CLOUDINARY_CONFIG_MISSING",
    );
  }

  if (!configured) {
    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });
    configured = true;
  }
};

const sanitizePublicId = (value, fallback = "imagen") => {
  const safeValue = String(value || "")
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return safeValue || fallback;
};

export const cloudinaryFolders = {
  profiles: `${CLOUDINARY_ROOT_FOLDER}/perfiles`,
  products: `${CLOUDINARY_ROOT_FOLDER}/productos`,
};

export const uploadImageDataUri = async ({
  imageDataUri,
  folder,
  publicIdPrefix,
}) => {
  ensureCloudinaryConfigured();

  try {
    const result = await cloudinary.uploader.upload(imageDataUri, {
      folder,
      public_id: `${sanitizePublicId(publicIdPrefix)}_${Date.now()}`,
      resource_type: "image",
      overwrite: false,
    });

    return {
      imageUrl: result.secure_url,
      publicId: result.public_id,
      width: result.width,
      height: result.height,
      format: result.format,
    };
  } catch (error) {
    throw new HttpError(
      502,
      "No se pudo subir la imagen a Cloudinary.",
      "CLOUDINARY_UPLOAD_FAILED",
      { reason: error?.message },
    );
  }
};
