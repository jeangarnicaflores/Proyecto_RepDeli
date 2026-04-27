import HttpError from "../../utils/http-error.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[0-9]{8,15}$/;
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{8,15}$/;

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
      "TERMS_REQUIRED"
    );
  }
};

const normalizePhone = (phone) => {
  const value = asOptionalString(phone);
  if (!value) return null;
  if (!PHONE_REGEX.test(value)) {
    throw new HttpError(400, "El telefono no tiene un formato valido.", "INVALID_PHONE");
  }
  return value;
};

const normalizeEmail = (email) => {
  const value = asOptionalString(email)?.toLowerCase() || null;
  if (!value) return null;
  if (!EMAIL_REGEX.test(value)) {
    throw new HttpError(400, "El correo no tiene un formato valido.", "INVALID_EMAIL");
  }
  return value;
};

<<<<<<< HEAD
const normalizeRole = (role) => {
  const value = asOptionalString(role)?.toUpperCase() || null;
  if (!value) return "CLIENTE";

  if (value !== "CLIENTE" && value !== "REPARTIDOR") {
    throw new HttpError(400, "El rol solo puede ser CLIENTE o REPARTIDOR.", "INVALID_ROLE");
  }

  return value;
};

=======
>>>>>>> a60ee05ca1aaa5d318799d3ee575ea8018d0635b
export const validateCheckAccountPayload = (body) => {
  const email = normalizeEmail(body?.email);
  const phone = normalizePhone(body?.phone);

  if (!email && !phone) {
    throw new HttpError(
      400,
      "Debes enviar al menos correo o telefono para validar.",
      "MISSING_IDENTIFIER"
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
<<<<<<< HEAD
  const role = normalizeRole(body?.role);
=======
>>>>>>> a60ee05ca1aaa5d318799d3ee575ea8018d0635b
  const termsVersion = asOptionalString(body?.termsVersion) || "v1";

  ensureAcceptedTerms(body?.acceptTerms);

  if (!email) {
    throw new HttpError(400, "El correo es obligatorio.", "EMAIL_REQUIRED");
  }

  if (!password) {
    throw new HttpError(400, "La contrasena es obligatoria.", "PASSWORD_REQUIRED");
  }

  if (!PASSWORD_REGEX.test(password)) {
    throw new HttpError(
      400,
      "La contrasena debe tener entre 8 y 15 caracteres, incluyendo mayuscula, minuscula, numero y simbolo.",
      "INVALID_PASSWORD_POLICY"
    );
  }

  if (password !== confirmPassword) {
    throw new HttpError(400, "La confirmacion de contrasena no coincide.", "PASSWORD_MISMATCH");
  }

  return {
    name,
    email,
    phone,
<<<<<<< HEAD
    role,
=======
>>>>>>> a60ee05ca1aaa5d318799d3ee575ea8018d0635b
    password,
    termsVersion,
  };
};

export const validateVerifyEmailPayload = (body) => {
  const token = asOptionalString(body?.token);
  if (!token) {
    throw new HttpError(400, "El token de verificacion es obligatorio.", "TOKEN_REQUIRED");
  }
  return { token };
};

export const validateResendVerificationPayload = (body) => {
  const email = normalizeEmail(body?.email);
  if (!email) {
    throw new HttpError(400, "Debes enviar el correo para reenviar.", "EMAIL_REQUIRED");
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
<<<<<<< HEAD
  const role = normalizeRole(body?.role);
=======
>>>>>>> a60ee05ca1aaa5d318799d3ee575ea8018d0635b
  const termsVersion = asOptionalString(body?.termsVersion) || "v1";

  ensureAcceptedTerms(body?.acceptTerms);

  if (!provider || (provider !== "GOOGLE" && provider !== "APPLE")) {
    throw new HttpError(400, "El proveedor debe ser GOOGLE o APPLE.", "INVALID_PROVIDER");
  }

  if (!providerAccountId) {
    throw new HttpError(400, "Falta el identificador del proveedor.", "PROVIDER_ID_REQUIRED");
  }

  if (!email && !phone) {
    throw new HttpError(
      400,
      "Google/Apple debe incluir al menos correo o telefono para continuar.",
      "MISSING_IDENTIFIER"
    );
  }

  return {
    cancelled: false,
    provider,
    providerAccountId,
    email,
    phone,
    name,
<<<<<<< HEAD
    role,
    termsVersion,
  };
};

export const validateLoginPayload = (body) => {
  const email = normalizeEmail(body?.email);
  const password = asOptionalString(body?.password);

  if (!email) {
    throw new HttpError(400, "Debes ingresar un correo valido.", "INVALID_EMAIL");
  }

  if (!password) {
    throw new HttpError(400, "Debes ingresar la contrasena.", "PASSWORD_REQUIRED");
  }

  return { email, password };
};

export const validateLogoutPayload = (body) => {
  const token = asOptionalString(body?.token);
  return { token };
};
=======
    termsVersion,
  };
};
>>>>>>> a60ee05ca1aaa5d318799d3ee575ea8018d0635b
