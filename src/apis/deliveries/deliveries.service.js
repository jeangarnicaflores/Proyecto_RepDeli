import {
  emitOrderLocation,
  emitOrderStatus,
  emitTrackingStopped,
} from "../../realtime/socket.js";
import prisma from "../../connections/prisma.js";
import HttpError from "../../utils/http-error.js";
import { createNotification } from "../notifications/notifications.service.js";

const ACTIVE_DELIVERY_STATUSES = new Set(["DESPACHADO", "EN_CAMINO"]);
const CLOSED_DELIVERY_STATUSES = new Set(["ENTREGADO", "CANCELADO"]);
const AVAILABLE_DELIVERY_STATUSES = ["RECIBIDO", "DESPACHADO"];
const DEFAULT_CURRENCY = "CLP";

const toRadians = (value) => (value * Math.PI) / 180;

const calculateDistanceKm = ({
  fromLatitude,
  fromLongitude,
  toLatitude,
  toLongitude,
}) => {
  if (
    typeof fromLatitude !== "number" ||
    typeof fromLongitude !== "number" ||
    typeof toLatitude !== "number" ||
    typeof toLongitude !== "number"
  ) {
    return null;
  }

  const earthRadiusKm = 6371;
  const deltaLatitude = toRadians(toLatitude - fromLatitude);
  const deltaLongitude = toRadians(toLongitude - fromLongitude);

  const lat1 = toRadians(fromLatitude);
  const lat2 = toRadians(toLatitude);

  const a =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLongitude / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return earthRadiusKm * c;
};

const PAYMENT_METHOD_LABELS = {
  EFECTIVO: "Efectivo",
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
};

const ORDER_STATUS_LABELS = {
  PENDIENTE: "Pendiente",
  RECIBIDO: "Pedido recibido",
  EN_PREPARACION: "Pedido en preparacion",
  DESPACHADO: "Pedido despachado",
  EN_CAMINO: "En camino",
  ENTREGADO: "Entregado",
  CANCELADO: "Cancelado",
};

const orderInclude = {
  items: {
    orderBy: {
      createdAt: "asc",
    },
  },
  statusHistory: {
    orderBy: {
      createdAt: "desc",
    },
  },
  driver: {
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
    },
  },
  user: {
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
    },
  },
};

const getOrderStatusLabel = (status) => ORDER_STATUS_LABELS[status] || status;

const isClosedDeliveryStatus = (status) => CLOSED_DELIVERY_STATUSES.has(status);

const isActiveDeliveryStatus = (status) => ACTIVE_DELIVERY_STATUSES.has(status);

const toDeliveryItem = (item) => ({
  id: item.id,
  productId: item.productId,
  productName: item.productName,
  productImageUrl: item.productImageUrl,
  productBrand: item.productBrand,
  productType: item.productType,
  categoryName: item.categoryName,
  vendorName: item.vendorName,
  unitPrice: item.unitPrice,
  quantity: item.quantity,
  subtotal: item.subtotal,
  currency: item.currency || DEFAULT_CURRENCY,
});

const toDeliveryOrder = (order) => {
  const hasDriverLocation =
    typeof order.driverLatitude === "number" &&
    typeof order.driverLongitude === "number";
  const hasPickupLocation =
    typeof order.pickupLatitude === "number" &&
    typeof order.pickupLongitude === "number";

  const hasDestinationLocation =
    typeof order.destinationLatitude === "number" &&
    typeof order.destinationLongitude === "number";
  const routeOriginLatitude = hasPickupLocation
    ? order.pickupLatitude
    : order.driverLatitude;
  const routeOriginLongitude = hasPickupLocation
    ? order.pickupLongitude
    : order.driverLongitude;
  const hasRouteOriginLocation =
    typeof routeOriginLatitude === "number" &&
    typeof routeOriginLongitude === "number";

  const distanceKm =
    hasRouteOriginLocation && hasDestinationLocation
      ? calculateDistanceKm({
          fromLatitude: routeOriginLatitude,
          fromLongitude: routeOriginLongitude,
          toLatitude: order.destinationLatitude,
          toLongitude: order.destinationLongitude,
        })
      : null;

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    statusLabel: getOrderStatusLabel(order.status),
    deliveryAddress: order.deliveryAddress,
    pickup: {
      vendorName: order.pickupVendorName,
      address: order.pickupAddress,
      latitude: order.pickupLatitude,
      longitude: order.pickupLongitude,
      sector: order.pickupSector,
      phone: order.pickupPhone,
      email: order.pickupEmail,
    },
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
    itemCount: order.items.reduce((total, item) => total + item.quantity, 0),
    distinctProductCount: order.items.length,
    items: order.items.map(toDeliveryItem),
    customer: order.user,
    driver: order.driver,
    assignedAt: order.assignedAt,
    estimatedDeliveryMinutes: order.estimatedDeliveryMinutes,
    estimatedDeliveryAt: order.estimatedDeliveryAt,
    confirmedAt: order.confirmedAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    liveTracking: {
      available:
        order.trackingAvailable !== false &&
        isActiveDeliveryStatus(order.status) &&
        hasDriverLocation,
      city: "Antofagasta",
      sector: order.driverSector || "Ultimo estado disponible",
      latitude: order.driverLatitude,
      longitude: order.driverLongitude,
      destinationLatitude: order.destinationLatitude,
      destinationLongitude: order.destinationLongitude,
      destinationSector: order.destinationSector,
      pickupLatitude: order.pickupLatitude,
      pickupLongitude: order.pickupLongitude,
      pickupSector: order.pickupSector,
      pickupAddress: order.pickupAddress,
      pickupVendorName: order.pickupVendorName,
      distanceKm,
      distanceText:
        typeof distanceKm === "number" ? `${distanceKm.toFixed(1)} km` : null,
      etaText:
        typeof distanceKm === "number"
          ? `${Math.max(3, Math.ceil(distanceKm * 4))} min - ${distanceKm.toFixed(1)} km`
          : null,
      updatedAt: order.driverUpdatedAt,
      message: order.driverUpdatedAt
        ? `Repartidor en ${order.driverSector || "ruta de entrega"}.`
        : "Aun no hay ubicacion del repartidor.",
    },
    statusHistory: order.statusHistory.map((entry) => ({
      id: entry.id,
      status: entry.status,
      statusLabel: getOrderStatusLabel(entry.status),
      message: entry.message,
      createdAt: entry.createdAt,
    })),
  };
};

