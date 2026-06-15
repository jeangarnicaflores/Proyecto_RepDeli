import { Router } from "express";
import {
  listNotificationsController,
  markNotificationAsReadController,
} from "./notifications.controller.js";

const router = Router();

router.get("/", listNotificationsController);
router.patch("/:notificationId/read", markNotificationAsReadController);

export default router;
