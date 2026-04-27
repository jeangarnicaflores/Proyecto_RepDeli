import { Router } from "express";
import {
  checkAccountController,
<<<<<<< HEAD
  loginController,
  logoutController,
=======
>>>>>>> a60ee05ca1aaa5d318799d3ee575ea8018d0635b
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
<<<<<<< HEAD
router.post("/login", loginController);
router.post("/logout", logoutController);
=======
>>>>>>> a60ee05ca1aaa5d318799d3ee575ea8018d0635b

export default router;
