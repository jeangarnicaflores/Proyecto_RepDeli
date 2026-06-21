import {
  assignDeliveryOrder,
  confirmDeliveryOrder,
  markDeliveryOrderOnWay,
  getActiveDeliveryOrder,
  getDriverDashboard,
  listAvailableDeliveryOrders,
  listDeliveryHistory,
  updateDeliveryLocation,
  updateDriverAvailability,
} from "./deliveries.service.js";
import {
  validateAvailabilityPayload,
  validateDeliveryLocationPayload,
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

export const updateDeliveryLocationController = async (req, res, next) => {
  try {
    const payload = validateDeliveryLocationPayload({
      params: req.params,
      body: req.body,
    });
    const result = await updateDeliveryLocation(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const markDeliveryOrderOnWayController = async (req, res, next) => {
  try {
    const payload = validateDeliveryOrderActionPayload({
      params: req.params,
      body: req.body,
    });

    const result = await markDeliveryOrderOnWay(payload);

    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const confirmDeliveryOrderController = async (req, res, next) => {
  try {
    const payload = validateDeliveryOrderActionPayload({
      params: req.params,
      body: req.body,
    });
    const result = await confirmDeliveryOrder(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};
