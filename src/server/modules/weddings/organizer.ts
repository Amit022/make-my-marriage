import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getDatabase, getMongoClient } from "../../infrastructure/mongodb/client.js";
import { createToken, hashToken } from "../auth/credentials.js";
import { fail, resolvePlanner } from "../auth/session.js";
import { isDuplicateKey } from "../auth/store.js";
import { getWeddingStore } from "./store.js";

type OrganizerInvite = { weddingId: ObjectId; email: string; hash: string; expiresAt: Date };
async function initialize() {
  const invites = (await getDatabase()).collection<OrganizerInvite>("organizerInvites");
  await Promise.all([
    invites.createIndex({ weddingId: 1, email: 1 }, { unique: true }),
    invites.createIndex({ hash: 1 }, { unique: true }),
    invites.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
  return invites;
}
let store: ReturnType<typeof initialize> | undefined;
function getInvites() {
  return store ??= initialize().catch((error: unknown) => { store = undefined; throw error; });
}

const emailInput = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()) }).strict();
const tokenInput = z.object({ token: z.string().regex(/^[\w-]{43}$/) }).strict();
export const organizerRouter = Router();

organizerRouter.post("/:weddingId/organizer-invite", async (req, res) => {
  const user = await resolvePlanner(req);
  if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
  if (!ObjectId.isValid(req.params.weddingId)) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
  const weddingId = new ObjectId(req.params.weddingId);
  const { memberships } = await getWeddingStore();
  if (!await memberships.findOne({ weddingId, userId: user._id, role: "admin", status: "active" })) {
    return fail(res, 403, "FORBIDDEN", "Only Couple Admins can invite organizers.");
  }
  const input = emailInput.safeParse(req.body);
  if (!input.success || input.data.email === user.emailNormalized) {
    return fail(res, 400, "VALIDATION_ERROR", "Enter the organizer’s email address.");
  }
  const token = createToken();
  const invites = await getInvites();
  try {
    await invites.updateOne({ weddingId, email: input.data.email }, {
      $set: { hash: hashToken(token), expiresAt: new Date(Date.now() + 7 * 86_400_000) },
    }, { upsert: true });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    return fail(res, 409, "CONFLICT", "An invitation was just created. Try again to replace it.");
  }
  res.status(201).json({ token });
});

organizerRouter.post("/organizer-invite/accept", async (req, res) => {
  const user = await resolvePlanner(req);
  if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in with the invited email.");
  const input = tokenInput.safeParse(req.body);
  if (!input.success) return fail(res, 404, "NOT_FOUND", "This invitation is invalid or expired.");
  const [{ memberships, weddings }, invites, client] = await Promise.all([getWeddingStore(), getInvites(), getMongoClient()]);
  try {
    const weddingId = await client.withSession((session) => session.withTransaction(async () => {
      const invite = await invites.findOneAndDelete({
        hash: hashToken(input.data.token), email: user.emailNormalized, expiresAt: { $gt: new Date() },
      }, { session });
      if (!invite || !await weddings.findOne({ _id: invite.weddingId }, { session, projection: { _id: 1 } })) return null;
      const scope = { weddingId: invite.weddingId, userId: user._id };
      const existing = await memberships.findOne(scope, { session });
      if (existing?.role === "admin") return existing.status === "active" ? invite.weddingId : null;
      await memberships.updateOne(scope, {
        $set: { role: "organizer", status: "active" }, $setOnInsert: { createdAt: new Date() },
      }, { session, upsert: true });
      return invite.weddingId;
    }));
    if (weddingId) { res.json({ weddingId: weddingId.toHexString() }); return; }
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
  fail(res, 404, "NOT_FOUND", "This invitation is unavailable. Check that you signed in with the invited email.");
});
