import { Router } from "express";
import {
  assignDeliveryOrderController,
  getActiveDeliveryOrderController,
  getDriverDashboardController,
  listAvailableDeliveryOrdersController,
  listDeliveryHistoryController,
  updateDriverAvailabilityController,
} from "./deliveries.controller.js";

const router = Router();

router.get("/me", getDriverDashboardController);
router.patch("/availability", updateDriverAvailabilityController);
router.get("/available-orders", listAvailableDeliveryOrdersController);
router.get("/orders/active", getActiveDeliveryOrderController);
router.post("/orders/:orderId/assign", assignDeliveryOrderController);
router.get("/history", listDeliveryHistoryController);

export default router;
