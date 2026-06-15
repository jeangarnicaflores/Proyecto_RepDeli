import HttpError from "../../utils/http-error.js";

const asRequiredText = (value, fieldName, errorCode) => {
  const text = String(value || "").trim();

  if (!text) {
    throw new HttpError(400, `${fieldName} es obligatorio.`, errorCode);
  }

  return text;
};

export const validateListNotificationsQuery = ({ query }) => ({
  userId: asRequiredText(query?.userId, "El usuario", "USER_ID_REQUIRED"),
});

export const validateNotificationReadPayload = ({ params, query }) => ({
  userId: asRequiredText(query?.userId, "El usuario", "USER_ID_REQUIRED"),
  notificationId: asRequiredText(
    params?.notificationId,
    "La notificacion",
    "NOTIFICATION_ID_REQUIRED",
  ),
});
