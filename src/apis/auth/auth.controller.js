import {
  checkAccountAvailability,
  registerWithEmail,
  registerWithOAuth,
  resendVerificationEmail,
  verifyEmail,
} from "./auth.service.js";
import {
  validateCheckAccountPayload,
  validateEmailRegistrationPayload,
  validateOAuthRegistrationPayload,
  validateResendVerificationPayload,
  validateVerifyEmailPayload,
} from "./auth.validators.js";

export const checkAccountController = async (req, res, next) => {
  try {
    const payload = validateCheckAccountPayload(req.body);
    const result = await checkAccountAvailability(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const registerWithEmailController = async (req, res, next) => {
  try {
    const payload = validateEmailRegistrationPayload(req.body);
    const result = await registerWithEmail(payload);
    res.status(201).json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const verifyEmailController = async (req, res, next) => {
  try {
    const payload = validateVerifyEmailPayload(req.body);
    const result = await verifyEmail(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const resendVerificationController = async (req, res, next) => {
  try {
    const payload = validateResendVerificationPayload(req.body);
    const result = await resendVerificationEmail(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const registerWithOAuthController = async (req, res, next) => {
  try {
    const payload = validateOAuthRegistrationPayload(req.body);
    const result = await registerWithOAuth(payload);
    const status = result.created ? 201 : 200;
    res.status(status).json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};
