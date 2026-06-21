import { Router } from "express";
import {
  createOrderController,
  getOrderDetailController,
  getOrderTrackingController,
  listOrdersController,
  listVendorOrdersController,
  updateOrderStatusController,
  updateVendorOrderStatusController,
} from "./orders.controller.js";

const router = Router();

router.get("/vendor", listVendorOrdersController);

router.get("/", listOrdersController);
router.get("/:orderId/tracking", getOrderTrackingController);
router.patch("/:orderId/status", updateOrderStatusController);
router.patch("/:orderId/vendor-status", updateVendorOrderStatusController);
router.get("/:orderId", getOrderDetailController);
router.post("/", createOrderController);

export default router;
