import HttpError from "../../utils/http-error.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[0-9]{8,15}$/;
const PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{8,15}$/;
const PASSWORD_POLICY_MESSAGE =
  "La contrasena debe tener entre 8 y 15 caracteres, incluyendo mayuscula, minuscula, numero y simbolo.";

const asOptionalString = (value) => {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length ? text : null;
};

const ensureAcceptedTerms = (acceptTerms) => {
  if (acceptTerms !== true) {
    throw new HttpError(
      400,
      "Debes aceptar Terminos y Privacidad para continuar.",
      "TERMS_REQUIRED",
    );
  }
};

const normalizePhone = (phone) => {
  const value = asOptionalString(phone);
  if (!value) return null;
  if (!PHONE_REGEX.test(value)) {
    throw new HttpError(
      400,
      "El telefono no tiene un formato valido.",
      "INVALID_PHONE",
    );
  }
  return value;
};

const normalizeEmail = (email) => {
  const value = asOptionalString(email)?.toLowerCase() || null;
  if (!value) return null;
  if (!EMAIL_REGEX.test(value)) {
    throw new HttpError(
      400,
      "El correo no tiene un formato valido.",
      "INVALID_EMAIL",
    );
  }
  return value;
};

const normalizeRole = (role) => {
  const value = asOptionalString(role)?.toUpperCase() || null;
  if (!value) return "CLIENTE";

  if (value !== "CLIENTE" && value !== "REPARTIDOR" && value !== "VENDEDOR") {
    throw new HttpError(
      400,
      "El rol solo puede ser CLIENTE, REPARTIDOR o VENDEDOR.",
      "INVALID_ROLE",
    );
  }

  return value;
};

export const validateCheckAccountPayload = (body) => {
  const email = normalizeEmail(body?.email);
  const phone = normalizePhone(body?.phone);

  if (!email && !phone) {
    throw new HttpError(
      400,
      "Debes enviar al menos correo o telefono para validar.",
      "MISSING_IDENTIFIER",
    );
  }

  return { email, phone };
};

export const validateEmailRegistrationPayload = (body) => {
  const email = normalizeEmail(body?.email);
  const phone = normalizePhone(body?.phone);
  const name = asOptionalString(body?.name);
  const password = asOptionalString(body?.password);
  const confirmPassword = asOptionalString(body?.confirmPassword);
  const role = normalizeRole(body?.role);
  const termsVersion = asOptionalString(body?.termsVersion) || "v1";

  ensureAcceptedTerms(body?.acceptTerms);

  if (!email) {
    throw new HttpError(400, "El correo es obligatorio.", "EMAIL_REQUIRED");
  }

  if (!password) {
    throw new HttpError(
      400,
      "La contrasena es obligatoria.",
      "PASSWORD_REQUIRED",
    );
  }

  if (!PASSWORD_REGEX.test(password)) {
    throw new HttpError(
      400,
      PASSWORD_POLICY_MESSAGE,
      "INVALID_PASSWORD_POLICY",
    );
  }

  if (password !== confirmPassword) {
    throw new HttpError(
      400,
      "La confirmacion de contrasena no coincide.",
      "PASSWORD_MISMATCH",
    );
  }

  return {
    name,
    email,
    phone,
    role,
    password,
    termsVersion,
  };
};

export const validateVerifyEmailPayload = (body) => {
  const token = asOptionalString(body?.token);
  if (!token) {
    throw new HttpError(
      400,
      "El token de verificacion es obligatorio.",
      "TOKEN_REQUIRED",
    );
  }
  return { token };
};

export const validateResendVerificationPayload = (body) => {
  const email = normalizeEmail(body?.email);
  if (!email) {
    throw new HttpError(
      400,
      "Debes enviar el correo para reenviar.",
      "EMAIL_REQUIRED",
    );
  }
  return { email };
};

export const validateOAuthRegistrationPayload = (body) => {
  const cancelled = body?.cancelled === true;
  const provider = asOptionalString(body?.provider)?.toUpperCase() || null;

  if (cancelled) {
    return { cancelled: true, provider };
  }

  const providerAccountId = asOptionalString(body?.providerAccountId);
  const email = normalizeEmail(body?.email);
  const phone = normalizePhone(body?.phone);
  const name = asOptionalString(body?.name);
  const role = normalizeRole(body?.role);
  const termsVersion = asOptionalString(body?.termsVersion) || "v1";

  ensureAcceptedTerms(body?.acceptTerms);

  if (!provider || (provider !== "GOOGLE" && provider !== "APPLE")) {
    throw new HttpError(
      400,
      "El proveedor debe ser GOOGLE o APPLE.",
      "INVALID_PROVIDER",
    );
  }

  if (!providerAccountId) {
    throw new HttpError(
      400,
      "Falta el identificador del proveedor.",
      "PROVIDER_ID_REQUIRED",
    );
  }

  if (!email && !phone) {
    throw new HttpError(
      400,
      "Google/Apple debe incluir al menos correo o telefono para continuar.",
      "MISSING_IDENTIFIER",
    );
  }

  return {
    cancelled: false,
    provider,
    providerAccountId,
    email,
    phone,
    name,
    role,
    termsVersion,
  };
};

