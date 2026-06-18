import { Router } from "express";
import {
  createVendorProductController,
  listVendorProductCategoriesController,
  listVendorProductsController,
  updateVendorProductController,
  updateVendorProductStatusController,
} from "./vendor-products.controller.js";

const router = Router();

router.get("/categories", listVendorProductCategoriesController);
router.get("/", listVendorProductsController);
router.post("/", createVendorProductController);
router.patch("/:productId/status", updateVendorProductStatusController);
router.patch("/:productId", updateVendorProductController);

export default router;
