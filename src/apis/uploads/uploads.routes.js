import { Router } from "express";
import {
  uploadProductImageController,
  uploadProfileImageController,
} from "./uploads.controller.js";

const router = Router();

router.post("/profile-image", uploadProfileImageController);
router.post("/product-image", uploadProductImageController);

export default router;
