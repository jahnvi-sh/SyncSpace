
import { prisma } from "../../config/database.js";
import { AppError } from "../../utils/app-error.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type {
  CreateWorkspaceInput,
  UpdateWorkspaceInput,
  AddMemberInput
} from "./workspace.schemas.js";

type Role = "OWNER" | "ADMIN" | "MEMBER";

async function getMembership(workspaceId: string, userId: string) {
  const membership = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId,
        userId
      }
    }
  });

  if (!membership) {
    throw new AppError("You are not a member of this workspace", 403);
  }

  return membership;
}

async function requireAdmin(workspaceId: string, userId: string) {
  const membership = await getMembership(workspaceId, userId);

  if (membership.role !== "OWNER" && membership.role !== "ADMIN") {
    throw new AppError(
      "You do not have permission to perform this action",
      403
    );
  }

  return membership;
}

async function requireOwner(workspaceId: string, userId: string) {
  const membership = await getMembership(workspaceId, userId);

  if (membership.role !== "OWNER") {
    throw new AppError(
      "Only the workspace owner can perform this action",
      403
    );
  }

  return membership;
}

export async function createWorkspace(
  userId: string,
  input: CreateWorkspaceInput
) {
  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const workspace = await tx.workspace.create({
      data: {
        name: input.name,
        description: input.description,
        ownerId: userId,
        members: {
          create: {
            userId,
            role: "OWNER"
          }
        }
      },
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true
              }
            }
          }
        }
      }
    });

    await tx.activityLog.create({
      data: {
        workspaceId: workspace.id,
        actorId: userId,
        action: "WORKSPACE_CREATED",
        entityType: "WORKSPACE",
        entityId: workspace.id,
        details: `Created workspace "${workspace.name}"`
      }
    });

    return workspace;
  });
}

export async function getWorkspaces(userId: string) {
  return prisma.workspace.findMany({
    where: {
      members: {
        some: { userId }
      }
    },
    include: {
      _count: {
        select: {
          members: true,
          projects: true
        }
      }
    },
    orderBy: {
      createdAt: "desc"
    }
  });
}

export async function getWorkspaceById(
  workspaceId: string,
  userId: string
) {
  await getMembership(workspaceId, userId);

  const workspace = await prisma.workspace.findUnique({
    where: {
      id: workspaceId
    },
    include: {
      members: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true
            }
          }
        },
        orderBy: {
          joinedAt: "asc"
        }
      },
      _count: {
        select: {
          projects: true
        }
      }
    }
  });

  if (!workspace) {
    throw new AppError("Workspace not found", 404);
  }

  return workspace;
}

export async function updateWorkspace(
  workspaceId: string,
  userId: string,
  input: UpdateWorkspaceInput
) {
  await requireAdmin(workspaceId, userId);

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const workspace = await tx.workspace.update({
      where: {
        id: workspaceId
      },
      data: input
    });

    await tx.activityLog.create({
      data: {
        workspaceId,
        actorId: userId,
        action: "WORKSPACE_UPDATED",
        entityType: "WORKSPACE",
        entityId: workspaceId,
        details: "Updated workspace details"
      }
    });

    return workspace;
  });
}

export async function deleteWorkspace(
  workspaceId: string,
  userId: string
) {
  await requireOwner(workspaceId, userId);

  await prisma.workspace.delete({
    where: {
      id: workspaceId
    }
  });

  return {
    message: "Workspace deleted successfully"
  };
}

export async function addWorkspaceMember(
  workspaceId: string,
  userId: string,
  input: AddMemberInput
) {
  const actor = await requireAdmin(workspaceId, userId);

  const newUser = await prisma.user.findUnique({
    where: {
      email: input.email
    },
    select: {
      id: true,
      name: true,
      email: true
    }
  });

  if (!newUser) {
    throw new AppError(
      "No registered user exists with this email",
      404
    );
  }

  const existing = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId,
        userId: newUser.id
      }
    }
  });

  if (existing) {
    throw new AppError(
      "This user is already a workspace member",
      409
    );
  }

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const member = await tx.workspaceMember.create({
      data: {
        workspaceId,
        userId: newUser.id,
        role: "MEMBER"
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      }
    });

    await tx.activityLog.create({
      data: {
        workspaceId,
        actorId: userId,
        action: "MEMBER_ADDED",
        entityType: "WORKSPACE_MEMBER",
        entityId: member.id,
        details: `Added ${newUser.email} to the workspace`
      }
    });

    await tx.notification.create({
      data: {
        userId: newUser.id,
        workspaceId,
        type: "MEMBER_ADDED",
        message: "You were added to a workspace"
      }
    });

    return member;
  });
}

export async function updateMemberRole(
  workspaceId: string,
  memberId: string,
  userId: string,
  role: Exclude<Role, "OWNER">
) {
  await requireOwner(workspaceId, userId);

  const member = await prisma.workspaceMember.findFirst({
    where: {
      id: memberId,
      workspaceId
    }
  });

  if (!member) {
    throw new AppError("Workspace member not found", 404);
  }

  if (member.role === "OWNER") {
    throw new AppError(
      "The owner's role cannot be changed here",
      400
    );
  }

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const updated = await tx.workspaceMember.update({
      where: {
        id: memberId
      },
      data: {
        role
      }
    });

    await tx.activityLog.create({
      data: {
        workspaceId,
        actorId: userId,
        action: "MEMBER_ROLE_UPDATED",
        entityType: "WORKSPACE_MEMBER",
        entityId: memberId,
        details: `Changed a member's role to ${role}`
      }
    });

    return updated;
  });
}

export async function removeWorkspaceMember(
  workspaceId: string,
  memberId: string,
  userId: string
) {
  const actor = await requireAdmin(workspaceId, userId);

  const member = await prisma.workspaceMember.findFirst({
    where: {
      id: memberId,
      workspaceId
    }
  });

  if (!member) {
    throw new AppError("Workspace member not found", 404);
  }

  if (member.role === "OWNER") {
    throw new AppError(
      "The workspace owner cannot be removed",
      400
    );
  }

  if (actor.role === "ADMIN" && member.role === "ADMIN") {
    throw new AppError(
      "Admins cannot remove other admins",
      403
    );
  }

  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.workspaceMember.delete({
      where: {
        id: memberId
      }
    });

    await tx.activityLog.create({
      data: {
        workspaceId,
        actorId: userId,
        action: "MEMBER_REMOVED",
        entityType: "WORKSPACE_MEMBER",
        entityId: memberId,
        details: "Removed a member from the workspace"
      }
    });
  });

  return {
    message: "Member removed successfully"
  };
}
