import {
  addFavorite,
  checkFavorite,
  listFavorites,
  removeFavorite,
} from "./favorites.service.js";
import {
  validateFavoriteCheckQuery,
  validateFavoritePayload,
  validateUserIdQuery,
} from "./favorites.validators.js";

export const listFavoritesController = async (req, res, next) => {
  try {
    const payload = validateUserIdQuery(req.query);
    const result = await listFavorites(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const addFavoriteController = async (req, res, next) => {
  try {
    const payload = validateFavoritePayload(req.body);
    const result = await addFavorite(payload);
    res.status(201).json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const removeFavoriteController = async (req, res, next) => {
  try {
    const payload = validateFavoritePayload(req.body);
    const result = await removeFavorite(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const checkFavoriteController = async (req, res, next) => {
  try {
    const payload = validateFavoriteCheckQuery(req.query);
    const result = await checkFavorite(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};
