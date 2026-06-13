import { randomInt } from "crypto";
import prisma from "../../connections/prisma.js";
import HttpError from "../../utils/http-error.js";
import { sendOrderConfirmationEmail } from "../../utils/email-service.js";

const DEFAULT_CURRENCY = "CLP";
const DELIVERY_FEE = 0;

const ORDER_STEPS = [
  {
    status: "CONFIRMADO",
    label: "Pedido confirmado",
    description: "Recibimos tu pedido y ya quedo registrado.",
  },
  {
    status: "PREPARANDO",
    label: "Preparando pedido",
    description: "El pedido esta siendo preparado para despacho.",
  },
  {
    status: "EN_DESPACHO",
    label: "En despacho",
    description: "El pedido va camino a la direccion indicada.",
  },
  {
    status: "ENTREGADO",
    label: "Entregado",
    description: "El pedido fue entregado correctamente.",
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

const buildTracking = (order) => {
  const currentIndex = Math.max(
    ORDER_STEPS.findIndex((step) => step.status === order.status),
    0,
  );
  const historyByStatus = new Map(
    order.statusHistory.map((entry) => [entry.status, entry]),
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
  status: order.status,
  statusLabel:
    ORDER_STEPS.find((step) => step.status === order.status)?.label ||
    order.status,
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
  statusHistory: order.statusHistory.map((entry) => ({
    id: entry.id,
    status: entry.status,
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
    const productsById = new Map(products.map((product) => [product.id, product]));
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

    return tx.order.create({
      data: {
        orderNumber,
        userId,
        status: "CONFIRMADO",
        deliveryAddress,
        paymentMethod,
        contactName: contactName || user.name,
        contactPhone: contactPhone || user.phone,
        contactEmail: contactEmail || user.email,
        notes,
        subtotal,
        deliveryFee: DELIVERY_FEE,
        total,
        currency: currency || DEFAULT_CURRENCY,
        estimatedDeliveryMinutes,
        estimatedDeliveryAt,
        items: {
          create: orderItems,
        },
        statusHistory: {
          create: {
            status: "CONFIRMADO",
            message: "Pedido confirmado por el cliente.",
          },
        },
      },
      include: orderInclude,
    });
  });

  const order = toOrderDetail(created);
  const emailDelivery = await sendOrderConfirmationEmail({
    to: order.contact.email,
    order,
  });

  return {
    message: "Pedido confirmado correctamente.",
    order,
    email: emailDelivery,
  };
};

export const listOrders = async ({ userId }) => {
  const orders = await prisma.order.findMany({
    where: { userId },
    include: orderInclude,
    orderBy: {
      createdAt: "desc",
    },
  });

  return {
    total: orders.length,
    orders: orders.map(toOrderSummary),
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

  return {
    order: toOrderDetail(order),
  };
};
