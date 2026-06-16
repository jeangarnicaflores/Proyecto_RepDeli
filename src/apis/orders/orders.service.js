import { randomInt } from "crypto";
import prisma from "../../connections/prisma.js";
import HttpError from "../../utils/http-error.js";
import { sendOrderConfirmationEmail } from "../../utils/email-service.js";
import { createNotification } from "../notifications/notifications.service.js";

const DEFAULT_CURRENCY = "CLP";
const DELIVERY_FEE = 0;
const TRACKING_CITY = "Antofagasta";
const TRACKING_MODE = "ANTOFAGASTA_SIMULADO";

const ORDER_STATES = {
  PENDIENTE: {
    label: "Pendiente",
    description: "El pedido fue creado y está pendiente de confirmación.",
  },
  RECIBIDO: {
    label: "Pedido recibido",
    description: "Recibimos tu pedido y estamos validando el despacho.",
  },
  EN_PREPARACION: {
    label: "Pedido en preparacion",
    description: "El pedido esta siendo preparado para despacho.",
  },
  DESPACHADO: {
    label: "Pedido despachado",
    description: "El pedido salio del punto de preparacion.",
  },
  EN_CAMINO: {
    label: "En camino",
    description: "El repartidor va camino a la direccion indicada.",
  },
  ENTREGADO: {
    label: "Entregado",
    description: "El pedido fue entregado correctamente.",
  },
  CANCELADO: {
    label: "Cancelado",
    description: "El pedido fue cancelado.",
  },
};

const ORDER_STEPS = [
  {
    status: "RECIBIDO",
    ...ORDER_STATES.RECIBIDO,
  },
  {
    status: "EN_PREPARACION",
    ...ORDER_STATES.EN_PREPARACION,
  },
  {
    status: "DESPACHADO",
    ...ORDER_STATES.DESPACHADO,
  },
  {
    status: "EN_CAMINO",
    ...ORDER_STATES.EN_CAMINO,
  },
  {
    status: "ENTREGADO",
    ...ORDER_STATES.ENTREGADO,
  },
];

const VALID_ORDER_STATUSES = new Set(Object.keys(ORDER_STATES));

const ORDER_STATUS_TRANSITIONS = {
  PENDIENTE: new Set(["RECIBIDO", "CANCELADO"]),
  RECIBIDO: new Set(["EN_PREPARACION", "CANCELADO"]),
  EN_PREPARACION: new Set(["DESPACHADO", "CANCELADO"]),
  DESPACHADO: new Set(["EN_CAMINO", "CANCELADO"]),
  EN_CAMINO: new Set(["ENTREGADO", "CANCELADO"]),
  ENTREGADO: new Set([]),
  CANCELADO: new Set([]),
};

const LEGACY_STATUS_MAP = {
  CONFIRMADO: "RECIBIDO",
  PREPARANDO: "EN_PREPARACION",
  EN_DESPACHO: "DESPACHADO",
};

const ANTOFAGASTA_ROUTE = [
  {
    seconds: 0,
    progress: 5,
    status: "RECIBIDO",
    sector: "Centro de operaciones RepDeli",
    latitude: -23.650927,
    longitude: -70.397502,
  },
  {
    seconds: 15,
    progress: 20,
    status: "EN_PREPARACION",
    sector: "Centro Antofagasta",
    latitude: -23.650489,
    longitude: -70.397491,
  },
  {
    seconds: 30,
    progress: 40,
    status: "DESPACHADO",
    sector: "Mall Plaza Antofagasta",
    latitude: -23.654521,
    longitude: -70.401832,
  },
  {
    seconds: 45,
    progress: 62,
    status: "EN_CAMINO",
    sector: "Av. Argentina",
    latitude: -23.662543,
    longitude: -70.404804,
  },
  {
    seconds: 60,
    progress: 82,
    status: "EN_CAMINO",
    sector: "Balneario Municipal",
    latitude: -23.674992,
    longitude: -70.410433,
  },
  {
    seconds: 75,
    progress: 100,
    status: "ENTREGADO",
    sector: "Destino de entrega",
    latitude: -23.681248,
    longitude: -70.414457,
  },
];

const PAYMENT_METHOD_LABELS = {
  EFECTIVO: "Efectivo",
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
};

const toDateStamp = (date) => date.toISOString().slice(0, 10).replace(/-/g, "");

const createUniqueOrderNumber = async (tx) => {
  const stamp = toDateStamp(new Date());

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = `PED-${stamp}-${randomInt(100000, 1000000)}`;
    const existing = await tx.order.findUnique({
      where: { orderNumber: candidate },
      select: { id: true },
    });

    if (!existing) {
      return candidate;
    }
  }

  throw new HttpError(
    500,
    "No se pudo generar un identificador unico para el pedido.",
    "ORDER_NUMBER_GENERATION_FAILED",
  );
};

