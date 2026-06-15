import {
  uploadProductImage,
  uploadProfileImage,
} from "./uploads.service.js";
import {
  validateProductImageUploadPayload,
  validateProfileImageUploadPayload,
} from "./uploads.validators.js";

export const uploadProfileImageController = async (req, res, next) => {
  try {
    const payload = validateProfileImageUploadPayload(req.body);
    const result = await uploadProfileImage(payload);
    res.status(201).json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const uploadProductImageController = async (req, res, next) => {
  try {
    const payload = validateProductImageUploadPayload(req.body);
    const result = await uploadProductImage(payload);
    res.status(201).json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};
