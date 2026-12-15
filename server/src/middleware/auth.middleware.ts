
import type {
  RequestHandler
} from "express";

import jwt from "jsonwebtoken";

import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";
import { asyncHandler } from "../utils/async-handler.js";
import { getUserById } from "../modules/auth/auth.service.js";

const COOKIE_NAME = "syncspace_token";

export const requireAuth: RequestHandler = asyncHandler(
  async (req, _res, next) => {
    const token = req.cookies?.[COOKIE_NAME];

    if (!token || typeof token !== "string") {
      throw new AppError("Authentication required", 401);
    }

    let payload: jwt.JwtPayload;

    try {
      const decoded = jwt.verify(token, env.JWT_SECRET);

      if (
        typeof decoded === "string" ||
        typeof decoded.sub !== "string"
      ) {
        throw new Error("Invalid token payload");
      }

      payload = decoded;
    } catch {
      throw new AppError("Invalid or expired session", 401);
    }

    if (typeof payload.sub !== "string") {
  throw new AppError("Invalid session token", 401);
}

const user = await getUserById(payload.sub);

    req.user = {
      id: user.id,
      email: user.email
    };

    next();
  }
);