const estimateDeliveryMinutes = (items) => {
  const totalItems = items.reduce((total, item) => total + item.quantity, 0);
  return Math.min(75, 35 + totalItems * 4);
};

const normalizeOrderStatus = (status) => LEGACY_STATUS_MAP[status] || status;

const assertValidOrderStatus = (status) => {
  const normalizedStatus = normalizeOrderStatus(status);

  if (!VALID_ORDER_STATUSES.has(normalizedStatus)) {
    throw new HttpError(
      400,
      "El estado del pedido no es valido.",
      "INVALID_ORDER_STATUS",
      { status },
    );
  }

  return normalizedStatus;
};

const assertValidStatusTransition = ({ currentStatus, nextStatus }) => {
  const current = assertValidOrderStatus(currentStatus);
  const next = assertValidOrderStatus(nextStatus);

  if (current === next) {
    throw new HttpError(
      409,
      "El pedido ya se encuentra en ese estado.",
      "ORDER_STATUS_ALREADY_SET",
    );
  }

  const allowedNextStatuses = ORDER_STATUS_TRANSITIONS[current] || new Set();

  if (!allowedNextStatuses.has(next)) {
    throw new HttpError(
      409,
      `No se puede cambiar el pedido desde ${current} a ${next}.`,
      "INVALID_ORDER_STATUS_TRANSITION",
      { currentStatus: current, nextStatus: next },
    );
  }

  return next;
};

const getOrderStatusLabel = (status) => {
  const normalizedStatus = normalizeOrderStatus(status);

  return (
    ORDER_STATES[normalizedStatus]?.label ||
    getOrderStep(normalizedStatus)?.label ||
    normalizedStatus
  );
};

const getOrderStep = (status) =>
  ORDER_STEPS.find((step) => step.status === normalizeOrderStatus(status));

const getSimulatedTrackingPoint = (order) => {
  if (order.trackingAvailable === false) {
    return null;
  }

  const elapsedSeconds = Math.max(
    Math.floor((Date.now() - order.confirmedAt.getTime()) / 1000),
    0,
  );

  return ANTOFAGASTA_ROUTE.reduce((selected, point) => {
    if (elapsedSeconds >= point.seconds) {
      return point;
    }

    return selected;
  }, ANTOFAGASTA_ROUTE[0]);
};

const buildLiveTracking = (order) => {
  const hasLocation =
    typeof order.driverLatitude === "number" &&
    typeof order.driverLongitude === "number";

  return {
    available: order.trackingAvailable !== false && hasLocation,
    mode: TRACKING_MODE,
    city: TRACKING_CITY,
    sector: order.driverSector || "Ultimo estado disponible",
    latitude: order.driverLatitude,
    longitude: order.driverLongitude,
    updatedAt: order.driverUpdatedAt,
    routeProgress:
      ANTOFAGASTA_ROUTE.find((point) => point.sector === order.driverSector)
        ?.progress ||
      (normalizeOrderStatus(order.status) === "ENTREGADO" ? 100 : 0),
    message:
      order.trackingAvailable === false
        ? "Seguimiento en tiempo real no disponible. Mostrando ultimo estado valido."
        : hasLocation
          ? `Repartidor en ${order.driverSector || TRACKING_CITY}.`
          : "Aun no hay ubicacion del repartidor. Mostrando ultimo estado valido.",
  };
};

const buildTracking = (order) => {
  const normalizedStatus = normalizeOrderStatus(order.status);

  if (normalizedStatus === "CANCELADO") {
    const cancelHistory = order.statusHistory.find(
      (entry) => normalizeOrderStatus(entry.status) === "CANCELADO",
    );

    return [
      ...ORDER_STEPS.map((step) => ({
        ...step,
        completed: false,
        current: false,
        date: null,
        message: null,
      })),
      {
        status: "CANCELADO",
        ...ORDER_STATES.CANCELADO,
        completed: true,
        current: true,
        date: cancelHistory?.createdAt || order.updatedAt,
        message: cancelHistory?.message || "Pedido cancelado.",
      },
    ];
  }

  const currentIndex = Math.max(
    ORDER_STEPS.findIndex((step) => step.status === normalizedStatus),
    0,
  );

  const historyByStatus = new Map(
    order.statusHistory.map((entry) => [
      normalizeOrderStatus(entry.status),
      entry,
    ]),
  );

  return ORDER_STEPS.map((step, index) => {
    const history = historyByStatus.get(step.status);

    return {
      ...step,
      completed: index <= currentIndex,
      current: index === currentIndex,
      date: history?.createdAt || null,
      message: history?.message || null,
    };
  });
};

