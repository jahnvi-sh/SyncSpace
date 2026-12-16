import { Prisma } from "../../../generated/prisma/client.js";
import { emitToWorkspace, emitToUser } from "../../realtime/socket.js";

import {
  TaskPriority,
  TaskStatus
} from "../../../generated/prisma/enums.js";

import { prisma } from "../../config/database.js";
import { AppError } from "../../utils/app-error.js";

import type {
  CreateTaskInput,
  MoveTaskInput,
  UpdateTaskInput
} from "./task.schemas.js";

type TransactionClient = Prisma.TransactionClient;

const taskSelect = {
  id: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  position: true,
  projectId: true,
  creatorId: true,
  assigneeId: true,
  dueDate: true,
  createdAt: true,
  updatedAt: true,
  creator: {
    select: {
      id: true,
      name: true,
      email: true,
      avatarUrl: true
    }
  },
  assignee: {
    select: {
      id: true,
      name: true,
      email: true,
      avatarUrl: true
    }
  },
  _count: {
    select: {
      comments: true
    }
  }
} satisfies Prisma.TaskSelect;

async function getProjectAccess(projectId: string, userId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      workspaceId: true,
      workspace: {
        select: {
          members: {
            where: { userId },
            select: { role: true }
          }
        }
      }
    }
  });

  if (!project) {
    throw new AppError("Project not found", 404);
  }

  const membership = project.workspace.members[0];

  if (!membership) {
    throw new AppError("You do not have access to this project", 403);
  }

  return {
    projectId: project.id,
    workspaceId: project.workspaceId,
    role: membership.role
  };
}

async function getTaskAccess(taskId: string, userId: string) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      projectId: true,
      project: {
        select: {
          workspaceId: true,
          workspace: {
            select: {
              members: {
                where: { userId },
                select: { role: true }
              }
            }
          }
        }
      }
    }
  });

  if (!task) {
    throw new AppError("Task not found", 404);
  }

  const membership = task.project.workspace.members[0];

  if (!membership) {
    throw new AppError("You do not have access to this task", 403);
  }

  return {
    taskId: task.id,
    projectId: task.projectId,
    workspaceId: task.project.workspaceId,
    role: membership.role
  };
}

async function validateAssignee(
  tx: TransactionClient,
  workspaceId: string,
  assigneeId: string | null | undefined
) {
  if (assigneeId === undefined || assigneeId === null) {
    return;
  }

  const membership = await tx.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId,
        userId: assigneeId
      }
    },
    select: { id: true }
  });

  if (!membership) {
    throw new AppError(
      "The selected assignee is not a member of this workspace",
      400
    );
  }
}

async function createActivity(
  tx: TransactionClient,
  data: {
    workspaceId: string;
    actorId: string;
    action: string;
    entityType: string;
    entityId: string;
    details: string;
  }
) {
  await tx.activityLog.create({ data });
}

async function createNotification(
  tx: TransactionClient,
  data: {
    userId: string;
    type: "TASK_ASSIGNED" | "TASK_UPDATED";
    title: string;
    message: string;
    link: string;
  }
) {
  await tx.notification.create({ data });
}

export async function createTask(
  projectId: string,
  userId: string,
  input: CreateTaskInput
) {
  const access = await getProjectAccess(projectId, userId);

  const task = await prisma.$transaction(async (tx: TransactionClient) => {
    await validateAssignee(tx, access.workspaceId, input.assigneeId);

    const lastTask = await tx.task.findFirst({
      where: {
        projectId,
        status: input.status ?? TaskStatus.TODO
      },
      orderBy: { position: "desc" },
      select: { position: true }
    });

    const createdTask = await tx.task.create({
      data: {
        title: input.title,
        description: input.description ?? null,
        status: input.status ?? TaskStatus.TODO,
        priority: input.priority ?? TaskPriority.MEDIUM,
        position: (lastTask?.position ?? -1) + 1,
        projectId,
        creatorId: userId,
        assigneeId: input.assigneeId ?? null,
        dueDate: input.dueDate ?? null
      },
      select: taskSelect
    });

    await createActivity(tx, {
      workspaceId: access.workspaceId,
      actorId: userId,
      action: "TASK_CREATED",
      entityType: "TASK",
      entityId: createdTask.id,
      details: `Created task "${createdTask.title}"`
    });

    if (createdTask.assigneeId && createdTask.assigneeId !== userId) {
      await createNotification(tx, {
        userId: createdTask.assigneeId,
        type: "TASK_ASSIGNED",
        title: "New task assigned",
        message: `You have been assigned "${createdTask.title}"`,
        link: `/tasks/${createdTask.id}`
      });
    }

    return createdTask;
  });

  emitToWorkspace("task:created", {
    workspaceId: access.workspaceId,
    data: task
  });

  if (task.assigneeId && task.assigneeId !== userId) {
    emitToUser(task.assigneeId, "notification:created", {
      type: "TASK_ASSIGNED",
      title: "New task assigned",
      message: `You have been assigned "${task.title}"`,
      link: `/tasks/${task.id}`
    });
  }

  return task;
}

