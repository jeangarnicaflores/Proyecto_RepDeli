import {
  getCatalogProductDetail,
  getCatalogSuggestions,
  listCatalogProducts,
} from "./catalog.service.js";
import {
  validateCatalogListQuery,
  validateCatalogSuggestionsQuery,
  validateProductIdParams,
} from "./catalog.validators.js";

export const listCatalogProductsController = async (req, res, next) => {
  try {
    const filters = validateCatalogListQuery(req.query);
    const result = await listCatalogProducts(filters);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const getCatalogProductDetailController = async (req, res, next) => {
  try {
    const payload = validateProductIdParams(req.params);
    const result = await getCatalogProductDetail(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const getCatalogSuggestionsController = async (req, res, next) => {
  try {
    const payload = validateCatalogSuggestionsQuery(req.query);
    const result = await getCatalogSuggestions(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};
