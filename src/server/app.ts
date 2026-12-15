import { galleryRouter } from "./modules/gallery/routes.js";
import { join } from "node:path";
import express, { type ErrorRequestHandler, type Express } from "express";
import { MongoServerError } from "mongodb";
import { authRouter } from "./modules/auth/routes.js";
import { guestRsvpRouter } from "./modules/guests/routes.js";
import { healthRouter } from "./modules/health/routes.js";
import { weddingRouter } from "./modules/weddings/routes.js";

export function configureApp(app: Express) {
  app.disable("x-powered-by");
  app.use(express.json({ limit: "64kb" }));
  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/health", healthRouter);
  app.use("/api/v1/gallery", galleryRouter);
  app.use("/api/v1/guest/rsvp", guestRsvpRouter);
  app.use("/api/v1/weddings", weddingRouter);

  app.use("/assets", express.static(join(process.cwd(), "public", "assets")));

  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api/") || req.path.startsWith("/assets/")) {
      next();
      return;
    }

    res.setHeader("Cache-Control", "no-store");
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
    if (error?.type === "entity.parse.failed" || error?.type === "entity.too.large") {
      const tooLarge = error.type === "entity.too.large";
      res.status(tooLarge ? 413 : 400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: tooLarge ? "The request is too large." : "The request body must be valid JSON.",
        },
      });
      return;
    }

    // Avoid returning exception details, which may contain request or provider data.
    console.error(
      "Unhandled API error",
      error instanceof Error ? error.name : "unknown",
      error instanceof MongoServerError && typeof error.code === "number" ? error.code : "",
    );
    res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
      },
    });
  };

  app.use(errorHandler);
}
