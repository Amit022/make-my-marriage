import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getMongoClient } from "../../infrastructure/mongodb/client.js";
import { createToken, hashToken } from "../auth/credentials.js";
import { fail, resolvePlanner } from "../auth/session.js";
import { isDuplicateKey } from "../auth/store.js";
import { getWeddingStore } from "./store.js";

export const partnerRouter = Router();
const emailInput = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()) }).strict();
const tokenInput = z.object({ token: z.string().regex(/^[\w-]{43}$/) }).strict();

partnerRouter.post("/:weddingId/partner-invite", async (req, res) => {
  const user = await resolvePlanner(req);
  if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
  if (!ObjectId.isValid(req.params.weddingId)) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
  const weddingId = new ObjectId(req.params.weddingId);
  const { memberships, weddings } = await getWeddingStore();
  if (!await memberships.findOne({ weddingId, userId: user._id, role: "admin", status: "active" })) {
    return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
  }
  const input = emailInput.safeParse(req.body);
  if (!input.success || input.data.email === user.emailNormalized) {
    return fail(res, 400, "VALIDATION_ERROR", "Enter your partner’s email address.");
  }
  const token = createToken();
  const client = await getMongoClient();
  const created = await client.withSession((session) => session.withTransaction(async () => {
    if (await memberships.countDocuments({ weddingId, role: "admin", status: "active" }, { session }) >= 2) return false;
    const result = await weddings.updateOne({ _id: weddingId }, {
      $set: { partnerInvite: { email: input.data.email, hash: hashToken(token), expiresAt: new Date(Date.now() + 7 * 86400000) } },
    }, { session });
    return Boolean(result.matchedCount);
  }));
  if (!created) return fail(res, 409, "CONFLICT", "Your wedding already has two Couple Admins.");
  res.status(201).json({ token });
});

partnerRouter.delete("/:weddingId/partner-invite", async (req, res) => {
  const user = await resolvePlanner(req);
  if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
  if (!ObjectId.isValid(req.params.weddingId)) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
  const weddingId = new ObjectId(req.params.weddingId);
  const { memberships, weddings } = await getWeddingStore();
  if (!await memberships.findOne({ weddingId, userId: user._id, role: "admin", status: "active" })) {
    return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
  }
  await weddings.updateOne({ _id: weddingId }, { $unset: { partnerInvite: "" } });
  res.sendStatus(204);
});

partnerRouter.post("/partner-invite/accept", async (req, res) => {
  const user = await resolvePlanner(req);
  if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in with the email that received the invitation.");
  const input = tokenInput.safeParse(req.body);
  if (!input.success) return fail(res, 404, "NOT_FOUND", "This invitation is invalid or expired.");
  const { memberships, weddings } = await getWeddingStore();
  const client = await getMongoClient();
  try {
    const weddingId = await client.withSession((session) => session.withTransaction(async () => {
      const wedding = await weddings.findOneAndUpdate({
        "partnerInvite.hash": hashToken(input.data.token), "partnerInvite.email": user.emailNormalized,
        "partnerInvite.expiresAt": { $gt: new Date() },
      }, { $unset: { partnerInvite: "" } }, { session });
      if (!wedding) return null;
      await memberships.updateOne({ weddingId: wedding._id, userId: user._id }, {
        $set: { role: "admin", status: "active" }, $setOnInsert: { createdAt: new Date() },
      }, { session, upsert: true });
      return wedding._id;
    }));
    if (weddingId) { res.json({ weddingId: weddingId.toHexString() }); return; }
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
  fail(res, 404, "NOT_FOUND", "This invitation is unavailable. Check that you signed in with the invited email.");
});
