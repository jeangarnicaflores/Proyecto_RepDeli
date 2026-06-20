import prisma from "../../connections/prisma.js";
import HttpError from "../../utils/http-error.js";
import { createNotification } from "../notifications/notifications.service.js";

const ACTIVE_DELIVERY_STATUSES = new Set(["DESPACHADO", "EN_CAMINO"]);
const CLOSED_DELIVERY_STATUSES = new Set(["ENTREGADO", "CANCELADO"]);
const AVAILABLE_DELIVERY_STATUSES = ["RECIBIDO", "DESPACHADO"];
const DEFAULT_CURRENCY = "CLP";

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

const toDeliveryOrder = (order) => ({
  id: order.id,
  orderNumber: order.orderNumber,
  status: order.status,
  statusLabel: getOrderStatusLabel(order.status),
  deliveryAddress: order.deliveryAddress,
  paymentMethod: order.paymentMethod,
  paymentMethodLabel: PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod,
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
    available: order.trackingAvailable !== false && isActiveDeliveryStatus(order.status),
    city: "Antofagasta",
    sector: order.driverSector || "Ultimo estado disponible",
    latitude: order.driverLatitude,
    longitude: order.driverLongitude,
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
});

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
    activeOrder: result.activeOrder ? toDeliveryOrder(result.activeOrder) : null,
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
        status: "EN_CAMINO",
        trackingAvailable: true,
        statusHistory: {
          create: {
            status: "EN_CAMINO",
            message: "Pedido asignado a repartidor y en camino.",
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
    title: "Tu pedido va en camino",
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
