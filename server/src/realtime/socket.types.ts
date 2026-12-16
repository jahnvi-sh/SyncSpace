
import "socket.io";

declare module "socket.io" {
  interface SocketData {
    user: {
      id: string;
      email: string;
    };
  }
}

export interface SocketAcknowledgement {
  success: boolean;
  message: string;
}

export type WorkspaceEvent =
  | "task:created"
  | "task:updated"
  | "task:moved"
  | "task:deleted"
  | "comment:created"
  | "comment:updated"
  | "comment:deleted"
  | "notification:created"
  | "workspace:updated"
  | "workspace:deleted"
  | "member:added"
  | "member:role-updated"
  | "member:removed"
  | "project:created"
  | "project:updated"
  | "project:deleted";

export interface WorkspaceEventPayload {
  workspaceId: string;
  data: unknown;
}
