import {
  assignDeliveryOrder,
  getActiveDeliveryOrder,
  getDriverDashboard,
  listAvailableDeliveryOrders,
  listDeliveryHistory,
  updateDriverAvailability,
} from "./deliveries.service.js";
import {
  validateAvailabilityPayload,
  validateDeliveryOrderActionPayload,
  validateDriverQuery,
} from "./deliveries.validators.js";

export const getDriverDashboardController = async (req, res, next) => {
  try {
    const payload = validateDriverQuery(req.query);
    const result = await getDriverDashboard(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const updateDriverAvailabilityController = async (req, res, next) => {
  try {
    const payload = validateAvailabilityPayload(req.body);
    const result = await updateDriverAvailability(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const listAvailableDeliveryOrdersController = async (req, res, next) => {
  try {
    const payload = validateDriverQuery(req.query);
    const result = await listAvailableDeliveryOrders(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const getActiveDeliveryOrderController = async (req, res, next) => {
  try {
    const payload = validateDriverQuery(req.query);
    const result = await getActiveDeliveryOrder(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const assignDeliveryOrderController = async (req, res, next) => {
  try {
    const payload = validateDeliveryOrderActionPayload({
      params: req.params,
      body: req.body,
    });
    const result = await assignDeliveryOrder(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const listDeliveryHistoryController = async (req, res, next) => {
  try {
    const payload = validateDriverQuery(req.query);
    const result = await listDeliveryHistory(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};
