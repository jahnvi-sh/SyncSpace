
import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import * as projectController from "./project.controller.js";

const router = Router();

router.use(requireAuth);

// Workspace-scoped project routes
router.post(
  "/workspaces/:workspaceId/projects",
  asyncHandler(projectController.create)
);

router.get(
  "/workspaces/:workspaceId/projects",
  asyncHandler(projectController.list)
);

// Individual project routes
router.get(
  "/projects/:id",
  asyncHandler(projectController.getById)
);

router.patch(
  "/projects/:id",
  asyncHandler(projectController.update)
);

router.delete(
  "/projects/:id",
  asyncHandler(projectController.remove)
);

export default router;
