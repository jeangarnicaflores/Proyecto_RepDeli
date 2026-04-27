import { Router } from "express";
import {
  checkAccountController,
  loginController,
  logoutController,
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
router.post("/login", loginController);
router.post("/logout", logoutController);

export default router;
