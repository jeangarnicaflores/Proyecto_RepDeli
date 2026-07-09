import express from "express";
import http from "http";
import cors from "cors";
import morgan from "morgan";
import apiRouter from "./apis/index.js";
import prisma from "./connections/prisma.js";
import { notFoundHandler, errorHandler } from "./middlewares/error-handler.js";
import { initRealtime } from "./realtime/socket.js";

export default class Server {
  constructor() {
    this.app = express();
    this.server = http.createServer(this.app);

    initRealtime(this.server);

    this.routes();
  }

  listen() {
    const port = Number(process.env.PORT) || 3001;
    const host = process.env.HOST || "0.0.0.0";

    this.server.listen(port, host, async () => {
      await prisma.$connect();
      console.log(`API lista para Expo en http://${host}:${port}`);
      console.log(`Socket.IO listo en http://${host}:${port}`);
    });
  }

  routes() {
    this.app.use(cors());
    this.app.use(express.json({ limit: "12mb" }));
    this.app.use(express.urlencoded({ extended: true, limit: "12mb" }));
    this.app.use(morgan("dev"));

    this.app.get("/", (_, res) => {
      res.json({
        ok: true,
        message: "RepDeli API",
        docsHint: "Usa /api/v1",
      });
    });

    this.app.use("/api/v1", apiRouter);
    this.app.use(notFoundHandler);
    this.app.use(errorHandler);
  }
}