export async function getProjectTasks(
  projectId: string,
  userId: string
) {
  await getProjectAccess(projectId, userId);

  return prisma.task.findMany({
    where: { projectId },
    orderBy: [
      { status: "asc" },
      { position: "asc" },
      { createdAt: "asc" }
    ],
    select: taskSelect
  });
}

export async function getTaskById(
  taskId: string,
  userId: string
) {
  await getTaskAccess(taskId, userId);

  return prisma.task.findUniqueOrThrow({
    where: { id: taskId },
    select: {
      ...taskSelect,
      comments: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          content: true,
          authorId: true,
          createdAt: true,
          updatedAt: true,
          author: {
            select: {
              id: true,
              name: true,
              avatarUrl: true
            }
          }
        }
      }
    }
  });
}

export async function updateTask(
  taskId: string,
  userId: string,
  input: UpdateTaskInput
) {
  const access = await getTaskAccess(taskId, userId);

  const result = await prisma.$transaction(async (tx: TransactionClient) => {
    await validateAssignee(tx, access.workspaceId, input.assigneeId);

    const existingTask = await tx.task.findUniqueOrThrow({
      where: { id: taskId },
      select: {
        title: true,
        status: true,
        priority: true,
        assigneeId: true,
        position: true
      }
    });

    const nextStatus = input.status ?? existingTask.status;
    let nextPosition = existingTask.position;

    if (nextStatus !== existingTask.status) {
      const lastTask = await tx.task.findFirst({
        where: {
          projectId: access.projectId,
          status: nextStatus,
          id: { not: taskId }
        },
        orderBy: { position: "desc" },
        select: { position: true }
      });

      nextPosition = (lastTask?.position ?? -1) + 1;
    }

    const updatedTask = await tx.task.update({
      where: { id: taskId },
      data: {
        ...(input.title !== undefined && { title: input.title }),
        ...(input.description !== undefined && {
          description: input.description
        }),
        ...(input.status !== undefined && {
          status: input.status,
          position: nextPosition
        }),
        ...(input.priority !== undefined && {
          priority: input.priority
        }),
        ...(input.assigneeId !== undefined && {
          assigneeId: input.assigneeId
        }),
        ...(input.dueDate !== undefined && {
          dueDate: input.dueDate
        })
      },
      select: taskSelect
    });

    await createActivity(tx, {
      workspaceId: access.workspaceId,
      actorId: userId,
      action: "TASK_UPDATED",
      entityType: "TASK",
      entityId: updatedTask.id,
      details: `Updated task "${updatedTask.title}"`
    });

    if (
      input.assigneeId !== undefined &&
      input.assigneeId !== null &&
      input.assigneeId !== existingTask.assigneeId &&
      input.assigneeId !== userId
    ) {
      await createNotification(tx, {
        userId: input.assigneeId,
        type: "TASK_ASSIGNED",
        title: "Task assigned to you",
        message: `You have been assigned "${updatedTask.title}"`,
        link: `/tasks/${updatedTask.id}`
      });
    } else if (
      input.assigneeId === null &&
      existingTask.assigneeId !== null &&
      existingTask.assigneeId !== userId
    ) {
      await createNotification(tx, {
        userId: existingTask.assigneeId,
        type: "TASK_UPDATED",
        title: "Task assignment removed",
        message: `You are no longer assigned to "${updatedTask.title}"`,
        link: `/tasks/${updatedTask.id}`
      });
    }

    return {
      task: updatedTask,
      previousAssigneeId: existingTask.assigneeId
    };
  });

  const task = result.task;

  emitToWorkspace("task:updated", {
    workspaceId: access.workspaceId,
    data: task
  });

  if (
    input.assigneeId !== undefined &&
    input.assigneeId !== null &&
    input.assigneeId !== result.previousAssigneeId &&
    input.assigneeId !== userId
  ) {
    emitToUser(input.assigneeId, "notification:created", {
      type: "TASK_ASSIGNED",
      title: "Task assigned to you",
      message: `You have been assigned "${task.title}"`,
      link: `/tasks/${task.id}`
    });
  } else if (
    input.assigneeId === null &&
    result.previousAssigneeId !== null &&
    result.previousAssigneeId !== userId
  ) {
    emitToUser(result.previousAssigneeId, "notification:created", {
      type: "TASK_UPDATED",
      title: "Task assignment removed",
      message: `You are no longer assigned to "${task.title}"`,
      link: `/tasks/${task.id}`
    });
  }

  return task;
}

