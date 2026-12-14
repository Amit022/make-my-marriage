import type { Request, Response } from "express";
import { ObjectId, type ClientSession } from "mongodb";
import type { PlannerSession } from "../../../shared/contracts/auth.js";
import { getWeddingStore, listMemberships } from "../weddings/store.js";
import { appUrl } from "./config.js";
import { createToken, hashToken } from "./credentials.js";
import { getAuthStore, type PlannerAccount } from "./store.js";

const sessionDuration = 7 * 24 * 60 * 60 * 1000;

export function fail(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: { code, message } });
}

export function privateRequests(req: Request, res: Response, next: () => void) {
  res.setHeader("Cache-Control", "no-store");
  if (["POST", "PATCH", "PUT", "DELETE"].includes(req.method) && req.get("Origin") !== appUrl().origin) {
    fail(res, 403, "FORBIDDEN", "This request must come from the wedding planner.");
    return;
  }
  next();
}

export function cookieSettings() {
  const secure = appUrl().protocol === "https:";
  return {
    name: secure ? "__Host-planner_session" : "planner_session",
    options: { httpOnly: true, secure, sameSite: "lax" as const, path: "/" },
  };
}

export function readSessionToken(req: Request) {
  const { name } = cookieSettings();
  const prefix = `${name}=`;
  const cookie = req.headers.cookie?.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  const token = cookie?.slice(prefix.length);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}

export async function resolvePlanner(req: Request) {
  const token = readSessionToken(req);
  if (!token) return null;

  const { users, sessions } = await getAuthStore();
  const session = await sessions.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() }, revokedAt: null });
  if (!session) return null;

  return users.findOne({ _id: session.userId, status: "active", sessionVersion: session.sessionVersion });
}

export async function createSession(user: PlannerAccount, transaction?: ClientSession) {
  const { sessions } = await getAuthStore();
  const token = createToken();
  const now = new Date();
  await sessions.insertOne({
    userId: user._id,
    tokenHash: hashToken(token),
    sessionVersion: user.sessionVersion,
    createdAt: now,
    expiresAt: new Date(+now + sessionDuration),
    revokedAt: null,
  }, { session: transaction });
  return token;
}

export function setSessionCookie(res: Response, token: string) {
  const { name, options } = cookieSettings();
  res.cookie(name, token, { ...options, maxAge: sessionDuration });
}

export async function revokeSession(token: string) {
  const { sessions } = await getAuthStore();
  await sessions.updateOne({ tokenHash: hashToken(token), revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export async function sessionResponse(user: PlannerAccount): Promise<PlannerSession> {
  const memberships = await listMemberships(user._id);
  const canCreateWedding = user.accountKind === undefined || user.accountKind === "couple";
  const adminIds = memberships.filter(({ role }) => role === "admin").map(({ weddingId }) => new ObjectId(weddingId));
  const pending = canCreateWedding && adminIds.length
    ? await (await getWeddingStore()).weddings.findOne({
      _id: { $in: adminIds }, createdBy: user._id, onboardingPending: true,
    }, { projection: { _id: 1 } })
    : undefined;
  return {
    user: { id: user._id.toHexString(), email: user.emailNormalized, displayName: user.displayName },
    canCreateWedding,
    memberships,
    pendingOnboardingWeddingId: pending?._id.toHexString(),
  };
}
