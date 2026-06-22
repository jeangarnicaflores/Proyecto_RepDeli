import { Server } from "socket.io";

let ioInstance = null;

const buildOrderRoom = (orderId) => `order:${orderId}`;

export const initRealtime = (httpServer) => {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST", "PATCH"],
    },
  });

  ioInstance.on("connection", (socket) => {
    console.log("[socket] cliente conectado:", socket.id);

    socket.on("order:join", ({ orderId }) => {
      if (!orderId) return;

      socket.join(buildOrderRoom(orderId));
      console.log(`[socket] ${socket.id} unido a ${buildOrderRoom(orderId)}`);
    });

    socket.on("order:leave", ({ orderId }) => {
      if (!orderId) return;

      socket.leave(buildOrderRoom(orderId));
      console.log(`[socket] ${socket.id} salio de ${buildOrderRoom(orderId)}`);
    });

    socket.on("driver:location:update", async (payload, ack) => {
      try {
        const { updateDeliveryLocation } =
          await import("../apis/deliveries/deliveries.service.js");

        const result = await updateDeliveryLocation(payload);

        if (typeof ack === "function") {
          ack({ ok: true, data: result });
        }
      } catch (error) {
        console.error("[socket] error actualizando ubicacion:", error.message);

        if (typeof ack === "function") {
          ack({
            ok: false,
            error: {
              message: error.message || "No se pudo actualizar la ubicacion.",
              code: error.code || "LOCATION_UPDATE_FAILED",
            },
          });
        }
      }
    });

    socket.on("disconnect", () => {
      console.log("[socket] cliente desconectado:", socket.id);
    });
  });

  return ioInstance;
};

export const getRealtime = () => ioInstance;

export const emitOrderLocation = ({ orderId, location }) => {
  if (!ioInstance || !orderId) return;

  ioInstance.to(buildOrderRoom(orderId)).emit("driver:location", {
    orderId,
    location,
    sentAt: new Date().toISOString(),
  });
};

export const emitOrderStatus = ({ orderId, status, order }) => {
  if (!ioInstance || !orderId) return;

  ioInstance.to(buildOrderRoom(orderId)).emit("order:status", {
    orderId,
    status,
    order,
    sentAt: new Date().toISOString(),
  });
};

export const emitTrackingStopped = ({ orderId, reason }) => {
  if (!ioInstance || !orderId) return;

  ioInstance.to(buildOrderRoom(orderId)).emit("tracking:stopped", {
    orderId,
    reason,
    sentAt: new Date().toISOString(),
  });
};
