import { Router, type Request, type Response } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getDatabase, getMongoClient } from "../../infrastructure/mongodb/client.js";
import { createToken, hashToken } from "../auth/credentials.js";
import { fail, resolvePlanner } from "../auth/session.js";
import { getAuthStore, isDuplicateKey } from "../auth/store.js";
import type { OrganizerRoster } from "../../../shared/contracts/organizer.js";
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

const emailInput = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()), replace: z.boolean().default(false) }).strict();
const tokenInput = z.object({ token: z.string().regex(/^[\w-]{43}$/) }).strict();
export const organizerRouter = Router();

type Params = { weddingId: string; id?: string };
async function coupleAdmin(req: Request<Params>, res: Response) {
  const user = await resolvePlanner(req);
  if (!user) { fail(res, 401, "UNAUTHENTICATED", "Sign in to continue."); return; }
  if (!ObjectId.isValid(req.params.weddingId)) { fail(res, 404, "NOT_FOUND", "Wedding workspace not found."); return; }
  const weddingId = new ObjectId(req.params.weddingId);
  const { memberships } = await getWeddingStore();
  if (!await memberships.findOne({ weddingId, userId: user._id, role: "admin", status: "active" })) {
    fail(res, 403, "FORBIDDEN", "Only Couple Admins can manage organizers.");
    return;
  }
  return { weddingId, user, memberships };
}

organizerRouter.post("/:weddingId/organizer-invite", async (req, res) => {
  const context = await coupleAdmin(req, res);
  if (!context) return;
  const { weddingId, memberships } = context;
  const input = emailInput.safeParse(req.body);
  if (!input.success) {
    return fail(res, 400, "VALIDATION_ERROR", "Enter the organizer’s email address.");
  }
  const { users } = await getAuthStore();
  const recipient = await users.findOne({ emailNormalized: input.data.email }, { projection: { _id: 1 } });
  if (recipient && await memberships.findOne({ weddingId, userId: recipient._id, status: "active" })) {
    return fail(res, 409, "CONFLICT", "This person has already joined the wedding and has access.");
  }
  const token = createToken();
  const invites = await getInvites();
  const now = new Date();
  const recipientScope = { weddingId, email: input.data.email };
  try {
    const replacement = input.data.replace;
    const saved = await invites.updateOne({
      ...recipientScope, expiresAt: replacement ? { $gt: now } : { $lte: now },
    }, {
      $set: { hash: hashToken(token), expiresAt: new Date(now.getTime() + 7 * 86_400_000) },
    }, { upsert: !replacement });
    if (replacement && !saved.matchedCount) {
      return fail(res, 409, "CONFLICT", "This invitation is no longer pending. Close this dialog and create a new invitation if needed.");
    }
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    return fail(res, 409, "CONFLICT", "This organizer already has a pending invitation. Use Replace link in Pending invitations to create a new one.");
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


organizerRouter.patch("/:weddingId/members/couple-side", async (req, res) => {
  const context = await coupleAdmin(req, res);
  if (!context) return;
  const input = z.object({ creatorSide: z.enum(["bride", "groom"]) }).strict().safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Choose Bride or Groom.");
  const { weddings } = await getWeddingStore();
  const saved = await weddings.updateOne({ _id: context.weddingId }, { $set: input.data });
  if (!saved.matchedCount) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
  res.json(input.data);
});

organizerRouter.get("/:weddingId/members", async (req, res) => {
  const context = await coupleAdmin(req, res);
  if (!context) return;
  const { weddingId, memberships } = context;
  const [members, pending, { users }] = await Promise.all([
    memberships.find({ weddingId, status: "active", role: { $in: ["admin", "organizer"] } }).sort({ createdAt: 1 }).toArray(),
    (await getInvites()).find({ weddingId, expiresAt: { $gt: new Date() } }, { projection: { email: 1, expiresAt: 1 } }).sort({ expiresAt: 1 }).toArray(),
    getAuthStore(),
  ]);
  const people = await users.find({ _id: { $in: members.map(({ userId }) => userId) } },
    { projection: { displayName: 1, emailNormalized: 1 } }).toArray();
  const byId = new Map(people.map((person) => [person._id.toHexString(), person]));
  const { weddings } = await getWeddingStore();
  const wedding = await weddings.findOne({ _id: weddingId }, { projection: { createdBy: 1, creatorSide: 1 } });
  const roster: OrganizerRoster = {
    creatorId: wedding?.createdBy.toHexString(),
    creatorSide: wedding?.creatorSide,
    members: members.flatMap((member) => {
      const id = member.userId.toHexString();
      const person = byId.get(id);
      return person ? [{ id, name: person.displayName, email: person.emailNormalized, role: member.role, joinedAt: member.createdAt.toISOString() }] : [];
    }),
    invitations: pending.map(({ _id, email, expiresAt }) => ({ id: _id.toHexString(), email, expiresAt: expiresAt.toISOString() })),
  };
  res.json(roster);
});

organizerRouter.delete("/:weddingId/organizer-invites/:id", async (req, res) => {
  const context = await coupleAdmin(req, res);
  if (!context) return;
  if (!ObjectId.isValid(req.params.id)) return fail(res, 404, "NOT_FOUND", "Invitation not found.");
  await (await getInvites()).deleteOne({ _id: new ObjectId(req.params.id), weddingId: context.weddingId });
  res.sendStatus(204);
});

organizerRouter.delete("/:weddingId/members/:id", async (req, res) => {
  const context = await coupleAdmin(req, res);
  if (!context) return;
  if (!ObjectId.isValid(req.params.id)) return fail(res, 404, "NOT_FOUND", "Organizer not found.");
  const { memberships, weddingId } = context;
  const userId = new ObjectId(req.params.id);
  const [{ users }, invites, client] = await Promise.all([getAuthStore(), getInvites(), getMongoClient()]);
  const removed = await client.withSession((session) => session.withTransaction(async () => {
    const member = await memberships.findOne({ weddingId, userId, role: "organizer" }, { session });
    if (!member) return false;
    if (member.status === "revoked") return true;
    await memberships.updateOne({ _id: member._id }, { $set: { status: "revoked" } }, { session });
    const person = await users.findOne({ _id: userId }, { session, projection: { emailNormalized: 1 } });
    if (person) await invites.deleteOne({ weddingId, email: person.emailNormalized }, { session });
    return true;
  }));
  if (!removed) return fail(res, 404, "NOT_FOUND", "Organizer not found.");
  res.sendStatus(204);
});
