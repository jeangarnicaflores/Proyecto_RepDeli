import prisma from "../../connections/prisma.js";
import HttpError from "../../utils/http-error.js";
import {
  sendTemporaryPasswordEmail,
  sendWelcomeEmail,
} from "../../utils/email-service.js";
import {
  generateSessionToken,
  generateTemporaryPassword,
  generateVerificationToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "../../utils/security.js";

const TOKEN_TTL_MINUTES = Number(process.env.EMAIL_TOKEN_TTL_MINUTES || 30);
const LOGIN_MAX_FAILED_ATTEMPTS = Number(
  process.env.LOGIN_MAX_FAILED_ATTEMPTS || 5,
);
const LOGIN_LOCK_MINUTES = Number(process.env.LOGIN_LOCK_MINUTES || 5);
const SESSION_TTL_HOURS = Number(process.env.SESSION_TTL_HOURS || 24);
const RECOVERY_MESSAGE =
  "Si el correo existe, enviaremos una contrasena temporal a esa cuenta.";

const asPublicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  accountStatus: user.accountStatus,
  mustChangePassword: Boolean(user.mustChangePassword),
  emailVerifiedAt: user.emailVerifiedAt,
  alias: user.alias,
  photoUrl: user.photoUrl,
  language: user.language,
  theme: user.theme,
  explicitContent: user.explicitContent,
  showRecentActivity: user.showRecentActivity,
  orderNotifications: user.orderNotifications,
  promotionNotifications: user.promotionNotifications,
  createdAt: user.createdAt,
});

const invalidCredentialsError = () =>
  new HttpError(401, "Datos incorrectos.", "INVALID_CREDENTIALS");

const buildRetryAfterSeconds = (lockedUntil) =>
  Math.max(Math.ceil((lockedUntil.getTime() - Date.now()) / 1000), 1);

const createVerificationToken = async (tx, userId) => {
  const token = generateVerificationToken();
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MINUTES * 60 * 1000);

  const record = await tx.emailVerificationToken.create({
    data: {
      userId,
      token,
      expiresAt,
    },
  });

  return record;
};

const createSession = async ({ userId, userAgent, ipAddress }) => {
  const rawToken = generateSessionToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      userAgent: userAgent || null,
      ipAddress: ipAddress || null,
    },
  });

  return {
    accessToken: rawToken,
    tokenType: "Bearer",
    expiresAt,
  };
};

const registerFailedLoginAttempt = async (user) => {
  const attempts = (user.failedLoginAttempts || 0) + 1;

  if (attempts >= LOGIN_MAX_FAILED_ATTEMPTS) {
    const lockedUntil = new Date(Date.now() + LOGIN_LOCK_MINUTES * 60 * 1000);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil,
      },
    });

    const retryAfterSeconds = buildRetryAfterSeconds(lockedUntil);
    throw new HttpError(
      429,
      `Demasiados intentos. Espera ${retryAfterSeconds} segundos para volver a intentar.`,
      "TOO_MANY_ATTEMPTS",
      { retryAfterSeconds },
    );
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      failedLoginAttempts: attempts,
    },
  });

  throw invalidCredentialsError();
};

const assertUserCanLogin = (user) => {
  if (user.accountStatus === "SUSPENDED") {
    throw new HttpError(
      403,
      "Tu cuenta esta suspendida temporalmente. Contacta soporte para solucionarlo.",
      "ACCOUNT_SUSPENDED",
      {
        steps: ["contactar_soporte", "esperar_reactivacion"],
      },
    );
  }

  if (user.accountStatus === "PENDING_VERIFICATION" || !user.emailVerifiedAt) {
    throw new HttpError(
      403,
      "Tu cuenta aun no esta confirmada. Verifica tu correo para poder iniciar sesion.",
      "ACCOUNT_UNCONFIRMED",
      {
        steps: ["verificar_correo", "reenviar_confirmacion"],
      },
    );
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    const retryAfterSeconds = buildRetryAfterSeconds(user.lockedUntil);
    throw new HttpError(
      429,
      `Demasiados intentos. Espera ${retryAfterSeconds} segundos para volver a intentar.`,
      "TOO_MANY_ATTEMPTS",
      { retryAfterSeconds },
    );
  }
};

