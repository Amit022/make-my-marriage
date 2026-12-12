import { isIP } from "node:net";
import { Router, type Request, type Response } from "express";
import type { z } from "zod";
import {
  forgotPasswordRequest, loginRequest, registerRequest, resetPasswordRequest,
  type PlannerSession,
} from "../../../shared/contracts/auth.js";
import { appUrl, authMailSettings } from "./config.js";
import { createToken, hashPassword, hashToken, passwordMatches } from "./credentials.js";
import { consumeRateLimit, getAuthStore, isDuplicateKey, type PlannerAccount } from "./store.js";

const day = 24 * 60 * 60 * 1000;
const sessionDuration = 7 * day;

function fail(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: { code, message } });
}

function cookieSettings() {
  const secure = appUrl().protocol === "https:";
  return {
    name: secure ? "__Host-planner_session" : "planner_session",
    options: { httpOnly: true, secure, sameSite: "lax" as const, path: "/" },
  };
}

function readSessionToken(req: Request) {
  const { name } = cookieSettings();
  const prefix = `${name}=`;
  const cookie = req.headers.cookie?.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  const token = cookie?.slice(prefix.length);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}

function sessionResponse(user: PlannerAccount): PlannerSession {
  return {
    user: { id: user._id.toHexString(), email: user.emailNormalized, displayName: user.displayName },
    memberships: [],
  };
}

async function revokeSession(token: string) {
  const { sessions } = await getAuthStore();
  await sessions.updateOne({ tokenHash: hashToken(token), revokedAt: null }, { $set: { revokedAt: new Date() } });
}

type AuthInput = { email?: string; token?: string };

function publicMutation<T extends AuthInput>(
  path: string,
  schema: z.ZodType<T>,
  accountLimit: number,
  handler: (input: T, req: Request, res: Response) => Promise<void>,
) {
  authRouter.post(path, async (req, res) => {
    const input = schema.safeParse(req.body);
    if (!input.success) {
      fail(res, 400, "VALIDATION_ERROR", "Check the fields and try again.");
      return;
    }

    // Vercel supplies this header at ingress. Direct clients use Express's address.
    const forwarded = process.env.VERCEL === "1" ? req.get("x-vercel-forwarded-for") : undefined;
    const clientIp = forwarded && isIP(forwarded) ? forwarded : req.ip ?? "unknown";
    const clientLimit = await consumeRateLimit(path + ":client", clientIp, 60);
    const accountKey = input.data.email ?? input.data.token;
    const limit = clientLimit.allowed && accountKey
      ? await consumeRateLimit(path + ":account", accountKey, accountLimit)
      : clientLimit;
    if (!limit.allowed) {
      res.setHeader("Retry-After", String(limit.retryAfter));
      fail(res, 429, "RATE_LIMITED", "Too many attempts. Try again in a few minutes.");
      return;
    }

    await handler(input.data, req, res);
  });
}

export const authRouter = Router();

authRouter.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "POST" && req.get("Origin") !== appUrl().origin) {
    fail(res, 403, "FORBIDDEN", "This request must come from the wedding planner.");
    return;
  }
  next();
});

publicMutation("/register", registerRequest, 5, async (input, _req, res) => {
  const { users } = await getAuthStore();
  const now = new Date();
  const passwordHash = await hashPassword(input.password);

  try {
    await users.updateOne(
      { emailNormalized: input.email, status: "pending" },
      {
        $set: {
          status: "active",
          displayName: input.displayName,
          passwordHash,
          emailVerifiedAt: null,
          sessionVersion: createToken(),
          updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
        $unset: { verification: "" },
      },
      { upsert: true },
    );
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    fail(res, 409, "CONFLICT", "An account already uses this email. Try signing in.");
    return;
  }

  res.status(201).json({ status: "created" });
});

publicMutation("/login", loginRequest, 12, async ({ email, password }, req, res) => {
  const { users, sessions } = await getAuthStore();
  const user = await users.findOne({ emailNormalized: email, status: "active" });
  const matches = await passwordMatches(password, user?.passwordHash);
  if (!user || !matches) {
    fail(res, 401, "UNAUTHENTICATED", "Check your email and password and try again.");
    return;
  }

  const previousToken = readSessionToken(req);
  if (previousToken) await revokeSession(previousToken);

  const token = createToken();
  const now = new Date();
  await sessions.insertOne({
    userId: user._id,
    tokenHash: hashToken(token),
    sessionVersion: user.sessionVersion,
    createdAt: now,
    expiresAt: new Date(+now + sessionDuration),
    revokedAt: null,
  });
  const { name, options } = cookieSettings();
  res.cookie(name, token, { ...options, maxAge: sessionDuration }).json(sessionResponse(user));
});

authRouter.get("/me", async (req, res) => {
  const token = readSessionToken(req);
  if (token) {
    const { users, sessions } = await getAuthStore();
    const session = await sessions.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() }, revokedAt: null });
    if (session) {
      const user = await users.findOne({ _id: session.userId, status: "active", sessionVersion: session.sessionVersion });
      if (user) {
        res.json(sessionResponse(user));
        return;
      }
    }
  }

  fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
});

authRouter.post("/logout", async (req, res) => {
  const token = readSessionToken(req);
  if (token) await revokeSession(token);
  const { name, options } = cookieSettings();
  res.clearCookie(name, options).sendStatus(204);
});

publicMutation("/password/forgot", forgotPasswordRequest, 5, async ({ email }, _req, res) => {
  if (!authMailSettings()) {
    fail(res, 503, "DEPENDENCY_UNAVAILABLE", "Account email is currently unavailable.");
    return;
  }

  const { passwordResetJobs } = await getAuthStore();
  const now = new Date();
  await passwordResetJobs.insertOne({
    email,
    availableAt: now,
    expiresAt: new Date(+now + 30 * 60 * 1000),
  });
  res.status(202).json({ status: "reset_requested" });
});

publicMutation("/password/reset", resetPasswordRequest, 8, async ({ token, newPassword }, _req, res) => {
  const { users } = await getAuthStore();
  const passwordHash = await hashPassword(newPassword);
  const now = new Date();
  const update = await users.updateOne(
    { "passwordReset.hash": hashToken(token), "passwordReset.expiresAt": { $gt: now }, status: "active", emailVerifiedAt: { $type: "date" } },
    {
      $set: { passwordHash, sessionVersion: createToken(), updatedAt: now },
      $unset: { passwordReset: "" },
    },
  );
  if (!update.modifiedCount) {
    fail(res, 400, "RESET_FAILED", "This password reset link is invalid or expired.");
    return;
  }

  const { name, options } = cookieSettings();
  res.clearCookie(name, options).json({ status: "password_updated" });
});
