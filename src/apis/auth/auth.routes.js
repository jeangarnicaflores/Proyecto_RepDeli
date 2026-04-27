import { Router } from "express";
import {
  checkAccountController,
  registerWithEmailController,
  registerWithOAuthController,
  resendVerificationController,
  verifyEmailController,
} from "./auth.controller.js";

const router = Router();

router.post("/register/check-account", checkAccountController);
router.post("/register/email", registerWithEmailController);
router.post("/register/verify-email", verifyEmailController);
router.post("/register/resend-verification", resendVerificationController);
router.post("/register/oauth", registerWithOAuthController);

export default router;
