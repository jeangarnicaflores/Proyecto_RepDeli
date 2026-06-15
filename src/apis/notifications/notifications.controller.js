import {
  listNotifications,
  markNotificationAsRead,
} from "./notifications.service.js";
import {
  validateListNotificationsQuery,
  validateNotificationReadPayload,
} from "./notifications.validators.js";

export const listNotificationsController = async (req, res, next) => {
  try {
    const payload = validateListNotificationsQuery({ query: req.query });
    const result = await listNotifications(payload);

    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const markNotificationAsReadController = async (req, res, next) => {
  try {
    const payload = validateNotificationReadPayload({
      params: req.params,
      query: req.query,
    });

    const result = await markNotificationAsRead(payload);

    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};