const toDriverProfile = (profile) => ({
  id: profile.id,
  userId: profile.userId,
  isAvailable: profile.isAvailable,
  updatedAt: profile.updatedAt,
});

const assertDriverUser = async (tx, userId) => {
  const user = await tx.user.findUnique({
    where: { id: userId },
    include: {
      driverProfile: true,
    },
  });

  if (!user) {
    throw new HttpError(404, "Usuario no encontrado.", "USER_NOT_FOUND");
  }

  if (user.role !== "REPARTIDOR") {
    throw new HttpError(
      403,
      "Solo los usuarios repartidores pueden gestionar entregas.",
      "DRIVER_ROLE_REQUIRED",
    );
  }

  if (user.accountStatus === "SUSPENDED") {
    throw new HttpError(
      403,
      "Tu cuenta esta suspendida y no puede gestionar entregas.",
      "ACCOUNT_SUSPENDED",
    );
  }

  return user;
};

const getOrCreateDriverProfile = async ({ tx, user }) => {
  if (user.driverProfile) return user.driverProfile;

  return tx.driverProfile.create({
    data: {
      userId: user.id,
      isAvailable: false,
    },
  });
};

const findActiveDeliveryOrder = ({ tx = prisma, userId }) =>
  tx.order.findFirst({
    where: {
      driverUserId: userId,
      status: {
        notIn: [...CLOSED_DELIVERY_STATUSES],
      },
    },
    include: orderInclude,
    orderBy: {
      assignedAt: "desc",
    },
  });

const assertAssignableOrder = async ({ tx, orderId }) => {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: orderInclude,
  });

  if (!order) {
    throw new HttpError(404, "Pedido no encontrado.", "ORDER_NOT_FOUND");
  }

  if (order.driverUserId) {
    throw new HttpError(
      409,
      "Este pedido ya fue asignado a un repartidor.",
      "ORDER_ALREADY_ASSIGNED",
    );
  }

  if (!AVAILABLE_DELIVERY_STATUSES.includes(order.status)) {
    throw new HttpError(
      409,
      "Solo se pueden tomar pedidos disponibles y sin repartidor.",
      "ORDER_NOT_AVAILABLE",
    );
  }

  return order;
};

const notifyCustomer = async ({ userId, orderId, type, title, message }) => {
  try {
    await createNotification({ userId, orderId, type, title, message });
  } catch (error) {
    console.error("[deliveries] No se pudo crear notificacion.", {
      orderId,
      type,
      error: error?.message,
    });
  }
};

export const getDriverDashboard = async ({ userId }) => {
  const user = await assertDriverUser(prisma, userId);
  const profile = await getOrCreateDriverProfile({ tx: prisma, user });
  const activeOrder = await findActiveDeliveryOrder({ userId });

  return {
    driver: toDriverProfile(profile),
    activeOrder: activeOrder ? toDeliveryOrder(activeOrder) : null,
  };
};

