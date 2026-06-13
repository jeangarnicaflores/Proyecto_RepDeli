import { Router } from "express";
import {
  createOrderController,
  getOrderDetailController,
  listOrdersController,
} from "./orders.controller.js";

const router = Router();

router.get("/", listOrdersController);
router.get("/:orderId", getOrderDetailController);
router.post("/", createOrderController);

export default router;
