import { Router } from "express";
import {
  checkAccountController,
  loginController,
  logoutController,
  recoverPasswordController,
  registerWithEmailController,
  registerWithOAuthController,
  resendVerificationController,
  verifyEmailController,
  changePasswordController,
  updateProfileController,
  updatePreferencesController,
} from "./auth.controller.js";

const router = Router();

router.post("/register/check-account", checkAccountController);
router.post("/register/email", registerWithEmailController);
router.post("/register/verify-email", verifyEmailController);
router.post("/register/resend-verification", resendVerificationController);
router.post("/register/oauth", registerWithOAuthController);
router.post("/login", loginController);
router.post("/recover-password", recoverPasswordController);
router.post("/logout", logoutController);
router.patch("/change-password", changePasswordController);
router.patch("/profile", updateProfileController);
router.patch("/preferences", updatePreferencesController);

export default router;