export const checkAccountAvailability = async ({ email, phone }) => {
  const where = {
    OR: [email ? { email } : null, phone ? { phone } : null].filter(Boolean),
  };

  const user = await prisma.user.findFirst({
    where,
    include: {
      authAccounts: {
        select: { provider: true },
      },
    },
  });

  if (!user) {
    return {
      exists: false,
      message: "No existe una cuenta con esos datos.",
    };
  }

  const providers = [
    ...new Set(user.authAccounts.map((item) => item.provider)),
  ];

  return {
    exists: true,
    providers,
    accountStatus: user.accountStatus,
    message:
      "Ya existe una cuenta con ese correo o telefono. Puedes iniciar sesion o recuperar contrasena.",
    suggestions: ["iniciar_sesion", "recuperar_contrasena"],
  };
};

export const registerWithEmail = async ({
  name,
  email,
  phone,
  role,
  password,
  termsVersion,
}) => {
  const where = {
    OR: [email ? { email } : null, phone ? { phone } : null].filter(Boolean),
  };

  const existing = await prisma.user.findFirst({ where });
  if (existing) {
    throw new HttpError(
      409,
      "Ya existe una cuenta con ese correo o telefono.",
      "ACCOUNT_EXISTS",
      {
        suggestions: ["iniciar_sesion", "recuperar_contrasena"],
      },
    );
  }

  const passwordHash = hashPassword(password);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name,
        email,
        phone,
        role,
        accountStatus: "PENDING_VERIFICATION",
        passwordHash,
        mustChangePassword: false,
      },
    });

    await tx.authAccount.create({
      data: {
        userId: user.id,
        provider: "EMAIL",
        providerAccountId: email,
      },
    });

    await tx.termsAcceptance.create({
      data: {
        userId: user.id,
        version: termsVersion,
        source: "register_email",
      },
    });

    const verificationToken = await createVerificationToken(tx, user.id);

    return { user, verificationToken };
  });

  return {
    message:
      "Registro creado. Revisa tu correo para verificar la cuenta. Si no llega, usa reenviar confirmacion.",
    user: asPublicUser(created.user),
    debug:
      process.env.NODE_ENV !== "production"
        ? {
            verificationToken: created.verificationToken.token,
            verificationExpiresAt: created.verificationToken.expiresAt,
          }
        : undefined,
  };
};

export const verifyEmail = async ({ token }) => {
  const record = await prisma.emailVerificationToken.findUnique({
    where: { token },
    include: { user: true },
  });

  if (!record) {
    throw new HttpError(
      404,
      "El token no existe o no es valido.",
      "TOKEN_INVALID",
    );
  }

  if (record.usedAt) {
    throw new HttpError(
      409,
      "Este token ya fue utilizado.",
      "TOKEN_ALREADY_USED",
    );
  }

  if (record.expiresAt.getTime() < Date.now()) {
    throw new HttpError(
      410,
      "El token expiro. Solicita uno nuevo.",
      "TOKEN_EXPIRED",
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.emailVerificationToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    });

    await tx.user.update({
      where: { id: record.userId },
      data: {
        emailVerifiedAt: new Date(),
        accountStatus: "ACTIVE",
      },
    });
  });

  const emailDelivery = await sendWelcomeEmail({
    to: record.user.email,
    name: record.user.name,
    role: record.user.role,
  });

  return {
    message: "Correo verificado correctamente.",
    user: asPublicUser({
      ...record.user,
      emailVerifiedAt: new Date(),
    }),
    email: emailDelivery,
  };
};

