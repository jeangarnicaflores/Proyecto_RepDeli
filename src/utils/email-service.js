import nodemailer from "nodemailer";

const APP_NAME = "RepDeli";
const DEFAULT_CURRENCY = "CLP";

let transporter = null;

const getMailConfig = () => {
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.APP_PASSWORD_GMAIL?.replace(/\s+/g, "");

  if (!user || !pass) {
    return null;
  }

  return { user, pass };
};

const getTransporter = () => {
  const config = getMailConfig();

  if (!config) {
    return null;
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: "gmail",
      auth: config,
    });
  }

  return transporter;
};

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const formatPrice = (amount, currency = DEFAULT_CURRENCY) => {
  try {
    return new Intl.NumberFormat("es-CL", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch (_error) {
    return `${currency} ${amount}`;
  }
};

const formatDateTime = (value) => {
  if (!value) return "-";

  try {
    return new Intl.DateTimeFormat("es-CL", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(value));
  } catch (_error) {
    return String(value);
  }
};

const buildBaseHtml = ({ title, intro, body }) => `
  <div style="font-family: Arial, sans-serif; background: #f4f8fb; padding: 24px;">
    <div style="max-width: 640px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #d9e7ef;">
      <div style="background: #0d1f2b; color: #ffffff; padding: 20px 24px;">
        <div style="font-size: 14px; font-weight: 700; color: #9fe3d8; letter-spacing: 1px;">${APP_NAME}</div>
        <h1 style="margin: 8px 0 0; font-size: 24px;">${escapeHtml(title)}</h1>
      </div>
      <div style="padding: 24px; color: #143042;">
        <p style="font-size: 16px; line-height: 1.5; margin-top: 0;">${escapeHtml(intro)}</p>
        ${body}
      </div>
    </div>
  </div>
`;

const sendMailSafely = async ({ to, subject, text, html }) => {
  const recipient = String(to || "").trim();
  const mailer = getTransporter();

  if (!recipient) {
    return {
      sent: false,
      skipped: true,
      reason: "NO_RECIPIENT",
    };
  }

  if (!mailer) {
    return {
      sent: false,
      skipped: true,
      recipient,
      reason: "EMAIL_CONFIG_MISSING",
    };
  }

  try {
    const info = await mailer.sendMail({
      from: `"${APP_NAME}" <${process.env.GMAIL_USER}>`,
      to: recipient,
      subject,
      text,
      html,
    });

    return {
      sent: true,
      recipient,
      messageId: info.messageId,
    };
  } catch (error) {
    console.error("[email] No se pudo enviar correo.", {
      recipient,
      subject,
      message: error.message,
    });

    return {
      sent: false,
      skipped: false,
      recipient,
      reason: "EMAIL_SEND_FAILED",
    };
  }
};

export const sendWelcomeEmail = async ({ to, name, role }) => {
  const displayName = name || "cliente";
  const roleLabels = {
    CLIENTE: "cliente",
    REPARTIDOR: "repartidor",
    VENDEDOR: "vendedor",
  };
  const roleLabel = roleLabels[role] || "cliente";
  const subject = "Bienvenido a RepDeli";
  const text = [
    `Hola ${displayName},`,
    "",
    `Tu cuenta de ${roleLabel} en RepDeli fue creada correctamente.`,
    "Ya puedes iniciar sesion, revisar el catalogo y usar las funciones disponibles en la app.",
    "",
    "Gracias por ser parte de RepDeli.",
  ].join("\n");
  const html = buildBaseHtml({
    title: "Bienvenido a RepDeli",
    intro: `Hola ${displayName}, tu cuenta de ${roleLabel} fue creada correctamente.`,
    body: `
      <div style="background: #eef8f6; border: 1px solid #c8ebe4; border-radius: 10px; padding: 16px;">
        <p style="margin: 0 0 8px; font-weight: 700;">Ya puedes:</p>
        <ul style="margin: 0; padding-left: 20px; line-height: 1.6;">
          <li>Iniciar sesion con tu correo.</li>
          <li>Revisar el catalogo de productos.</li>
          <li>Guardar favoritos y preparar pedidos.</li>
        </ul>
      </div>
      <p style="margin-bottom: 0;">Gracias por ser parte de RepDeli.</p>
    `,
  });

  return sendMailSafely({ to, subject, text, html });
};

export const sendTemporaryPasswordEmail = async ({
  to,
  name,
  temporaryPassword,
}) => {
  const displayName = name || "usuario";
  const subject = "RepDeli - Recuperacion de contrasena";
  const text = [
    `Hola ${displayName},`,
    "",
    "Recibimos una solicitud para recuperar tu contrasena de RepDeli.",
    `Tu contrasena temporal es: ${temporaryPassword}`,
    "",
    "Inicia sesion con esta contrasena y cambiala desde tu perfil cuando puedas.",
    "Si no solicitaste este cambio, ignora este correo y contacta soporte.",
  ].join("\n");
  const html = buildBaseHtml({
    title: "Recuperacion de contrasena",
    intro: `Hola ${displayName}, generamos una contrasena temporal para tu cuenta RepDeli.`,
    body: `
      <div style="background: #eef8f6; border: 1px solid #c8ebe4; border-radius: 10px; padding: 16px; margin-bottom: 18px;">
        <p style="margin: 0 0 8px; font-weight: 700;">Contrasena temporal:</p>
        <p style="font-size: 24px; font-weight: 800; letter-spacing: 1px; margin: 0; color: #0d1f2b;">${escapeHtml(
          temporaryPassword,
        )}</p>
      </div>
      <p>Inicia sesion con esta contrasena y cambiala desde tu perfil cuando puedas.</p>
      <p style="margin-bottom: 0;">Si no solicitaste este cambio, ignora este correo y contacta soporte.</p>
    `,
  });

  return sendMailSafely({ to, subject, text, html });
};

export const sendOrderConfirmationEmail = async ({ to, order }) => {
  const subject = `RepDeli - Pedido confirmado ${order.orderNumber}`;
  const currency = order.totals?.currency || DEFAULT_CURRENCY;
  const items = order.items || [];
  const itemLines = items.map(
    (item) =>
      `- ${item.name} x${item.quantity}: ${formatPrice(
        item.subtotal?.amount || 0,
        item.subtotal?.currency || currency,
      )}`,
  );
  const text = [
    `Tu pedido ${order.orderNumber} fue confirmado.`,
    "",
    `Estado: ${order.statusLabel}`,
    `Direccion: ${order.deliveryAddress}`,
    `Metodo de pago: ${order.paymentMethodLabel}`,
    `Entrega estimada: ${formatDateTime(order.estimatedDeliveryAt)}`,
    `Total: ${formatPrice(order.totals?.total || 0, currency)}`,
    "",
    "Productos:",
    ...itemLines,
    "",
    "Gracias por comprar en RepDeli.",
  ].join("\n");
  const rows = items
    .map(
      (item) => `
        <tr>
          <td style="padding: 10px; border-bottom: 1px solid #e2edf3;">${escapeHtml(
            item.name,
          )}</td>
          <td style="padding: 10px; border-bottom: 1px solid #e2edf3; text-align: center;">${item.quantity}</td>
          <td style="padding: 10px; border-bottom: 1px solid #e2edf3; text-align: right;">${escapeHtml(
            formatPrice(item.subtotal?.amount || 0, item.subtotal?.currency || currency),
          )}</td>
        </tr>
      `,
    )
    .join("");
  const html = buildBaseHtml({
    title: "Pedido confirmado",
    intro: `Tu pedido ${order.orderNumber} fue confirmado correctamente.`,
    body: `
      <div style="background: #eef8f6; border: 1px solid #c8ebe4; border-radius: 10px; padding: 16px; margin-bottom: 18px;">
        <p style="margin: 0 0 8px;"><strong>Estado:</strong> ${escapeHtml(order.statusLabel)}</p>
        <p style="margin: 0 0 8px;"><strong>Direccion:</strong> ${escapeHtml(order.deliveryAddress)}</p>
        <p style="margin: 0 0 8px;"><strong>Metodo de pago:</strong> ${escapeHtml(order.paymentMethodLabel)}</p>
        <p style="margin: 0;"><strong>Entrega estimada:</strong> ${escapeHtml(
          formatDateTime(order.estimatedDeliveryAt),
        )}</p>
      </div>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px;">
        <thead>
          <tr>
            <th style="text-align: left; padding: 10px; background: #0d1f2b; color: #ffffff;">Producto</th>
            <th style="text-align: center; padding: 10px; background: #0d1f2b; color: #ffffff;">Cant.</th>
            <th style="text-align: right; padding: 10px; background: #0d1f2b; color: #ffffff;">Subtotal</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="font-size: 20px; font-weight: 800; margin: 0;">Total: ${escapeHtml(
        formatPrice(order.totals?.total || 0, currency),
      )}</p>
      <p style="margin-bottom: 0;">Gracias por comprar en RepDeli.</p>
    `,
  });

  return sendMailSafely({ to, subject, text, html });
};
