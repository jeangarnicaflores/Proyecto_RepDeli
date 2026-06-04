import { Router } from "express";
import {
  getCatalogProductDetailController,
  getCatalogSuggestionsController,
  listCatalogProductsController,
} from "./catalog.controller.js";

const router = Router();

router.get("/products", listCatalogProductsController);
router.get("/products/:productId", getCatalogProductDetailController);
router.get("/suggestions", getCatalogSuggestionsController);

export default router;
