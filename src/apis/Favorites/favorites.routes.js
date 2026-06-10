import { Router } from "express";
import {
  addFavoriteController,
  checkFavoriteController,
  listFavoritesController,
  removeFavoriteController,
} from "./favorites.controller.js";

const router = Router();

router.get("/", listFavoritesController);
router.get("/check", checkFavoriteController);
router.post("/", addFavoriteController);
router.delete("/", removeFavoriteController);

export default router;
