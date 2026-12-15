
import { Router } from "express";
import { prisma } from "../config/database.js";
import { asyncHandler } from "../utils/async-handler.js";

const router = Router();

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      success: true,
      message: "SyncSpace API is healthy",
      data: {
        server: "connected",
        database: "connected"
      }
    });
  })
);

export default router;
