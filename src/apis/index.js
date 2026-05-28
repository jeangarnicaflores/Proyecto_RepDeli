import { Router } from "express";
import healthRoutes from "./health/health.routes.js";
import authRoutes from "./auth/auth.routes.js";
import catalogRoutes from "./catalog/catalog.routes.js";

const router = Router();

router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/catalog", catalogRoutes);

export default router;
