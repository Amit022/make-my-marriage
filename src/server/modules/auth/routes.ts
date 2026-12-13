import { isIP } from "node:net";
import { Router, type Request, type Response } from "express";
import type { z } from "zod";
import {
  forgotPasswordRequest, loginRequest, registerRequest, resetPasswordRequest, updateProfileRequest,
} from "../../../shared/contracts/auth.js";
import { authMailSettings } from "./config.js";
import { createToken, hashPassword, hashToken, passwordMatches } from "./credentials.js";
import { consumeRateLimit, getAuthStore, isDuplicateKey } from "./store.js";
import { getMongoClient } from "../../infrastructure/mongodb/client.js";
import {
  cookieSettings, createSession, fail, privateRequests, readSessionToken,
  resolvePlanner, revokeSession, sessionResponse, setSessionCookie,
} from "./session.js";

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

authRouter.use(privateRequests);

publicMutation("/register", registerRequest, 5, async (input, _req, res) => {
  const { users } = await getAuthStore();
  const client = await getMongoClient();
  const now = new Date();
  const passwordHash = await hashPassword(input.password);

  try {
    const result = await client.withSession((transaction) => transaction.withTransaction(async () => {
      const user = await users.findOneAndUpdate(
        { emailNormalized: input.email, status: "pending", accountKind: { $nin: ["guest", "organizer"] } },
        {
          $set: {
            emailNormalized: input.email,
            status: "active",
            accountKind: "couple",
            displayName: input.displayName,
            passwordHash,
            emailVerifiedAt: null,
            sessionVersion: createToken(),
            updatedAt: now,
          },
          $setOnInsert: { createdAt: now },
          $unset: { verification: "" },
        },
        { upsert: true, returnDocument: "after", session: transaction },
      );
      if (!user) throw new Error("Registration did not return an account.");
      return { user, token: await createSession(user, transaction) };
    }));
    setSessionCookie(res, result.token);
    res.status(201).json({
      user: { id: result.user._id.toHexString(), email: input.email, displayName: result.user.displayName },
      canCreateWedding: true,
      memberships: [],
    });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    fail(res, 409, "CONFLICT", "An account already uses this email. Try signing in.");
  }
});

publicMutation("/login", loginRequest, 12, async ({ email, password }, req, res) => {
  const { users } = await getAuthStore();
  const user = await users.findOne({ emailNormalized: email, status: "active" });
  const matches = await passwordMatches(password, user?.passwordHash);
  if (!user || !matches) {
    fail(res, 401, "UNAUTHENTICATED", "Check your email and password and try again.");
    return;
  }

  const response = await sessionResponse(user);
  const token = await createSession(user);
  const previousToken = readSessionToken(req);
  if (previousToken) await revokeSession(previousToken);
  setSessionCookie(res, token);
  res.json(response);
});

authRouter.get("/me", async (req, res) => {
  const user = await resolvePlanner(req);
  if (!user) {
    fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
    return;
  }
  res.json(await sessionResponse(user));
});

authRouter.patch("/me", async (req, res) => {
  const user = await resolvePlanner(req);
  if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");

  const input = updateProfileRequest.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Enter a name between 1 and 80 characters.");

  const { users } = await getAuthStore();
  const result = await users.updateOne(
    { _id: user._id, status: "active", sessionVersion: user.sessionVersion },
    { $set: { displayName: input.data.displayName, updatedAt: new Date() } },
  );
  if (!result.matchedCount) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");

  res.json({ id: user._id.toHexString(), email: user.emailNormalized, displayName: input.data.displayName });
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
