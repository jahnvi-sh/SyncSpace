import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { z } from "zod";

import { env } from "../config/env.js";
import { prisma } from "../config/database.js";
import { getUserById } from "../modules/auth/auth.service.js";

import type {
  SocketAcknowledgement,
  WorkspaceEvent,
  WorkspaceEventPayload
} from "./socket.types.js";

const COOKIE_NAME = "syncspace_token";

const workspacePayloadSchema = z.object({
  workspaceId: z.string().uuid()
});

let io: Server | null = null;

function getCookieValue(
  cookieHeader: string | undefined,
  cookieName: string
): string | null {
  if (!cookieHeader) return null;

  const cookies = cookieHeader.split(";");

  for (const cookie of cookies) {
    const separatorIndex = cookie.indexOf("=");
    if (separatorIndex === -1) continue;

    const name = cookie.slice(0, separatorIndex).trim();
    const value = cookie.slice(separatorIndex + 1).trim();

    if (name === cookieName) {
      try {
        return decodeURIComponent(value);
      } catch {
        return null;
      }
    }
  }

  return null;
}

function getWorkspaceRoom(workspaceId: string): string {
  return `workspace:${workspaceId}`;
}

async function authenticateSocket(
  socket: Socket,
  next: (error?: Error) => void
): Promise<void> {
  try {
    const token = getCookieValue(
      socket.handshake.headers.cookie,
      COOKIE_NAME
    );

    if (!token) {
      next(new Error("Authentication required"));
      return;
    }

    const decoded = jwt.verify(token, env.JWT_SECRET);

    if (typeof decoded === "string" || typeof decoded.sub !== "string") {
      next(new Error("Invalid session token"));
      return;
    }

    const user = await getUserById(decoded.sub);

    socket.data.user = {
      id: user.id,
      email: user.email
    };

    next();
  } catch {
    next(new Error("Invalid or expired session"));
  }
}

async function joinWorkspace(
  socket: Socket,
  workspaceId: string,
  acknowledge?: (response: SocketAcknowledgement) => void
): Promise<void> {
  try {
    const membership = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId: socket.data.user.id
        }
      },
      select: { id: true }
    });

    if (!membership) {
      acknowledge?.({
        success: false,
        message: "You are not a member of this workspace."
      });
      return;
    }

    await socket.join(getWorkspaceRoom(workspaceId));

    acknowledge?.({
      success: true,
      message: "Joined workspace successfully."
    });
  } catch {
    acknowledge?.({
      success: false,
      message: "Unable to join workspace."
    });
  }
}

async function leaveWorkspace(
  socket: Socket,
  workspaceId: string,
  acknowledge?: (response: SocketAcknowledgement) => void
): Promise<void> {
  await socket.leave(getWorkspaceRoom(workspaceId));

  acknowledge?.({
    success: true,
    message: "Left workspace successfully."
  });
}

export function initializeSocketServer(httpServer: HttpServer): Server {
  if (io) return io;

  io = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_URL,
      credentials: true,
      methods: ["GET", "POST"]
    },
    transports: ["websocket", "polling"]
  });

  io.use((socket, next) => {
    void authenticateSocket(socket, next);
  });

  io.on("connection", (socket) => {
    void socket.join(`user:${socket.data.user.id}`);

    console.log(`Socket connected: ${socket.data.user.id}`);

    socket.on(
      "workspace:join",
      (
        payload: unknown,
        acknowledge?: (response: SocketAcknowledgement) => void
      ) => {
        const result = workspacePayloadSchema.safeParse(payload);

        if (!result.success) {
          acknowledge?.({
            success: false,
            message: "Invalid workspace ID."
          });
          return;
        }

        void joinWorkspace(socket, result.data.workspaceId, acknowledge);
      }
    );

    socket.on(
      "workspace:leave",
      (
        payload: unknown,
        acknowledge?: (response: SocketAcknowledgement) => void
      ) => {
        const result = workspacePayloadSchema.safeParse(payload);

        if (!result.success) {
          acknowledge?.({
            success: false,
            message: "Invalid workspace ID."
          });
          return;
        }

        void leaveWorkspace(socket, result.data.workspaceId, acknowledge);
      }
    );

    socket.on("disconnect", (reason: string) => {
      console.log(
        `Socket disconnected: ${socket.data.user.id} (${reason})`
      );
    });
  });

  console.log("Socket.IO initialized");
  return io;
}

export function getSocketServer(): Server {
  if (!io) {
    throw new Error("Socket.IO has not been initialized.");
  }

  return io;
}

export function emitToWorkspace(
  event: WorkspaceEvent,
  payload: WorkspaceEventPayload
): void {
  if (!io) return;

  io.to(getWorkspaceRoom(payload.workspaceId)).emit(event, payload.data);
}

export function emitToUser(
  userId: string,
  event: "notification:created",
  data: unknown
): void {
  if (!io) return;

  io.to(`user:${userId}`).emit(event, data);
}

export async function removeUserFromWorkspace(
  workspaceId: string,
  userId: string
): Promise<void> {
  if (!io) return;

  const room = getWorkspaceRoom(workspaceId);
  const sockets = await io.in(room).fetchSockets();

  await Promise.all(
    sockets
      .filter((socket) => socket.data.user.id === userId)
      .map((socket) => socket.leave(room))
  );
}

export function disconnectSocketServer(): Promise<void> {
  if (!io) return Promise.resolve();

  const currentServer = io;
  io = null;

  return new Promise((resolve) => {
    currentServer.close(() => resolve());
  });
}
