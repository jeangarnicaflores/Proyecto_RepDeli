import {
  createVendorProduct,
  listPublicVendorCatalog,
  listVendorProductCategories,
  listVendorProducts,
  updateVendorProfile,
  updateVendorProduct,
  updateVendorProductStatus,
} from "./vendor-products.service.js";
import {
  validateCreateVendorProductPayload,
  validatePublicVendorCatalogParams,
  validateUpdateVendorProfilePayload,
  validateUpdateVendorProductPayload,
  validateUpdateVendorProductStatusPayload,
  validateVendorProductCategoriesQuery,
  validateVendorProductsListQuery,
} from "./vendor-products.validators.js";

export const listVendorProductCategoriesController = async (req, res, next) => {
  try {
    const payload = validateVendorProductCategoriesQuery(req.query);
    const result = await listVendorProductCategories(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const listVendorProductsController = async (req, res, next) => {
  try {
    const payload = validateVendorProductsListQuery(req.query);
    const result = await listVendorProducts(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const createVendorProductController = async (req, res, next) => {
  try {
    const payload = validateCreateVendorProductPayload(req.body);
    const result = await createVendorProduct(payload);
    res.status(201).json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const updateVendorProfileController = async (req, res, next) => {
  try {
    const payload = validateUpdateVendorProfilePayload(req.body);
    const result = await updateVendorProfile(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const updateVendorProductController = async (req, res, next) => {
  try {
    const payload = validateUpdateVendorProductPayload({
      params: req.params,
      body: req.body,
    });
    const result = await updateVendorProduct(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const updateVendorProductStatusController = async (req, res, next) => {
  try {
    const payload = validateUpdateVendorProductStatusPayload({
      params: req.params,
      body: req.body,
    });
    const result = await updateVendorProductStatus(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const listPublicVendorCatalogController = async (req, res, next) => {
  try {
    const payload = validatePublicVendorCatalogParams(req.params);
    const result = await listPublicVendorCatalog(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};
