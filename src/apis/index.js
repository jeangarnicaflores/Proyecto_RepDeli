import { Router } from "express";
import healthRoutes from "./health/health.routes.js";
import authRoutes from "./auth/auth.routes.js";
import catalogRoutes from "./catalog/catalog.routes.js";
import favoriteRoutes from "./Favorites/favorites.routes.js";
import orderRoutes from "./orders/orders.routes.js";
import uploadRoutes from "./uploads/uploads.routes.js";

const router = Router();

router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/catalog", catalogRoutes);
router.use("/favorites", favoriteRoutes);
router.use("/orders", orderRoutes);
router.use("/uploads", uploadRoutes);

export default router;
