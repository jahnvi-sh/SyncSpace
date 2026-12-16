
import { createServer } from "node:http";

import app from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/database.js";
import {
  initializeSocketServer,
  disconnectSocketServer
} from "./realtime/socket.js";

const httpServer = createServer(app);

async function startServer(): Promise<void> {
  try {
    await prisma.$connect();

    initializeSocketServer(httpServer);

    httpServer.listen(env.PORT, () => {
      console.log("--------------------------------");
      console.log("SyncSpace backend started");
      console.log(`Environment: ${env.NODE_ENV}`);
      console.log(`Server: http://localhost:${env.PORT}`);
      console.log(`API: http://localhost:${env.PORT}/api`);
      console.log("Socket.IO: enabled");
      console.log("--------------------------------");
    });
  } catch (error) {
    console.error("Failed to start SyncSpace:", error);
    await prisma.$disconnect();
    process.exit(1);
  }
}

let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  console.log(`${signal} received. Shutting down...`);

  try {
    await disconnectSocketServer();
    await prisma.$disconnect();
    process.exit(0);
  } catch (error) {
    console.error("Error during shutdown:", error);
    process.exit(1);
  }
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

void startServer();
