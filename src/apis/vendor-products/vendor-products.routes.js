import { Router } from "express";
import {
  createVendorProductController,
  listPublicVendorCatalogController,
  listVendorProductCategoriesController,
  listVendorProductsController,
  updateVendorProfileController,
  updateVendorProductController,
  updateVendorProductStatusController,
} from "./vendor-products.controller.js";

const router = Router();

router.get("/categories", listVendorProductCategoriesController);
router.get("/public/:vendorSlug", listPublicVendorCatalogController);
router.get("/", listVendorProductsController);
router.post("/", createVendorProductController);
router.patch("/profile", updateVendorProfileController);
router.patch("/:productId/status", updateVendorProductStatusController);
router.patch("/:productId", updateVendorProductController);

export default router;