const toOrderItem = (item) => ({
  id: item.id,
  productId: item.productId,
  name: item.productName,
  imageUrl: item.productImageUrl,
  brand: item.productBrand,
  productType: item.productType,
  categoryName: item.categoryName,
  vendorName: item.vendorName,
  quantity: item.quantity,
  unitPrice: {
    amount: item.unitPrice,
    currency: item.currency || DEFAULT_CURRENCY,
  },
  subtotal: {
    amount: item.subtotal,
    currency: item.currency || DEFAULT_CURRENCY,
  },
});

const toOrderSummary = (order) => ({
  id: order.id,
  orderNumber: order.orderNumber,
  status: normalizeOrderStatus(order.status),
  statusLabel: getOrderStatusLabel(order.status),
  deliveryAddress: order.deliveryAddress,
  paymentMethod: order.paymentMethod,
  paymentMethodLabel:
    PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod,
  contact: {
    name: order.contactName,
    phone: order.contactPhone,
    email: order.contactEmail,
  },
  notes: order.notes,
  totals: {
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    total: order.total,
    currency: order.currency || DEFAULT_CURRENCY,
  },
  estimatedDeliveryMinutes: order.estimatedDeliveryMinutes,
  estimatedDeliveryAt: order.estimatedDeliveryAt,
  confirmedAt: order.confirmedAt,
  createdAt: order.createdAt,
  itemCount: order.items.reduce((total, item) => total + item.quantity, 0),
  distinctProductCount: order.items.length,
});

const toOrderDetail = (order) => ({
  ...toOrderSummary(order),
  items: order.items.map(toOrderItem),
  tracking: buildTracking(order),
  liveTracking: buildLiveTracking(order),
  statusHistory: order.statusHistory.map((entry) => ({
    id: entry.id,
    status: normalizeOrderStatus(entry.status),
    message: entry.message,
    createdAt: entry.createdAt,
  })),
});

const orderInclude = {
  items: {
    orderBy: {
      createdAt: "asc",
    },
  },
  statusHistory: {
    orderBy: {
      createdAt: "asc",
    },
  },
};

const assertProductCanBeOrdered = ({ product, quantity }) => {
  if (!product || !product.isActive) {
    throw new HttpError(404, "Producto no encontrado.", "PRODUCT_NOT_FOUND");
  }

  if (product.stock < quantity) {
    throw new HttpError(
      409,
      `No hay stock suficiente para ${product.name}. Disponible: ${product.stock}.`,
      "INSUFFICIENT_STOCK",
      {
        productId: product.id,
        availableStock: product.stock,
      },
    );
  }
};

