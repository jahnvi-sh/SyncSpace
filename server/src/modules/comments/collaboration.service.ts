
import { Prisma } from "../../../generated/prisma/client.js";
import { emitToWorkspace, emitToUser } from "../../realtime/socket.js";
import { NotificationType, WorkspaceRole } from "../../../generated/prisma/enums.js";

import { prisma } from "../../config/database.js";
import { AppError } from "../../utils/app-error.js";

import type {
  CreateCommentInput,
  PaginationInput,
  UpdateCommentInput
} from "./collaboration.schemas.js";

type TransactionClient = Prisma.TransactionClient;

const commentSelect = {
  id: true,
  content: true,
  taskId: true,
  authorId: true,
  createdAt: true,
  updatedAt: true,
  author: {
    select: {
      id: true,
      name: true,
      email: true,
      avatarUrl: true
    }
  }
} satisfies Prisma.CommentSelect;

async function getTaskAccess(taskId: string, userId: string) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      title: true,
      creatorId: true,
      assigneeId: true,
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
    taskTitle: task.title,
    creatorId: task.creatorId,
    assigneeId: task.assigneeId,
    workspaceId: task.project.workspaceId,
    role: membership.role
  };
}

async function getCommentAccess(commentId: string, userId: string) {
  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    select: {
      id: true,
      content: true,
      authorId: true,
      task: {
        select: {
          id: true,
          title: true,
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
      }
    }
  });

  if (!comment) {
    throw new AppError("Comment not found", 404);
  }

  const membership = comment.task.project.workspace.members[0];

  if (!membership) {
    throw new AppError("You do not have access to this comment", 403);
  }

  return {
    commentId: comment.id,
    content: comment.content,
    authorId: comment.authorId,
    taskId: comment.task.id,
    taskTitle: comment.task.title,
    workspaceId: comment.task.project.workspaceId,
    role: membership.role
  };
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

async function notifyCommentParticipants(
  tx: TransactionClient,
  recipients: Array<string | null>,
  authorId: string,
  taskId: string,
  taskTitle: string,
  commentId: string
) {
  const uniqueRecipients = [...new Set(recipients)].filter(
    (recipient): recipient is string =>
      recipient !== null && recipient !== authorId
  );

  for (const recipientId of uniqueRecipients) {
    await tx.notification.create({
      data: {
        userId: recipientId,
        type: NotificationType.COMMENT_ADDED,
        title: "New task comment",
        message: `A new comment was added to "${taskTitle}"`,
        link: `/tasks/${taskId}?comment=${commentId}`
      }
    });
  }
}

export async function createComment(
  taskId: string,
  userId: string,
  input: CreateCommentInput
) {
  const access = await getTaskAccess(taskId, userId);

  const comment = await prisma.$transaction(async (tx: TransactionClient) => {
    const createdComment = await tx.comment.create({
      data: {
        content: input.content,
        taskId,
        authorId: userId
      },
      select: commentSelect
    });

    await createActivity(tx, {
      workspaceId: access.workspaceId,
      actorId: userId,
      action: "COMMENT_CREATED",
      entityType: "COMMENT",
      entityId: createdComment.id,
      details: `Commented on task "${access.taskTitle}"`
    });

    await notifyCommentParticipants(
      tx,
      [access.creatorId, access.assigneeId],
      userId,
      taskId,
      access.taskTitle,
      createdComment.id
    );

    return createdComment;
  });

  emitToWorkspace("comment:created", {
    workspaceId: access.workspaceId,
    data: comment
  });

  const recipients = [...new Set([
    access.creatorId,
    access.assigneeId
  ])].filter(
    (recipient): recipient is string =>
      recipient !== null && recipient !== userId
  );

  for (const recipientId of recipients) {
    emitToUser(recipientId, "notification:created", {
      type: NotificationType.COMMENT_ADDED,
      title: "New task comment",
      message: `A new comment was added to "${access.taskTitle}"`,
      link: `/tasks/${taskId}?comment=${comment.id}`
    });
  }

  return comment;
}

export async function getTaskComments(
  taskId: string,
  userId: string,
  pagination: PaginationInput
) {
  await getTaskAccess(taskId, userId);

  const skip = (pagination.page - 1) * pagination.limit;

  const [comments, total] = await prisma.$transaction([
    prisma.comment.findMany({
      where: { taskId },
      orderBy: { createdAt: "asc" },
      skip,
      take: pagination.limit,
      select: commentSelect
    }),
    prisma.comment.count({
      where: { taskId }
    })
  ]);

  return {
    comments,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.ceil(total / pagination.limit)
    }
  };
}

