import {
  checkAccountAvailability,
  loginWithEmail,
  logoutSession,
  recoverPassword,
  registerWithEmail,
  registerWithOAuth,
  resendVerificationEmail,
  verifyEmail,
  changePassword,
  updateProfile,
  updatePreferences,
} from "./auth.service.js";
import {
  validateCheckAccountPayload,
  validateEmailRegistrationPayload,
  validateLoginPayload,
  validateOAuthRegistrationPayload,
  validateLogoutPayload,
  validateRecoverPasswordPayload,
  validateResendVerificationPayload,
  validateVerifyEmailPayload,
  validateChangePasswordPayload,
  validateUpdateProfilePayload,
  validateUpdatePreferencesPayload,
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

const getTokenFromAuthorization = (authorizationHeader) => {
  if (!authorizationHeader || typeof authorizationHeader !== "string")
    return null;
  if (!authorizationHeader.startsWith("Bearer ")) return null;
  const token = authorizationHeader.replace("Bearer ", "").trim();
  return token || null;
};

export const loginController = async (req, res, next) => {
  try {
    const payload = validateLoginPayload(req.body);
    const result = await loginWithEmail({
      ...payload,
      userAgent: req.headers["user-agent"],
      ipAddress: req.ip,
    });
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const recoverPasswordController = async (req, res, next) => {
  try {
    const payload = validateRecoverPasswordPayload(req.body);
    const result = await recoverPassword(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const logoutController = async (req, res, next) => {
  try {
    const payload = validateLogoutPayload(req.body);
    const authToken = getTokenFromAuthorization(req.headers.authorization);

    const result = await logoutSession({
      token: payload.token || authToken,
    });

    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const changePasswordController = async (req, res, next) => {
  try {
    const payload = validateChangePasswordPayload(req.body);
    const result = await changePassword(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const updateProfileController = async (req, res, next) => {
  try {
    const payload = validateUpdateProfilePayload(req.body);
    const result = await updateProfile(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const updatePreferencesController = async (req, res, next) => {
  try {
    const payload = validateUpdatePreferencesPayload(req.body);
    const result = await updatePreferences(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};
