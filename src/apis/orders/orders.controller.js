import {
  createOrder,
  getOrderDetail,
  getOrderTracking,
  listOrders,
  listVendorOrders,
  updateOrderStatus,
  updateVendorOrderStatus,
} from "./orders.service.js";
import {
  validateCreateOrderPayload,
  validateListOrdersQuery,
  validateOrderDetailPayload,
  validateUpdateOrderStatusPayload,
  validateVendorOrdersQuery,
  validateVendorOrderStatusPayload,
} from "./orders.validators.js";

export const createOrderController = async (req, res, next) => {
  try {
    const payload = validateCreateOrderPayload(req.body);
    const result = await createOrder(payload);
    res.status(201).json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const listOrdersController = async (req, res, next) => {
  try {
    const payload = validateListOrdersQuery(req.query);
    const result = await listOrders(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const getOrderDetailController = async (req, res, next) => {
  try {
    const payload = validateOrderDetailPayload({
      params: req.params,
      query: req.query,
    });
    const result = await getOrderDetail(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const getOrderTrackingController = async (req, res, next) => {
  try {
    const payload = validateOrderDetailPayload({
      params: req.params,
      query: req.query,
    });
    const result = await getOrderTracking(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const updateOrderStatusController = async (req, res, next) => {
  try {
    const payload = validateUpdateOrderStatusPayload({
      params: req.params,
      query: req.query,
      body: req.body,
    });

    const result = await updateOrderStatus(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const listVendorOrdersController = async (req, res, next) => {
  try {
    const payload = validateVendorOrdersQuery(req.query);
    const result = await listVendorOrders(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};

export const updateVendorOrderStatusController = async (req, res, next) => {
  try {
    const payload = validateVendorOrderStatusPayload({
      params: req.params,
      body: req.body,
    });

    const result = await updateVendorOrderStatus(payload);
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
};