export const updateDriverAvailability = async ({ userId, isAvailable }) => {
  const result = await prisma.$transaction(async (tx) => {
    const user = await assertDriverUser(tx, userId);
    const profile = await getOrCreateDriverProfile({ tx, user });
    const activeOrder = await findActiveDeliveryOrder({ tx, userId });

    if (!isAvailable && activeOrder) {
      throw new HttpError(
        409,
        "No puedes quedar como no disponible mientras tienes un pedido activo.",
        "ACTIVE_ORDER_BLOCKS_AVAILABILITY",
      );
    }

    const updatedProfile = await tx.driverProfile.update({
      where: { id: profile.id },
      data: { isAvailable },
    });

    return {
      profile: updatedProfile,
      activeOrder,
    };
  });

  return {
    message: result.profile.isAvailable
      ? "Disponibilidad activada correctamente."
      : "Disponibilidad desactivada correctamente.",
    driver: toDriverProfile(result.profile),
    activeOrder: result.activeOrder
      ? toDeliveryOrder(result.activeOrder)
      : null,
  };
};

export const listAvailableDeliveryOrders = async ({ userId }) => {
  const user = await assertDriverUser(prisma, userId);
  const profile = await getOrCreateDriverProfile({ tx: prisma, user });
  const activeOrder = await findActiveDeliveryOrder({ userId });

  if (!profile.isAvailable || activeOrder) {
    return {
      total: 0,
      driver: toDriverProfile(profile),
      activeOrder: activeOrder ? toDeliveryOrder(activeOrder) : null,
      orders: [],
    };
  }

  const orders = await prisma.order.findMany({
    where: {
      status: {
        in: AVAILABLE_DELIVERY_STATUSES,
      },
      driverUserId: null,
    },
    include: orderInclude,
    orderBy: {
      confirmedAt: "asc",
    },
  });

  return {
    total: orders.length,
    driver: toDriverProfile(profile),
    activeOrder: null,
    orders: orders.map(toDeliveryOrder),
  };
};

export const getActiveDeliveryOrder = async ({ userId }) => {
  await assertDriverUser(prisma, userId);
  const activeOrder = await findActiveDeliveryOrder({ userId });

  return {
    activeOrder: activeOrder ? toDeliveryOrder(activeOrder) : null,
  };
};

export const assignDeliveryOrder = async ({ userId, orderId }) => {
  const assignedOrder = await prisma.$transaction(async (tx) => {
    const user = await assertDriverUser(tx, userId);
    const profile = await getOrCreateDriverProfile({ tx, user });
    const activeOrder = await findActiveDeliveryOrder({ tx, userId });

    if (!profile.isAvailable) {
      throw new HttpError(
        409,
        "Debes estar disponible para tomar pedidos.",
        "DRIVER_NOT_AVAILABLE",
      );
    }

    if (activeOrder) {
      throw new HttpError(
        409,
        "Ya tienes un pedido activo.",
        "DRIVER_HAS_ACTIVE_ORDER",
      );
    }

    const currentOrder = await assertAssignableOrder({ tx, orderId });
    const now = new Date();

    return tx.order.update({
      where: { id: currentOrder.id },
      data: {
        driverUserId: userId,
        assignedAt: now,
        status: "DESPACHADO",
        trackingAvailable: false,
        statusHistory: {
          create: {
            status: "DESPACHADO",
            message: "Pedido asignado a repartidor y listo para iniciar ruta.",
          },
        },
      },
      include: orderInclude,
    });
  });

  await notifyCustomer({
    userId: assignedOrder.userId,
    orderId: assignedOrder.id,
    type: "ORDER_STATUS_CHANGED",
    title: "Pedido asignado",
    message: `El pedido ${assignedOrder.orderNumber} fue asignado a un repartidor.`,
  });

  return {
    message: "Pedido asignado correctamente.",
    order: toDeliveryOrder(assignedOrder),
  };
};

export const listDeliveryHistory = async ({ userId }) => {
  await assertDriverUser(prisma, userId);

  const orders = await prisma.order.findMany({
    where: {
      driverUserId: userId,
      status: "ENTREGADO",
    },
    include: orderInclude,
    orderBy: { updatedAt: "desc" },
  });

  return {
    total: orders.length,
    orders: orders.map(toDeliveryOrder),
  };
};
export const updateDeliveryLocation = async ({
  userId,
  orderId,
  latitude,
  longitude,
  sector = null,
}) => {
  const order = await prisma.$transaction(async (tx) => {
    await assertDriverUser(tx, userId);

    const currentOrder = await tx.order.findFirst({
      where: {
        id: orderId,
        driverUserId: userId,
      },
      include: orderInclude,
    });

    if (!currentOrder) {
      throw new HttpError(
        404,
        "Pedido no encontrado o no asignado a este repartidor.",
        "DELIVERY_ORDER_NOT_FOUND",
      );
    }

    if (currentOrder.status !== "EN_CAMINO") {
      throw new HttpError(
        409,
        "Solo se puede enviar ubicacion cuando el pedido esta en camino.",
        "DELIVERY_LOCATION_ONLY_EN_CAMINO",
      );
    }

    if (currentOrder.trackingAvailable === false) {
      throw new HttpError(
        409,
        "El seguimiento de este pedido no esta disponible.",
        "DELIVERY_TRACKING_DISABLED",
      );
    }

    return tx.order.update({
      where: { id: currentOrder.id },
      data: {
        driverLatitude: latitude,
        driverLongitude: longitude,
        driverSector: sector || "Ubicacion actual del repartidor",
        driverUpdatedAt: new Date(),
        trackingAvailable: true,
      },
      include: orderInclude,
    });
  });

  const deliveryOrder = toDeliveryOrder(order);

  emitOrderLocation({
    orderId: order.id,
    location: deliveryOrder.liveTracking,
  });

  return {
    message: "Ubicacion actualizada correctamente.",
    order: deliveryOrder,
  };
};

