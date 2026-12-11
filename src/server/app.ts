import { join } from "node:path";
import express, { type ErrorRequestHandler } from "express";
import { healthRouter } from "./modules/health/routes.js";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.use(express.json({ limit: "64kb" }));
  app.use("/api/v1/health", healthRouter);

  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api/")) {
      next();
      return;
    }

    res.sendFile(join(process.cwd(), "public", "index.html"), (error) => {
      if (error) next(error);
    });
  });

  app.use((req, res) => {
    res.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: "The requested route was not found.",
      },
    });
  });

  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    // Avoid returning exception details, which may contain request or provider data.
    console.error("Unhandled API error", error instanceof Error ? error.name : "unknown");
    res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
      },
    });
  };

  app.use(errorHandler);

  return app;
}
