
import { prisma } from "../../config/database.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { emitToWorkspace } from "../../realtime/socket.js";
import type {
  CreateProjectInput,
  UpdateProjectInput
} from "./project.schemas.js";

type WorkspaceRole = "OWNER" | "ADMIN" | "MEMBER";

async function getProjectAccess(projectId: string, userId: string) {
  const project = await prisma.project.findUnique({
    where: {
      id: projectId
    },
    select: {
      id: true,
      name: true,
      workspaceId: true
    }
  });

  if (!project) {
    throw new AppError("Project not found", 404);
  }

  const membership = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId: project.workspaceId,
        userId
      }
    }
  });

  if (!membership) {
    throw new AppError(
      "You do not have access to this project",
      403
    );
  }

  return { project, membership };
}

function requireAdminRole(role: WorkspaceRole) {
  if (role !== "OWNER" && role !== "ADMIN") {
    throw new AppError(
      "Only workspace owners and admins can manage projects",
      403
    );
  }
}

export async function createProject(
  workspaceId: string,
  userId: string,
  input: CreateProjectInput
) {
  const membership = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId,
        userId
      }
    }
  });

  if (!membership) {
    throw new AppError(
      "You are not a member of this workspace",
      403
    );
  }

  requireAdminRole(membership.role);

  const project = await prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const createdProject = await tx.project.create({
        data: {
          name: input.name,
          description: input.description,
          workspaceId
        },
        include: {
          _count: {
            select: {
              tasks: true
            }
          }
        }
      });

      await tx.activityLog.create({
        data: {
          workspaceId,
          actorId: userId,
          action: "PROJECT_CREATED",
          entityType: "PROJECT",
          entityId: createdProject.id,
          details: `Created project "${createdProject.name}"`
        }
      });

      return createdProject;
    }
  );

  emitToWorkspace("project:created", {
    workspaceId,
    data: project
  });

  return project;
}

export async function getWorkspaceProjects(
  workspaceId: string,
  userId: string
) {
  const membership = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId,
        userId
      }
    }
  });

  if (!membership) {
    throw new AppError(
      "You are not a member of this workspace",
      403
    );
  }

  return prisma.project.findMany({
    where: {
      workspaceId
    },
    include: {
      _count: {
        select: {
          tasks: true
        }
      }
    },
    orderBy: {
      createdAt: "desc"
    }
  });
}

export async function getProjectById(
  projectId: string,
  userId: string
) {
  const { project } = await getProjectAccess(projectId, userId);

  return prisma.project.findUniqueOrThrow({
    where: {
      id: project.id
    },
    include: {
      workspace: {
        select: {
          id: true,
          name: true
        }
      },
      _count: {
        select: {
          tasks: true
        }
      }
    }
  });
}

export async function updateProject(
  projectId: string,
  userId: string,
  input: UpdateProjectInput
) {
  const { project, membership } = await getProjectAccess(
    projectId,
    userId
  );

  requireAdminRole(membership.role);

  const updatedProject = await prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const result = await tx.project.update({
        where: {
          id: project.id
        },
        data: input,
        include: {
          _count: {
            select: {
              tasks: true
            }
          }
        }
      });

      await tx.activityLog.create({
        data: {
          workspaceId: project.workspaceId,
          actorId: userId,
          action: "PROJECT_UPDATED",
          entityType: "PROJECT",
          entityId: project.id,
          details: `Updated project "${result.name}"`
        }
      });

      return result;
    }
  );

  emitToWorkspace("project:updated", {
    workspaceId: project.workspaceId,
    data: updatedProject
  });

  return updatedProject;
}

export async function deleteProject(
  projectId: string,
  userId: string
) {
  const { project, membership } = await getProjectAccess(
    projectId,
    userId
  );

  requireAdminRole(membership.role);

  await prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      await tx.activityLog.create({
        data: {
          workspaceId: project.workspaceId,
          actorId: userId,
          action: "PROJECT_DELETED",
          entityType: "PROJECT",
          entityId: project.id,
          details: `Deleted project "${project.name}"`
        }
      });

      await tx.project.delete({
        where: {
          id: project.id
        }
      });
    }
  );

  emitToWorkspace("project:deleted", {
    workspaceId: project.workspaceId,
    data: {
      id: project.id,
      name: project.name
    }
  });

  return {
    message: "Project deleted successfully"
  };
}
