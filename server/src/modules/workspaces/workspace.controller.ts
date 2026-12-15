
import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error.js";
import * as workspaceService from "./workspace.service.js";

const getWorkspaceId = (req: Request): string => {
  const id = req.params.id;

  if (typeof id !== "string" || !id.trim()) {
    throw new AppError("Invalid workspace ID", 400);
  }

  return id;
};

const getMemberId = (req: Request): string => {
  const memberId = req.params.memberId;

  if (typeof memberId !== "string" || !memberId.trim()) {
    throw new AppError("Invalid workspace member ID", 400);
  }

  return memberId;
};

function currentUserId(req: Request): string {
  if (!req.user) {
    throw new AppError("Authentication required", 401);
  }

  return req.user.id;
}

export async function create(req: Request, res: Response) {
  const data = await workspaceService.createWorkspace(
    currentUserId(req),
    req.body
  );

  res.status(201).json({
    success: true,
    message: "Workspace created successfully",
    data
  });
}

export async function list(req: Request, res: Response) {
  const data = await workspaceService.getWorkspaces(currentUserId(req));

  res.json({
    success: true,
    data
  });
}

export async function getById(req: Request, res: Response) {
  const data = await workspaceService.getWorkspaceById(
    getWorkspaceId(req),
    currentUserId(req)
  );

  res.json({
    success: true,
    data
  });
}

export async function update(req: Request, res: Response) {
  const data = await workspaceService.updateWorkspace(
    getWorkspaceId(req),
    currentUserId(req),
    req.body
  );

  res.json({
    success: true,
    message: "Workspace updated successfully",
    data
  });
}

export async function remove(req: Request, res: Response) {
  const data = await workspaceService.deleteWorkspace(
    getWorkspaceId(req),
    currentUserId(req)
  );

  res.json({
    success: true,
    ...data
  });
}

export async function addMember(req: Request, res: Response) {
  const data = await workspaceService.addWorkspaceMember(
    getWorkspaceId(req),
    currentUserId(req),
    req.body
  );

  res.status(201).json({
    success: true,
    message: "Member added successfully",
    data
  });
}

export async function changeMemberRole(req: Request, res: Response) {
  const data = await workspaceService.updateMemberRole(
    getWorkspaceId(req),
    getMemberId(req),
    currentUserId(req),
    req.body.role
  );

  res.json({
    success: true,
    message: "Member role updated successfully",
    data
  });
}

export async function removeMember(req: Request, res: Response) {
  const data = await workspaceService.removeWorkspaceMember(
    getWorkspaceId(req),
    getMemberId(req),
    currentUserId(req)
  );

  res.json({
    success: true,
    ...data
  });
}