export async function moveTask(
  taskId: string,
  userId: string,
  input: MoveTaskInput
) {
  const access = await getTaskAccess(taskId, userId);

  const updatedTask = await prisma.$transaction(
    async (tx: TransactionClient) => {
      const task = await tx.task.findUniqueOrThrow({
        where: { id: taskId },
        select: {
          id: true,
          title: true,
          status: true,
          position: true
        }
      });

      const targetTasks = await tx.task.findMany({
        where: {
          projectId: access.projectId,
          status: input.status,
          id: { not: taskId }
        },
        orderBy: [
          { position: "asc" },
          { createdAt: "asc" }
        ],
        select: { id: true }
      });

      const insertAt = Math.min(input.position, targetTasks.length);
      const orderedIds: string[] = targetTasks.map(
        (item: { id: string }) => item.id
      );

      orderedIds.splice(insertAt, 0, taskId);

      await tx.task.update({
        where: { id: taskId },
        data: { status: input.status }
      });

      await Promise.all(
        orderedIds.map((id: string, index: number) =>
          tx.task.update({
            where: { id },
            data: { position: index }
          })
        )
      );

      const movedTask = await tx.task.findUniqueOrThrow({
        where: { id: taskId },
        select: taskSelect
      });

      if (
        task.status !== input.status ||
        task.position !== insertAt
      ) {
        await createActivity(tx, {
          workspaceId: access.workspaceId,
          actorId: userId,
          action: "TASK_MOVED",
          entityType: "TASK",
          entityId: taskId,
          details: `Moved "${task.title}" to ${input.status}`
        });

        if (
          task.status !== input.status &&
          movedTask.assigneeId &&
          movedTask.assigneeId !== userId
        ) {
          await createNotification(tx, {
            userId: movedTask.assigneeId,
            type: "TASK_UPDATED",
            title: "Task status changed",
            message: `"${movedTask.title}" was moved to ${input.status}`,
            link: `/tasks/${taskId}`
          });
        }
      }

      return movedTask;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable
    }
  );

  emitToWorkspace("task:moved", {
    workspaceId: access.workspaceId,
    data: updatedTask
  });

  return updatedTask;
}

export async function deleteTask(
  taskId: string,
  userId: string
) {
  const access = await getTaskAccess(taskId, userId);

  const result = await prisma.$transaction(async (tx: TransactionClient) => {
    const task = await tx.task.findUniqueOrThrow({
      where: { id: taskId },
      select: {
        id: true,
        title: true
      }
    });

    await createActivity(tx, {
      workspaceId: access.workspaceId,
      actorId: userId,
      action: "TASK_DELETED",
      entityType: "TASK",
      entityId: task.id,
      details: `Deleted task "${task.title}"`
    });

    await tx.task.delete({
      where: { id: taskId }
    });

    return {
      id: task.id,
      message: "Task deleted successfully"
    };
  });

  emitToWorkspace("task:deleted", {
    workspaceId: access.workspaceId,
    data: result
  });

  return result;
}