export const validateLoginPayload = (body) => {
  const email = normalizeEmail(body?.email);
  const password = asOptionalString(body?.password);

  if (!email) {
    throw new HttpError(
      400,
      "Debes ingresar un correo valido.",
      "INVALID_EMAIL",
    );
  }

  if (!password) {
    throw new HttpError(
      400,
      "Debes ingresar la contrasena.",
      "PASSWORD_REQUIRED",
    );
  }

  return { email, password };
};

export const validateRecoverPasswordPayload = (body) => {
  const email = normalizeEmail(body?.email);

  if (!email) {
    throw new HttpError(
      400,
      "Debes ingresar un correo valido.",
      "INVALID_EMAIL",
    );
  }

  return { email };
};

export const validateLogoutPayload = (body) => {
  const token = asOptionalString(body?.token);
  return { token };
};

export const validateChangePasswordPayload = (body) => {
  const email = normalizeEmail(body?.email);
  const currentPassword = asOptionalString(body?.currentPassword);
  const newPassword = asOptionalString(body?.newPassword);

  if (!email) {
    throw new HttpError(400, "El correo es obligatorio.", "EMAIL_REQUIRED");
  }

  if (!currentPassword) {
    throw new HttpError(
      400,
      "La contrasena actual es obligatoria.",
      "CURRENT_PASSWORD_REQUIRED",
    );
  }

  if (!newPassword) {
    throw new HttpError(
      400,
      "La nueva contrasena es obligatoria.",
      "NEW_PASSWORD_REQUIRED",
    );
  }

  if (currentPassword === newPassword) {
    throw new HttpError(
      400,
      "La nueva contrasena debe ser diferente.",
      "SAME_PASSWORD",
    );
  }

  if (!PASSWORD_REGEX.test(newPassword)) {
    throw new HttpError(
      400,
      PASSWORD_POLICY_MESSAGE,
      "INVALID_PASSWORD_POLICY",
    );
  }

  return {
    email,
    currentPassword,
    newPassword,
  };
};

export const validateUpdateProfilePayload = (body) => {
  const userId = asOptionalString(body?.userId);
  const name = asOptionalString(body?.name);
  const alias = asOptionalString(body?.alias);
  const photoUrl = asOptionalString(body?.photoUrl);
  const email = normalizeEmail(body?.email);

  if (!userId) {
    throw new HttpError(400, "El usuario es obligatorio.", "USER_REQUIRED");
  }

  if (!name || name.length > 80) {
    throw new HttpError(
      400,
      "El nombre debe tener entre 1 y 80 caracteres.",
      "INVALID_NAME",
    );
  }

  if (alias && !/^[A-Za-z0-9]{1,15}$/.test(alias)) {
    throw new HttpError(
      400,
      "El alias debe tener maximo 15 caracteres, sin espacios y solo letras o numeros.",
      "INVALID_ALIAS",
    );
  }

  return {
    userId,
    name,
    alias,
    photoUrl,
    email,
  };
};

export const validateUpdatePreferencesPayload = (body) => {
  const userId = asOptionalString(body?.userId);
  const language = asOptionalString(body?.language);
  const theme = asOptionalString(body?.theme);
  const explicitContent = body?.explicitContent;
  const showRecentActivity = body?.showRecentActivity;
  const orderNotifications = body?.orderNotifications;
  const promotionNotifications = body?.promotionNotifications;

  if (!userId) {
    throw new HttpError(400, "El usuario es obligatorio.", "USER_REQUIRED");
  }

  if (language !== "es" && language !== "en") {
    throw new HttpError(
      400,
      "El idioma solo puede ser es o en.",
      "INVALID_LANGUAGE",
    );
  }

  if (theme !== "LIGHT" && theme !== "DARK" && theme !== "SYSTEM") {
    throw new HttpError(
      400,
      "El tema solo puede ser LIGHT, DARK o SYSTEM.",
      "INVALID_THEME",
    );
  }

  if (typeof explicitContent !== "boolean") {
    throw new HttpError(
      400,
      "El contenido explicito debe ser verdadero o falso.",
      "INVALID_EXPLICIT_CONTENT",
    );
  }

  if (typeof showRecentActivity !== "boolean") {
    throw new HttpError(
      400,
      "La actividad reciente debe ser verdadera o falsa.",
      "INVALID_RECENT_ACTIVITY",
    );
  }

  if (typeof orderNotifications !== "boolean") {
    throw new HttpError(
      400,
      "Las notificaciones de pedido deben ser verdaderas o falsas.",
      "INVALID_ORDER_NOTIFICATIONS",
    );
  }

  if (typeof promotionNotifications !== "boolean") {
    throw new HttpError(
      400,
      "Las notificaciones promocionales deben ser verdaderas o falsas.",
      "INVALID_PROMOTION_NOTIFICATIONS",
    );
  }

  return {
    userId,
    language,
    theme,
    explicitContent,
    showRecentActivity,
    orderNotifications,
    promotionNotifications,
  };
};
