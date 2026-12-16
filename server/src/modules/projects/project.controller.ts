
import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error.js";
import * as projectService from "./project.service.js";
import {
  createProjectSchema,
  updateProjectSchema
} from "./project.schemas.js";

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
  const input = createProjectSchema.parse(req.body);

  const data = await projectService.createProject(
    getParam(req, "workspaceId"),
    currentUserId(req),
    input
  );

  res.status(201).json({
    success: true,
    message: "Project created successfully",
    data
  });
}

export async function list(req: Request, res: Response) {
  const data = await projectService.getWorkspaceProjects(
    getParam(req, "workspaceId"),
    currentUserId(req)
  );

  res.json({
    success: true,
    data
  });
}

export async function getById(req: Request, res: Response) {
  const data = await projectService.getProjectById(
    getParam(req, "id"),
    currentUserId(req)
  );

  res.json({
    success: true,
    data
  });
}

export async function update(req: Request, res: Response) {
  const input = updateProjectSchema.parse(req.body);

  const data = await projectService.updateProject(
    getParam(req, "id"),
    currentUserId(req),
    input
  );

  res.json({
    success: true,
    message: "Project updated successfully",
    data
  });
}

export async function remove(req: Request, res: Response) {
  const data = await projectService.deleteProject(
    getParam(req, "id"),
    currentUserId(req)
  );

  res.json({
    success: true,
    ...data
  });
}
