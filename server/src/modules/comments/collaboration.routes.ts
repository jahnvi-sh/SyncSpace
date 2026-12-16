
import { Router } from "express";

import { requireAuth } from "../../middleware/auth.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";

import * as collaborationController from "./collaboration.controller.js";

const router = Router();

router.use(requireAuth);

// Task comments
router.post(
  "/tasks/:taskId/comments",
  asyncHandler(collaborationController.createComment)
);

router.get(
  "/tasks/:taskId/comments",
  asyncHandler(collaborationController.getTaskComments)
);

router.patch(
  "/comments/:id",
  asyncHandler(collaborationController.updateComment)
);

router.delete(
  "/comments/:id",
  asyncHandler(collaborationController.deleteComment)
);

// Notifications
router.get(
  "/notifications",
  asyncHandler(collaborationController.getNotifications)
);

router.get(
  "/notifications/unread-count",
  asyncHandler(collaborationController.getUnreadCount)
);

router.patch(
  "/notifications/read-all",
  asyncHandler(collaborationController.markAllNotificationsRead)
);

router.patch(
  "/notifications/:id/read",
  asyncHandler(collaborationController.markNotificationRead)
);

// Workspace activity
router.get(
  "/workspaces/:workspaceId/activity",
  asyncHandler(collaborationController.getWorkspaceActivity)
);

export default router;