export const resendVerificationEmail = async ({ email }) => {
  const user = await prisma.user.findFirst({
    where: { email },
    include: {
      authAccounts: {
        where: { provider: "EMAIL" },
        select: { id: true },
      },
    },
  });

  if (!user || !user.authAccounts.length) {
    throw new HttpError(
      404,
      "No existe una cuenta por correo para verificar.",
      "ACCOUNT_NOT_FOUND",
    );
  }

  if (user.emailVerifiedAt) {
    return {
      alreadyVerified: true,
      message: "La cuenta ya estaba verificada.",
    };
  }

  const token = await prisma.$transaction(async (tx) => {
    await tx.emailVerificationToken.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
      },
      data: {
        usedAt: new Date(),
      },
    });

    return createVerificationToken(tx, user.id);
  });

  return {
    message: "Se genero un nuevo token de verificacion.",
    debug:
      process.env.NODE_ENV !== "production"
        ? {
            verificationToken: token.token,
            verificationExpiresAt: token.expiresAt,
          }
        : undefined,
  };
};

export const registerWithOAuth = async ({
  cancelled,
  provider,
  providerAccountId,
  email,
  phone,
  name,
  role,
  termsVersion,
}) => {
  if (cancelled) {
    return {
      status: "cancelled",
      message:
        "Registro con proveedor cancelado. Puedes continuar con otro metodo.",
    };
  }

  const linkedAccount = await prisma.authAccount.findUnique({
    where: {
      provider_providerAccountId: {
        provider,
        providerAccountId,
      },
    },
    include: { user: true },
  });

  if (linkedAccount) {
    return {
      created: false,
      message: "La cuenta del proveedor ya estaba registrada.",
      user: asPublicUser(linkedAccount.user),
    };
  }

  const existingUser = await prisma.user.findFirst({
    where: {
      OR: [email ? { email } : null, phone ? { phone } : null].filter(Boolean),
    },
  });

  if (existingUser) {
    throw new HttpError(
      409,
      "Ese correo o telefono ya esta asociado a otra cuenta. Intenta iniciar sesion o recuperar acceso.",
      "ACCOUNT_EXISTS",
      {
        suggestions: ["iniciar_sesion", "recuperar_contrasena"],
      },
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name,
        email,
        phone,
        role,
        accountStatus: "ACTIVE",
        emailVerifiedAt: email ? new Date() : null,
        mustChangePassword: false,
      },
    });

    await tx.authAccount.create({
      data: {
        userId: user.id,
        provider,
        providerAccountId,
      },
    });

    await tx.termsAcceptance.create({
      data: {
        userId: user.id,
        version: termsVersion,
        source: `register_${provider.toLowerCase()}`,
      },
    });

    return user;
  });

  const emailDelivery = await sendWelcomeEmail({
    to: created.email,
    name: created.name,
    role: created.role,
  });

  return {
    created: true,
    message: "Registro con proveedor completado.",
    user: asPublicUser(created),
    email: emailDelivery,
  };
};

