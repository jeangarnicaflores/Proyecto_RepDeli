import prisma from "../../connections/prisma.js";
import HttpError from "../../utils/http-error.js";

const NOTIFICATION_TYPES = new Set([
  "ORDER_CONFIRMED",
  "ORDER_STATUS_CHANGED",
  "ORDER_DELIVERED",
  "ORDER_CANCELLED",
  "ORDER_PROBLEM",
]);

const toNotificationResponse = (notification) => ({
  id: notification.id,
  userId: notification.userId,
  orderId: notification.orderId,
  type: notification.type,
  title: notification.title,
  message: notification.message,
  isRead: notification.isRead,
  createdAt: notification.createdAt,
  readAt: notification.readAt,
});

export const createNotification = async ({
  userId,
  orderId = null,
  type,
  title,
  message,
}) => {
  if (!userId) {
    throw new HttpError(
      400,
      "El usuario de la notificacion es obligatorio.",
      "NOTIFICATION_USER_REQUIRED",
    );
  }

  if (!NOTIFICATION_TYPES.has(type)) {
    throw new HttpError(
      400,
      "El tipo de notificacion no es valido.",
      "INVALID_NOTIFICATION_TYPE",
    );
  }

  const duplicatedNotification = await prisma.notification.findFirst({
    where: {
      userId,
      orderId,
      type,
      title,
      message,
    },
  });

  if (duplicatedNotification) {
    return toNotificationResponse(duplicatedNotification);
  }

  const notification = await prisma.notification.create({
    data: {
      userId,
      orderId,
      type,
      title,
      message,
    },
  });

  return toNotificationResponse(notification);
};

export const listNotifications = async ({ userId }) => {
  if (!userId) {
    throw new HttpError(400, "El usuario es obligatorio.", "USER_ID_REQUIRED");
  }

  const notifications = await prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });

  const unreadCount = notifications.filter(
    (notification) => !notification.isRead,
  ).length;

  return {
    total: notifications.length,
    unreadCount,
    notifications: notifications.map(toNotificationResponse),
  };
};

export const markNotificationAsRead = async ({ userId, notificationId }) => {
  if (!userId) {
    throw new HttpError(400, "El usuario es obligatorio.", "USER_ID_REQUIRED");
  }

  const notification = await prisma.notification.findFirst({
    where: {
      id: notificationId,
      userId,
    },
  });

  if (!notification) {
    throw new HttpError(
      404,
      "Notificacion no encontrada.",
      "NOTIFICATION_NOT_FOUND",
    );
  }

  const updatedNotification = await prisma.notification.update({
    where: { id: notification.id },
    data: {
      isRead: true,
      readAt: new Date(),
    },
  });

  return {
    message: "Notificacion marcada como leida.",
    notification: toNotificationResponse(updatedNotification),
  };
};