export async function updateComment(
  commentId: string,
  userId: string,
  input: UpdateCommentInput
) {
  const access = await getCommentAccess(commentId, userId);

  const canModerate =
    access.role === WorkspaceRole.OWNER ||
    access.role === WorkspaceRole.ADMIN;

  if (access.authorId !== userId && !canModerate) {
    throw new AppError(
      "You can only edit your own comments",
      403
    );
  }

  const comment = await prisma.$transaction(async (tx: TransactionClient) => {
    const updatedComment = await tx.comment.update({
      where: { id: commentId },
      data: { content: input.content },
      select: commentSelect
    });

    await createActivity(tx, {
      workspaceId: access.workspaceId,
      actorId: userId,
      action: "COMMENT_UPDATED",
      entityType: "COMMENT",
      entityId: commentId,
      details: `Updated a comment on task "${access.taskTitle}"`
    });

    return updatedComment;
  });

  emitToWorkspace("comment:updated", {
    workspaceId: access.workspaceId,
    data: comment
  });

  return comment;
}

export async function deleteComment(
  commentId: string,
  userId: string
) {
  const access = await getCommentAccess(commentId, userId);

  const canModerate =
    access.role === WorkspaceRole.OWNER ||
    access.role === WorkspaceRole.ADMIN;

  if (access.authorId !== userId && !canModerate) {
    throw new AppError(
      "You can only delete your own comments",
      403
    );
  }

  const result = await prisma.$transaction(async (tx: TransactionClient) => {
    await createActivity(tx, {
      workspaceId: access.workspaceId,
      actorId: userId,
      action: "COMMENT_DELETED",
      entityType: "COMMENT",
      entityId: commentId,
      details: `Deleted a comment on task "${access.taskTitle}"`
    });

    await tx.comment.delete({
      where: { id: commentId }
    });

    return {
      id: commentId,
      message: "Comment deleted successfully"
    };
  });

  emitToWorkspace("comment:deleted", {
    workspaceId: access.workspaceId,
    data: result
  });

  return result;
}

export async function getNotifications(
  userId: string,
  pagination: PaginationInput
) {
  const skip = (pagination.page - 1) * pagination.limit;

  const [notifications, total, unreadCount] = await prisma.$transaction([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      skip,
      take: pagination.limit
    }),
    prisma.notification.count({
      where: { userId }
    }),
    prisma.notification.count({
      where: {
        userId,
        readAt: null
      }
    })
  ]);

  return {
    notifications,
    unreadCount,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.ceil(total / pagination.limit)
    }
  };
}

export async function getUnreadNotificationCount(userId: string) {
  const count = await prisma.notification.count({
    where: {
      userId,
      readAt: null
    }
  });

  return { unreadCount: count };
}

export async function markNotificationAsRead(
  notificationId: string,
  userId: string
) {
  const result = await prisma.notification.updateMany({
    where: {
      id: notificationId,
      userId,
      readAt: null
    },
    data: {
      readAt: new Date()
    }
  });

  if (result.count === 0) {
    const notification = await prisma.notification.findFirst({
      where: {
        id: notificationId,
        userId
      },
      select: { id: true }
    });

    if (!notification) {
      throw new AppError("Notification not found", 404);
    }
  }

  return {
    id: notificationId,
    message: "Notification marked as read"
  };
}

export async function markAllNotificationsAsRead(userId: string) {
  const result = await prisma.notification.updateMany({
    where: {
      userId,
      readAt: null
    },
    data: {
      readAt: new Date()
    }
  });

  return {
    updatedCount: result.count,
    message: "All notifications marked as read"
  };
}

export async function getWorkspaceActivity(
  workspaceId: string,
  userId: string,
  pagination: PaginationInput
) {
  const membership = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId,
        userId
      }
    },
    select: { id: true }
  });

  if (!membership) {
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true }
    });

    if (!workspace) {
      throw new AppError("Workspace not found", 404);
    }

    throw new AppError("You do not have access to this workspace", 403);
  }

  const skip = (pagination.page - 1) * pagination.limit;

  const [activities, total] = await prisma.$transaction([
    prisma.activityLog.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      skip,
      take: pagination.limit,
      include: {
        actor: {
          select: {
            id: true,
            name: true,
            avatarUrl: true
          }
        }
      }
    }),
    prisma.activityLog.count({
      where: { workspaceId }
    })
  ]);

  return {
    activities,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.ceil(total / pagination.limit)
    }
  };
}
