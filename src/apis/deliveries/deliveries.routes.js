import { Router } from "express";
import {
  assignDeliveryOrderController,
  confirmDeliveryOrderController,
  markDeliveryOrderOnWayController,
  getActiveDeliveryOrderController,
  getDriverDashboardController,
  listAvailableDeliveryOrdersController,
  listDeliveryHistoryController,
  updateDeliveryLocationController,
  updateDriverAvailabilityController,
} from "./deliveries.controller.js";

const router = Router();

router.get("/me", getDriverDashboardController);
router.patch("/availability", updateDriverAvailabilityController);
router.get("/available-orders", listAvailableDeliveryOrdersController);
router.get("/orders/active", getActiveDeliveryOrderController);
router.post("/orders/:orderId/assign", assignDeliveryOrderController);
router.patch("/orders/:orderId/location", updateDeliveryLocationController);
router.patch("/orders/:orderId/status", markDeliveryOrderOnWayController);
router.patch("/orders/:orderId/deliver", confirmDeliveryOrderController);
router.get("/history", listDeliveryHistoryController);

export default router;
