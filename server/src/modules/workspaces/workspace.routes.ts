
import { Router, type RequestHandler } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";
import * as controller from "./workspace.controller.js";
import {
  createWorkspaceSchema,
  updateWorkspaceSchema,
  addMemberSchema,
  updateMemberRoleSchema
} from "./workspace.schemas.js";

const router = Router();

function validateBody(schema: { parse: (data: unknown) => unknown }): RequestHandler {
  return (req, _res, next) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (error) {
      next(error);
    }
  };
}

router.use(requireAuth);

router.post("/", validateBody(createWorkspaceSchema), asyncHandler(controller.create));
router.get("/", asyncHandler(controller.list));
router.get("/:id", asyncHandler(controller.getById));
router.patch("/:id", validateBody(updateWorkspaceSchema), asyncHandler(controller.update));
router.delete("/:id", asyncHandler(controller.remove));

router.post("/:id/members", validateBody(addMemberSchema), asyncHandler(controller.addMember));
router.patch(
  "/:id/members/:memberId",
  validateBody(updateMemberRoleSchema),
  asyncHandler(controller.changeMemberRole)
);
router.delete("/:id/members/:memberId", asyncHandler(controller.removeMember));

export default router;