export const markDeliveryOrderOnWay = async ({ userId, orderId }) => {
  const order = await prisma.$transaction(async (tx) => {
    await assertDriverUser(tx, userId);

    const currentOrder = await tx.order.findFirst({
      where: {
        id: orderId,
        driverUserId: userId,
      },
      include: orderInclude,
    });

    if (!currentOrder) {
      throw new HttpError(
        404,
        "Pedido no encontrado o no asignado a este repartidor.",
        "DELIVERY_ORDER_NOT_FOUND",
      );
    }

    if (currentOrder.status !== "DESPACHADO") {
      throw new HttpError(
        409,
        "Solo se puede marcar en camino un pedido despachado.",
        "DELIVERY_ON_WAY_ONLY_DESPACHADO",
      );
    }

    return tx.order.update({
      where: { id: currentOrder.id },
      data: {
        status: "EN_CAMINO",
        trackingAvailable: true,
        driverUpdatedAt: new Date(),
        statusHistory: {
          create: {
            status: "EN_CAMINO",
            message: "El repartidor inicio la ruta de entrega.",
          },
        },
      },
      include: orderInclude,
    });
  });

  await notifyCustomer({
    userId: order.userId,
    orderId: order.id,
    type: "ORDER_STATUS_CHANGED",
    title: "Tu pedido va en camino",
    message: `El pedido ${order.orderNumber} ya inicio la ruta de entrega.`,
  });

  const deliveryOrder = toDeliveryOrder(order);

  emitOrderStatus({
    orderId: order.id,
    status: "EN_CAMINO",
    order: deliveryOrder,
  });

  return {
    message: "Pedido marcado como en camino correctamente.",
    order: deliveryOrder,
  };
};

export const confirmDeliveryOrder = async ({ userId, orderId }) => {
  const result = await prisma.$transaction(async (tx) => {
    const user = await assertDriverUser(tx, userId);
    const profile = await getOrCreateDriverProfile({ tx, user });

    const currentOrder = await tx.order.findFirst({
      where: {
        id: orderId,
        driverUserId: userId,
      },
      include: orderInclude,
    });

    if (!currentOrder) {
      throw new HttpError(
        404,
        "Pedido no encontrado o no asignado a este repartidor.",
        "DELIVERY_ORDER_NOT_FOUND",
      );
    }

    if (currentOrder.status !== "EN_CAMINO") {
      throw new HttpError(
        409,
        "Solo se puede confirmar la entrega de un pedido en camino.",
        "DELIVERY_CONFIRM_ONLY_EN_CAMINO",
      );
    }

    const deliveredOrder = await tx.order.update({
      where: { id: currentOrder.id },
      data: {
        status: "ENTREGADO",
        trackingAvailable: false,
        driverUpdatedAt: new Date(),
        statusHistory: {
          create: {
            status: "ENTREGADO",
            message: "Pedido entregado correctamente por el repartidor.",
          },
        },
      },
      include: orderInclude,
    });

    const updatedProfile = await tx.driverProfile.update({
      where: { id: profile.id },
      data: {
        isAvailable: true,
      },
    });

    return {
      order: deliveredOrder,
      profile: updatedProfile,
    };
  });

  await notifyCustomer({
    userId: result.order.userId,
    orderId: result.order.id,
    type: "ORDER_DELIVERED",
    title: "Pedido entregado",
    message: `El pedido ${result.order.orderNumber} fue entregado correctamente.`,
  });
  const deliveryOrder = toDeliveryOrder(result.order);

  emitOrderStatus({
    orderId: result.order.id,
    status: "ENTREGADO",
    order: deliveryOrder,
  });

  emitTrackingStopped({
    orderId: result.order.id,
    reason: "ENTREGADO",
  });

  return {
    message: "Entrega confirmada correctamente.",
    order: deliveryOrder,
    driver: toDriverProfile(result.profile),
  };
};
