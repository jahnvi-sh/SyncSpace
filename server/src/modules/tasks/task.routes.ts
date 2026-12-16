
import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";

import * as taskController from "./task.controller.js";

const router = Router();

router.use(requireAuth);

router.post(
  "/projects/:projectId/tasks",
  asyncHandler(taskController.create)
);

router.get(
  "/projects/:projectId/tasks",
  asyncHandler(taskController.list)
);

router.get(
  "/tasks/:id",
  asyncHandler(taskController.getById)
);

router.patch(
  "/tasks/:id",
  asyncHandler(taskController.update)
);

router.patch(
  "/tasks/:id/move",
  asyncHandler(taskController.move)
);

router.delete(
  "/tasks/:id",
  asyncHandler(taskController.remove)
);

export default router;
