
import { Router } from "express";

import {
  register,
  login,
  logout,
  getCurrentUser
} from "./auth.controller.js";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";

const router = Router();

router.post("/register", asyncHandler(register));

router.post("/login", asyncHandler(login));

router.post("/logout", requireAuth, logout);

router.get("/me", requireAuth, asyncHandler(getCurrentUser));

export default router;