export const createOrder = async ({
  userId,
  deliveryAddress,
  paymentMethod,
  contactName,
  contactPhone,
  contactEmail,
  notes,
  items,
}) => {
  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        pendingEmail: true,
        phone: true,
        accountStatus: true,
      },
    });

    if (!user) {
      throw new HttpError(404, "Usuario no encontrado.", "USER_NOT_FOUND");
    }

    if (user.accountStatus === "SUSPENDED") {
      throw new HttpError(
        403,
        "Tu cuenta esta suspendida y no puede confirmar pedidos.",
        "ACCOUNT_SUSPENDED",
      );
    }

    const products = await tx.product.findMany({
      where: {
        id: {
          in: items.map((item) => item.productId),
        },
      },
      include: {
        category: true,
        vendor: true,
      },
    });
    const productsById = new Map(
      products.map((product) => [product.id, product]),
    );
    const estimatedDeliveryMinutes = estimateDeliveryMinutes(items);
    const estimatedDeliveryAt = new Date(
      Date.now() + estimatedDeliveryMinutes * 60 * 1000,
    );
    let currency = null;
    let subtotal = 0;

    const orderItems = items.map((item) => {
      const product = productsById.get(item.productId);
      assertProductCanBeOrdered({ product, quantity: item.quantity });

      const productCurrency = product.currency || DEFAULT_CURRENCY;
      if (currency && currency !== productCurrency) {
        throw new HttpError(
          409,
          "No se pueden mezclar productos con distintas monedas en un mismo pedido.",
          "MIXED_CURRENCY_ORDER",
        );
      }

      currency = productCurrency;
      const itemSubtotal = product.price * item.quantity;
      subtotal += itemSubtotal;

      return {
        productId: product.id,
        productName: product.name,
        productImageUrl: product.imageUrl,
        productBrand: product.brand,
        productType: product.productType,
        categoryName: product.category?.name || null,
        vendorName: product.vendor?.name || null,
        unitPrice: product.price,
        quantity: item.quantity,
        subtotal: itemSubtotal,
        currency: productCurrency,
      };
    });

    for (const item of items) {
      const result = await tx.product.updateMany({
        where: {
          id: item.productId,
          isActive: true,
          stock: {
            gte: item.quantity,
          },
        },
        data: {
          stock: {
            decrement: item.quantity,
          },
        },
      });

      if (result.count !== 1) {
        throw new HttpError(
          409,
          "El stock cambio mientras confirmabas el pedido. Revisa el carrito e intenta nuevamente.",
          "STOCK_CHANGED",
        );
      }
    }

    const orderNumber = await createUniqueOrderNumber(tx);
    const total = subtotal + DELIVERY_FEE;
    const receiptEmail = contactEmail || user.email || user.pendingEmail;

    return tx.order.create({
      data: {
        orderNumber,
        userId,
        status: "RECIBIDO",
        deliveryAddress,
        paymentMethod,
        contactName: contactName || user.name,
        contactPhone: contactPhone || user.phone,
        contactEmail: receiptEmail,
        notes,
        subtotal,
        deliveryFee: DELIVERY_FEE,
        total,
        currency: currency || DEFAULT_CURRENCY,
        estimatedDeliveryMinutes,
        estimatedDeliveryAt,
        trackingAvailable: true,
        driverLatitude: ANTOFAGASTA_ROUTE[0].latitude,
        driverLongitude: ANTOFAGASTA_ROUTE[0].longitude,
        driverSector: ANTOFAGASTA_ROUTE[0].sector,
        driverUpdatedAt: new Date(),
        items: {
          create: orderItems,
        },
        statusHistory: {
          create: {
            status: "RECIBIDO",
            message: "Pedido recibido por RepDeli.",
          },
        },
      },
      include: orderInclude,
    });
  });

  const order = toOrderDetail(created);

  let notificationDelivery = null;

  try {
    notificationDelivery = await createNotification({
      userId,
      orderId: created.id,
      type: "ORDER_CONFIRMED",
      title: "Pedido confirmado",
      message: `Tu pedido ${created.orderNumber} fue confirmado correctamente.`,
    });
  } catch (error) {
    console.error("[orders] No se pudo crear la notificacion de confirmacion.", {
      orderId: created.id,
      userId,
      message: error.message,
    });

    notificationDelivery = {
      created: false,
      skipped: false,
      reason: "NOTIFICATION_CREATION_FAILED",
    };
  }

  const emailDelivery = await sendOrderConfirmationEmail({
    to: order.contact.email,
    order,
  });

  return {
    message: "Pedido confirmado correctamente.",
    order,
    notification: notificationDelivery,
    email: emailDelivery,
  };
};

const refreshOrderTracking = async (order) => {
  const currentStatus = normalizeOrderStatus(order.status);

  if (currentStatus === "CANCELADO" || currentStatus === "ENTREGADO") {
    return order;
  }

  const trackingPoint = getSimulatedTrackingPoint(order);

  if (!trackingPoint) {
    return order;
  }

  const nextStatus = trackingPoint.status;
  const statusChanged = nextStatus !== currentStatus;
  const locationChanged =
    order.driverLatitude !== trackingPoint.latitude ||
    order.driverLongitude !== trackingPoint.longitude ||
    order.driverSector !== trackingPoint.sector;

  if (!statusChanged && !locationChanged) {
    return order;
  }

  const historyAlreadyExists = order.statusHistory.some(
    (entry) => normalizeOrderStatus(entry.status) === nextStatus,
  );

  const updatedOrder = await prisma.order.update({
    where: { id: order.id },
    data: {
      status: nextStatus,
      driverLatitude: trackingPoint.latitude,
      driverLongitude: trackingPoint.longitude,
      driverSector: trackingPoint.sector,
      driverUpdatedAt: new Date(),
      statusHistory:
        statusChanged && !historyAlreadyExists
          ? {
              create: {
                status: nextStatus,
                message: `${getOrderStep(nextStatus)?.label || nextStatus}: ${trackingPoint.sector}.`,
              },
            }
          : undefined,
    },
    include: orderInclude,
  });

  const notificationByStatus = {
    EN_PREPARACION: {
      type: "ORDER_STATUS_CHANGED",
      title: "Pedido en preparación",
      message: `Tu pedido ${updatedOrder.orderNumber} está siendo preparado.`,
    },
    DESPACHADO: {
      type: "ORDER_STATUS_CHANGED",
      title: "Pedido despachado",
      message: `Tu pedido ${updatedOrder.orderNumber} fue despachado.`,
    },
    EN_CAMINO: {
      type: "ORDER_STATUS_CHANGED",
      title: "Pedido en camino",
      message: `Tu pedido ${updatedOrder.orderNumber} va en camino.`,
    },
    ENTREGADO: {
      type: "ORDER_DELIVERED",
      title: "Pedido entregado",
      message: `Tu pedido ${updatedOrder.orderNumber} fue entregado correctamente.`,
    },
  };

  const notification = notificationByStatus[nextStatus];

  if (statusChanged && !historyAlreadyExists && notification) {
    await createNotification({
      userId: updatedOrder.userId,
      orderId: updatedOrder.id,
      ...notification,
    });
  }

  return updatedOrder;
};
export const listOrders = async ({ userId }) => {
  const orders = await prisma.order.findMany({
    where: { userId },
    include: orderInclude,
    orderBy: {
      createdAt: "desc",
    },
  });
  const refreshedOrders = await Promise.all(orders.map(refreshOrderTracking));

  return {
    total: refreshedOrders.length,
    orders: refreshedOrders.map(toOrderSummary),
  };
};

