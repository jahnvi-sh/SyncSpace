
import type { Request, Response } from "express";

import { AppError } from "../../utils/app-error.js";
import * as collaborationService from "./collaboration.service.js";

import {
  createCommentSchema,
  paginationSchema,
  updateCommentSchema
} from "./collaboration.schemas.js";

function currentUserId(req: Request): string {
  if (!req.user) {
    throw new AppError("Authentication required", 401);
  }

  return req.user.id;
}

function getParam(req: Request, key: string): string {
  const value = req.params[key];

  if (typeof value !== "string" || !value.trim()) {
    throw new AppError(`Invalid ${key}`, 400);
  }

  return value;
}

export async function createComment(req: Request, res: Response) {
  const taskId = getParam(req, "taskId");
  const userId = currentUserId(req);
  const input = createCommentSchema.parse(req.body);

  const comment = await collaborationService.createComment(
    taskId,
    userId,
    input
  );

  res.status(201).json({
    success: true,
    message: "Comment added successfully",
    data: comment
  });
}

export async function getTaskComments(req: Request, res: Response) {
  const taskId = getParam(req, "taskId");
  const userId = currentUserId(req);
  const pagination = paginationSchema.parse(req.query);

  const result = await collaborationService.getTaskComments(
    taskId,
    userId,
    pagination
  );

  res.status(200).json({
    success: true,
    message: "Comments retrieved successfully",
    data: result
  });
}

export async function updateComment(req: Request, res: Response) {
  const commentId = getParam(req, "id");
  const userId = currentUserId(req);
  const input = updateCommentSchema.parse(req.body);

  const comment = await collaborationService.updateComment(
    commentId,
    userId,
    input
  );

  res.status(200).json({
    success: true,
    message: "Comment updated successfully",
    data: comment
  });
}

export async function deleteComment(req: Request, res: Response) {
  const commentId = getParam(req, "id");
  const userId = currentUserId(req);

  const result = await collaborationService.deleteComment(
    commentId,
    userId
  );

  res.status(200).json({
    success: true,
    message: result.message,
    data: { id: result.id }
  });
}

export async function getNotifications(req: Request, res: Response) {
  const userId = currentUserId(req);
  const pagination = paginationSchema.parse(req.query);

  const result = await collaborationService.getNotifications(
    userId,
    pagination
  );

  res.status(200).json({
    success: true,
    message: "Notifications retrieved successfully",
    data: result
  });
}

export async function getUnreadCount(req: Request, res: Response) {
  const userId = currentUserId(req);

  const result = await collaborationService.getUnreadNotificationCount(
    userId
  );

  res.status(200).json({
    success: true,
    message: "Unread notification count retrieved successfully",
    data: result
  });
}

export async function markNotificationRead(req: Request, res: Response) {
  const notificationId = getParam(req, "id");
  const userId = currentUserId(req);

  const result = await collaborationService.markNotificationAsRead(
    notificationId,
    userId
  );

  res.status(200).json({
    success: true,
    message: result.message,
    data: { id: result.id }
  });
}

export async function markAllNotificationsRead(
  req: Request,
  res: Response
) {
  const userId = currentUserId(req);

  const result = await collaborationService.markAllNotificationsAsRead(
    userId
  );

  res.status(200).json({
    success: true,
    message: result.message,
    data: { updatedCount: result.updatedCount }
  });
}

export async function getWorkspaceActivity(req: Request, res: Response) {
  const workspaceId = getParam(req, "workspaceId");
  const userId = currentUserId(req);
  const pagination = paginationSchema.parse(req.query);

  const result = await collaborationService.getWorkspaceActivity(
    workspaceId,
    userId,
    pagination
  );

  res.status(200).json({
    success: true,
    message: "Workspace activity retrieved successfully",
    data: result
  });
}
