
import { z } from "zod";

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional()
});

export const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(500).nullable().optional()
}).refine(
  (data) => data.name !== undefined || data.description !== undefined,
  "At least one field must be provided"
);

export const addMemberSchema = z.object({
  email: z.string().trim().email().max(254).toLowerCase()
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(["ADMIN", "MEMBER"])
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;
export type AddMemberInput = z.infer<typeof addMemberSchema>;
