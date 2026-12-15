
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";

import { env } from "../../config/env.js";
import { AppError } from "../../utils/app-error.js";

import {
  registerUser,
  loginUser,
  getUserById
} from "./auth.service.js";

import {
  registerSchema,
  loginSchema
} from "./auth.schemas.js";

const COOKIE_NAME = "syncspace_token";
const COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: COOKIE_MAX_AGE
};

function createToken(userId: string): string {
  return jwt.sign(
    { sub: userId },
    env.JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function setAuthCookie(res: Response, userId: string): void {
  res.cookie(
    COOKIE_NAME,
    createToken(userId),
    cookieOptions
  );
}

export async function register(
  req: Request,
  res: Response
): Promise<void> {
  const input = registerSchema.parse(req.body);

  const user = await registerUser(input);

  setAuthCookie(res, user.id);

  res.status(201).json({
    success: true,
    message: "Account created successfully",
    data: { user }
  });
}

export async function login(
  req: Request,
  res: Response
): Promise<void> {
  const input = loginSchema.parse(req.body);

  const user = await loginUser(input);

  setAuthCookie(res, user.id);

  res.status(200).json({
    success: true,
    message: "Logged in successfully",
    data: { user }
  });
}

export function logout(
  _req: Request,
  res: Response
): void {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/"
  });

  res.status(200).json({
    success: true,
    message: "Logged out successfully"
  });
}

export async function getCurrentUser(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) {
    throw new AppError("Authentication required", 401);
  }

  const user = await getUserById(req.user.id);

  res.status(200).json({
    success: true,
    message: "User retrieved successfully",
    data: { user }
  });
}
