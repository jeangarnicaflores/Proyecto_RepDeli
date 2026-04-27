import dotenv from "dotenv";
import Server from "./server.js";
import prisma from "./connections/prisma.js";

dotenv.config();

const server = new Server();

server.listen();

const shutdown = async () => {
  await prisma.$disconnect();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
