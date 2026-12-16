
import type { Request, Response } from "express";

import { AppError } from "../../utils/app-error.js";
import * as taskService from "./task.service.js";

import {
  createTaskSchema,
  moveTaskSchema,
  updateTaskSchema
} from "./task.schemas.js";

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

export async function create(req: Request, res: Response) {
  const projectId = getParam(req, "projectId");
  const userId = currentUserId(req);

  const input = createTaskSchema.parse(req.body);

  const task = await taskService.createTask(
    projectId,
    userId,
    input
  );

  res.status(201).json({
    success: true,
    message: "Task created successfully",
    data: task
  });
}

export async function list(req: Request, res: Response) {
  const projectId = getParam(req, "projectId");
  const userId = currentUserId(req);

  const tasks = await taskService.getProjectTasks(
    projectId,
    userId
  );

  res.status(200).json({
    success: true,
    message: "Tasks retrieved successfully",
    data: tasks
  });
}

export async function getById(req: Request, res: Response) {
  const taskId = getParam(req, "id");
  const userId = currentUserId(req);

  const task = await taskService.getTaskById(
    taskId,
    userId
  );

  res.status(200).json({
    success: true,
    message: "Task retrieved successfully",
    data: task
  });
}

export async function update(req: Request, res: Response) {
  const taskId = getParam(req, "id");
  const userId = currentUserId(req);

  const input = updateTaskSchema.parse(req.body);

  const task = await taskService.updateTask(
    taskId,
    userId,
    input
  );

  res.status(200).json({
    success: true,
    message: "Task updated successfully",
    data: task
  });
}

export async function move(req: Request, res: Response) {
  const taskId = getParam(req, "id");
  const userId = currentUserId(req);

  const input = moveTaskSchema.parse(req.body);

  const task = await taskService.moveTask(
    taskId,
    userId,
    input
  );

  res.status(200).json({
    success: true,
    message: "Task moved successfully",
    data: task
  });
}

export async function remove(req: Request, res: Response) {
  const taskId = getParam(req, "id");
  const userId = currentUserId(req);

  const result = await taskService.deleteTask(
    taskId,
    userId
  );

  res.status(200).json({
    success: true,
    message: result.message,
    data: { id: result.id }
  });
}