export const loginWithEmail = async ({
  email,
  password,
  userAgent,
  ipAddress,
}) => {
  const user = await prisma.user.findFirst({
    where: { email },
    include: {
      authAccounts: {
        select: { provider: true },
      },
    },
  });

  if (!user) {
    throw invalidCredentialsError();
  }

  if (user.accountStatus === "PENDING_VERIFICATION" && user.emailVerifiedAt) {
    await prisma.user.update({
      where: { id: user.id },
      data: { accountStatus: "ACTIVE" },
    });
    user.accountStatus = "ACTIVE";
  }

  assertUserCanLogin(user);

  const hasEmailProvider = user.authAccounts.some(
    (item) => item.provider === "EMAIL",
  );
  if (!hasEmailProvider || !user.passwordHash) {
    throw invalidCredentialsError();
  }

  const passwordIsValid = verifyPassword(password, user.passwordHash);
  if (!passwordIsValid) {
    await registerFailedLoginAttempt(user);
  }

  const updatedUser = await prisma.user.update({
    where: { id: user.id },
    data: {
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  });

  const session = await createSession({
    userId: user.id,
    userAgent,
    ipAddress,
  });

  return {
    message: "Inicio de sesion exitoso.",
    ...session,
    user: asPublicUser(updatedUser),
  };
};

export const recoverPassword = async ({ email }) => {
  const user = await prisma.user.findFirst({
    where: { email },
    include: {
      authAccounts: {
        select: { provider: true },
      },
    },
  });

  const canRecover =
    user &&
    user.accountStatus !== "SUSPENDED" &&
    user.authAccounts.some((item) => item.provider === "EMAIL") &&
    user.passwordHash;

  if (!canRecover) {
    return {
      message: RECOVERY_MESSAGE,
    };
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = hashPassword(temporaryPassword);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash,
      mustChangePassword: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  });

  const emailDelivery = await sendTemporaryPasswordEmail({
    to: user.email,
    name: user.name,
    temporaryPassword,
  });

  if (!emailDelivery.sent) {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: user.passwordHash,
        mustChangePassword: user.mustChangePassword,
        failedLoginAttempts: user.failedLoginAttempts,
        lockedUntil: user.lockedUntil,
      },
    });

    throw new HttpError(
      503,
      "No se pudo enviar la contrasena temporal. Intenta nuevamente mas tarde.",
      emailDelivery.reason || "PASSWORD_RECOVERY_EMAIL_FAILED",
    );
  }

  return {
    message: RECOVERY_MESSAGE,
  };
};

export const logoutSession = async ({ token }) => {
  if (!token) {
    return {
      loggedOut: true,
      localOnly: true,
      message: "Sesion cerrada en el dispositivo.",
    };
  }

  const tokenHash = hashToken(token);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
  });

  if (!session) {
    return {
      loggedOut: true,
      message: "Sesion cerrada.",
    };
  }

  if (!session.revokedAt) {
    await prisma.session.update({
      where: { id: session.id },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  return {
    loggedOut: true,
    message: "Sesion cerrada correctamente.",
  };
};
export const changePassword = async ({
  email,
  currentPassword,
  newPassword,
}) => {
  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) {
    throw new HttpError(404, "Usuario no encontrado.", "USER_NOT_FOUND");
  }

  const passwordOk = verifyPassword(currentPassword, user.passwordHash);

  if (!passwordOk) {
    throw new HttpError(
      400,
      "La contrasena actual no es correcta.",
      "INVALID_CURRENT_PASSWORD",
    );
  }

  const newPasswordHash = hashPassword(newPassword);

  const updatedUser = await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: newPasswordHash,
      mustChangePassword: false,
    },
  });

  return {
    message: "Contrasena actualizada correctamente.",
    user: asPublicUser(updatedUser),
  };
};

export const updateProfile = async ({
  userId,
  name,
  alias,
  photoUrl,
  email,
}) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new HttpError(404, "Usuario no encontrado.", "USER_NOT_FOUND");
  }

  if (alias) {
    const aliasExists = await prisma.user.findFirst({
      where: {
        alias,
        NOT: {
          id: userId,
        },
      },
    });

    if (aliasExists) {
      throw new HttpError(
        409,
        "El alias ya esta en uso.",
        "ALIAS_ALREADY_EXISTS",
      );
    }
  }

  const updatedUser = await prisma.user.update({
    where: { id: userId },
    data: {
      name,
      alias,
      photoUrl,
      pendingEmail: email && email !== user.email ? email : null,
    },
  });
  return {
    message: "Perfil actualizado correctamente.",
    user: asPublicUser(updatedUser),
  };
};

export const updatePreferences = async ({
  userId,
  language,
  theme,
  explicitContent,
  showRecentActivity,
  orderNotifications,
  promotionNotifications,
}) => {
  const updatedUser = await prisma.user.update({
    where: { id: userId },
    data: {
      language,
      theme,
      explicitContent,
      showRecentActivity,
      orderNotifications,
      promotionNotifications,
    },
  });

  return {
    message: "Preferencias actualizadas correctamente.",
    user: asPublicUser(updatedUser),
  };
};
