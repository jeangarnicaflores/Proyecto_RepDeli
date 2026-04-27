import prisma from "../../connections/prisma.js";
import HttpError from "../../utils/http-error.js";
import { generateVerificationToken, hashPassword } from "../../utils/security.js";

const TOKEN_TTL_MINUTES = Number(process.env.EMAIL_TOKEN_TTL_MINUTES || 30);

const asPublicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  emailVerifiedAt: user.emailVerifiedAt,
  createdAt: user.createdAt,
});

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

  const providers = [...new Set(user.authAccounts.map((item) => item.provider))];

  return {
    exists: true,
    providers,
    message:
      "Ya existe una cuenta con ese correo o telefono. Puedes iniciar sesion o recuperar contrasena.",
    suggestions: ["iniciar_sesion", "recuperar_contrasena"],
  };
};

export const registerWithEmail = async ({ name, email, phone, password, termsVersion }) => {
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
      }
    );
  }

  const passwordHash = hashPassword(password);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name,
        email,
        phone,
        passwordHash,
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
    throw new HttpError(404, "El token no existe o no es valido.", "TOKEN_INVALID");
  }

  if (record.usedAt) {
    throw new HttpError(409, "Este token ya fue utilizado.", "TOKEN_ALREADY_USED");
  }

  if (record.expiresAt.getTime() < Date.now()) {
    throw new HttpError(410, "El token expiro. Solicita uno nuevo.", "TOKEN_EXPIRED");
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
      },
    });
  });

  return {
    message: "Correo verificado correctamente.",
    user: asPublicUser({
      ...record.user,
      emailVerifiedAt: new Date(),
    }),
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
    throw new HttpError(404, "No existe una cuenta por correo para verificar.", "ACCOUNT_NOT_FOUND");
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
  termsVersion,
}) => {
  if (cancelled) {
    return {
      status: "cancelled",
      message: "Registro con proveedor cancelado. Puedes continuar con otro metodo.",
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
      }
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name,
        email,
        phone,
        emailVerifiedAt: email ? new Date() : null,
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

  return {
    created: true,
    message: "Registro con proveedor completado.",
    user: asPublicUser(created),
  };
};
