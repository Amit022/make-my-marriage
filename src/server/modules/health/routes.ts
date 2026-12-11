import { Router } from "express";
import { healthResponseSchema } from "../../../shared/contracts/health.js";

export const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  const response = healthResponseSchema.parse({
    status: "ok",
    service: "make-my-marriage-api",
  });

  res.setHeader("Cache-Control", "no-store");
  res.status(200).json(response);
});