export const getOrderDetail = async ({ userId, orderId }) => {
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      userId,
    },
    include: orderInclude,
  });

  if (!order) {
    throw new HttpError(404, "Pedido no encontrado.", "ORDER_NOT_FOUND");
  }

  const refreshedOrder = await refreshOrderTracking(order);

  return {
    order: toOrderDetail(refreshedOrder),
  };
};

export const getOrderTracking = async ({ userId, orderId }) => {
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      userId,
    },
    include: orderInclude,
  });

  if (!order) {
    throw new HttpError(404, "Pedido no encontrado.", "ORDER_NOT_FOUND");
  }

  const refreshedOrder = await refreshOrderTracking(order);
  const detail = toOrderDetail(refreshedOrder);

  return {
    tracking: {
      orderId: detail.id,
      orderNumber: detail.orderNumber,
      status: detail.status,
      statusLabel: detail.statusLabel,
      city: TRACKING_CITY,
      liveTracking: detail.liveTracking,
      steps: detail.tracking,
      statusHistory: detail.statusHistory,
      lastUpdatedAt: detail.liveTracking.updatedAt || refreshedOrder.updatedAt,
    },
  };
};

export const updateOrderStatus = async ({
  userId,
  orderId,
  status,
  message,
}) => {
  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      userId,
    },
    include: orderInclude,
  });

  if (!order) {
    throw new HttpError(404, "Pedido no encontrado.", "ORDER_NOT_FOUND");
  }

  const nextStatus = assertValidStatusTransition({
    currentStatus: order.status,
    nextStatus: status,
  });

  const updatedOrder = await prisma.order.update({
    where: { id: order.id },
    data: {
      status: nextStatus,
      trackingAvailable:
        nextStatus === "CANCELADO" ? false : order.trackingAvailable,
      statusHistory: {
        create: {
          status: nextStatus,
          message:
            message ||
            `${getOrderStatusLabel(nextStatus)}: estado actualizado correctamente.`,
        },
      },
    },
    include: orderInclude,
  });

  const notificationByStatus = {
    EN_PREPARACION: {
      type: "ORDER_STATUS_CHANGED",
      title: "Pedido en preparación",
      message: `Tu pedido ${updatedOrder.orderNumber} está siendo preparado.`,
    },
    DESPACHADO: {
      type: "ORDER_STATUS_CHANGED",
      title: "Pedido despachado",
      message: `Tu pedido ${updatedOrder.orderNumber} fue despachado.`,
    },
    EN_CAMINO: {
      type: "ORDER_STATUS_CHANGED",
      title: "Pedido en camino",
      message: `Tu pedido ${updatedOrder.orderNumber} va en camino.`,
    },
    ENTREGADO: {
      type: "ORDER_DELIVERED",
      title: "Pedido entregado",
      message: `Tu pedido ${updatedOrder.orderNumber} fue entregado correctamente.`,
    },
    CANCELADO: {
      type: "ORDER_CANCELLED",
      title: "Pedido cancelado",
      message: `Tu pedido ${updatedOrder.orderNumber} fue cancelado.`,
    },
  };

  const notification = notificationByStatus[nextStatus];

  if (notification) {
    await createNotification({
      userId: updatedOrder.userId,
      orderId: updatedOrder.id,
      ...notification,
    });
  }

  return {
    message: "Estado del pedido actualizado correctamente.",
    order: toOrderDetail(updatedOrder),
  };
};
