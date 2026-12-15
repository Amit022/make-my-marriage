import { isIP } from "node:net";
import { Router, type RequestHandler, type Request, type Response } from "express";
import { ObjectId, type Filter } from "mongodb";
import { z } from "zod";
import {
  createGuestRequest, guestInviteDecisionRequest, guestReplyRequest, guestSignupRequest, guestResponseStatuses, rsvpLinkRequest, type GuestDirectorySummary, type GuestEvent, type GuestInviteDecision, type GuestResponseStatus, type GuestSummary,
} from "../../../shared/contracts/guest.js";
import { getDatabase, getMongoClient } from "../../infrastructure/mongodb/client.js";
import { createSession, fail, privateRequests, resolvePlanner, setSessionCookie } from "../auth/session.js";
import { authMailSettings } from "../auth/config.js";
import { createToken, hashPassword, hashToken } from "../auth/credentials.js";
import { consumeRateLimit, getAuthStore, isDuplicateKey } from "../auth/store.js";
import { deliverGuestInvite, getEmailInvites, inviteSigningKey, resendSettings } from "./email-invites.js";
import { getWeddingStore } from "../weddings/store.js";

interface GuestRecord extends Pick<GuestSummary, "displayName" | "email" | "phone"> {
  _id: ObjectId;
  weddingId: ObjectId;
  uniqueEmail?: string;
  householdId: ObjectId | null;
  groupId: ObjectId | null;
  groupName?: string | null;
  householdName?: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  createdBy: ObjectId;
  updatedBy: ObjectId;
}

interface WeddingEvent {
  _id: ObjectId;
  weddingId: ObjectId;
  name: string;
  startsAt: Date;
  endsAt?: Date | null;
  timeZone: string;
  location?: { name?: string | null };
  guestNotes?: string;
  stream?: unknown;
  deletedAt: Date | null;
}

interface EventInvitation {
  weddingId: ObjectId;
  guestId: ObjectId;
  eventId: ObjectId;
  invitationStatus: "invited" | "removed";
  response: GuestResponseStatus;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
  revision: number;
  respondedAt?: Date;
  responseSource?: "guest_link";
  updatedBy?: ObjectId;
  archivedAt: Date | null;
}

async function initializeGuests() {
  const db = await getDatabase();
  const guests = db.collection<GuestRecord>("guests");
  const events = db.collection<WeddingEvent>("events");
  const invitations = db.collection<EventInvitation>("eventInvitations");
  await Promise.all([
    guests.createIndex({ weddingId: 1, archivedAt: 1, _id: -1 }),
    guests.createIndex({ weddingId: 1, uniqueEmail: 1 }, {
      unique: true, partialFilterExpression: { archivedAt: null, uniqueEmail: { $type: "string" } },
    }),
    events.createIndex({ weddingId: 1, deletedAt: 1, startsAt: 1 }),
    invitations.createIndex({ weddingId: 1, guestId: 1, eventId: 1 }, { unique: true }),
    invitations.createIndex({ weddingId: 1, eventId: 1, invitationStatus: 1, response: 1 }),
  ]);
  return { guests, events, invitations };
}

let store: ReturnType<typeof initializeGuests> | undefined;

export function getGuests() {
  store ??= initializeGuests().catch((error: unknown) => {
    store = undefined;
    throw error;
  });
  return store;
}

function summarize(guest: GuestRecord, eventIds: string[], response?: GuestResponseStatus): GuestSummary {
  const { _id, displayName, email, phone } = guest;
  return {
    id: _id.toHexString(), displayName, email, phone, eventIds, response,
    groupName: guest.groupName ?? null, householdName: guest.householdName ?? null,
  };
}

function eventSummary(event: WeddingEvent): GuestEvent {
  return { id: event._id.toHexString(), name: event.name, startsAt: event.startsAt.toISOString(),
    timeZone: event.timeZone, location: event.location?.name ?? null };
}

type GuestParams = { weddingId: string; guestId?: string; eventId?: string };
type GuestContext = Awaited<ReturnType<typeof initializeGuests>> & { weddingId: ObjectId; weddingName: string; userId: ObjectId; plannerEmail: string };

function plannerGuestRoute(handler: (req: Request<GuestParams>, res: Response, context: GuestContext) => Promise<void>, adminOnly = false): RequestHandler<GuestParams> {
  return async (req, res) => {
    const user = await resolvePlanner(req);
    if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
    if (!ObjectId.isValid(req.params.weddingId)) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");

    const weddingId = new ObjectId(req.params.weddingId);
    const { memberships, weddings } = await getWeddingStore();
    const membership = await memberships.findOne({ weddingId, userId: user._id, status: "active" });
    if (!membership) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
    if (membership.role !== "admin" && (adminOnly || membership.role !== "organizer")) {
      return fail(res, 403, "FORBIDDEN", adminOnly ? "Only wedding admins can remove guests." : "Only wedding planners can manage guests.");
    }
    const wedding = await weddings.findOne({ _id: weddingId }, { projection: { displayName: 1 } });
    if (!wedding) {
      return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
    }

    await handler(req, res, { ...await getGuests(), weddingId, weddingName: wedding.displayName, userId: user._id, plannerEmail: user.emailNormalized });
  };
}

const objectId = z.string().refine(ObjectId.isValid);
const guestQuery = z.object({
  cursor: objectId.optional(),
  eventId: objectId.optional(),
  availableForEvent: objectId.optional(),
  search: z.string().trim().max(254).optional(),
  group: z.string().max(80).optional(),
  household: z.string().max(80).optional(),
  status: z.enum(guestResponseStatuses).optional(),
});

const selfInviteMessage = "You can’t add your own email address as a guest.";
const pageSize = 50;
export const guestRouter = Router();

guestRouter.get("/:weddingId/guests/summary", plannerGuestRoute(async (_req, res, { guests, weddingId }) => {
  const deliveries = await getEmailInvites();
  const [result] = await guests.aggregate<Omit<GuestDirectorySummary, "households"> & { householdNames: (string | null)[] }>([
    { $match: { weddingId, archivedAt: null } },
    { $lookup: { from: deliveries.collectionName, localField: "_id", foreignField: "guestId",
      pipeline: [{ $match: { weddingId, revokedAt: null } }, { $project: { decision: 1, acceptedBy: 1 } }], as: "invite" } },
    { $unwind: "$invite" },
    { $set: { decision: { $ifNull: ["$invite.decision",
      { $cond: [{ $ifNull: ["$invite.acceptedBy", false] }, "accepted", "awaiting"] }] } } },
    { $group: {
      _id: null,
      invited: { $sum: 1 },
      householdNames: { $addToSet: { $ifNull: ["$householdName", null] } },
      confirmed: { $sum: { $cond: [{ $eq: ["$decision", "accepted"] }, 1, 0] } },
      awaiting: { $sum: { $cond: [{ $eq: ["$decision", "awaiting"] }, 1, 0] } },
      declined: { $sum: { $cond: [{ $eq: ["$decision", "rejected"] }, 1, 0] } },
      maybe: { $sum: { $cond: [{ $eq: ["$decision", "maybe"] }, 1, 0] } },
    } },
  ]).toArray();
  res.json(result ? {
    invited: result.invited, households: result.householdNames.filter(Boolean).length,
    confirmed: result.confirmed, awaiting: result.awaiting, declined: result.declined, maybe: result.maybe,
  } : { invited: 0, households: 0, confirmed: 0, awaiting: 0, declined: 0, maybe: 0 });
}));

guestRouter.get("/:weddingId/guests/options", plannerGuestRoute(async (_req, res, { guests, events, weddingId }) => {
  const scope = { weddingId, archivedAt: null };
  const [groups, households, availableEvents] = await Promise.all([
    guests.distinct("groupName", { ...scope, groupName: { $type: "string" } }),
    guests.distinct("householdName", { ...scope, householdName: { $type: "string" } }),
    events.find({ weddingId, deletedAt: null }).sort({ startsAt: 1 }).toArray(),
  ]);
  res.json({
    groups: groups.filter((name) => name != null).sort((a, b) => a.localeCompare(b)),
    households: households.filter((name) => name != null).sort((a, b) => a.localeCompare(b)),
    events: availableEvents.map(eventSummary),
  });
}));

guestRouter.get("/:weddingId/guests", plannerGuestRoute(async (req, res, { guests, events, invitations, weddingId }) => {
  const input = guestQuery.safeParse(req.query);
  if (!input.success || (input.data.eventId && input.data.availableForEvent)) return fail(res, 400, "VALIDATION_ERROR", "Check the guest list filters and try again.");
  const { cursor, eventId, availableForEvent, search, group, household, status } = input.data;
  const scope = { weddingId, archivedAt: null };
  const filters: Filter<GuestRecord> = { ...scope };
  const rsvpFilter = { weddingId, invitationStatus: "invited", archivedAt: null } as const;
  const activeEvents = await events.distinct("_id", { weddingId, deletedAt: null });
  const responses = new Map<string, GuestResponseStatus>();
  let rsvpCounts: Record<GuestResponseStatus, number> | undefined;
  let total: number;

  if (eventId) {
    const selectedId = new ObjectId(eventId);
    if (!activeEvents.some((id) => id.equals(selectedId))) {
      return fail(res, 404, "NOT_FOUND", "Event not found.");
    }
    const entries = await invitations.find({ ...rsvpFilter, eventId: selectedId }).toArray();
    const activeGuestIds = await guests.distinct("_id", { ...scope, _id: { $in: entries.map((entry) => entry.guestId) } });
    const active = new Set(activeGuestIds.map((id) => id.toHexString()));
    rsvpCounts = { no_response: 0, attending: 0, not_attending: 0, maybe: 0 };
    const matchingGuestIds: ObjectId[] = [];
    for (const entry of entries) {
      const key = entry.guestId.toHexString();
      if (!active.has(key)) continue;
      rsvpCounts[entry.response]++;
      responses.set(key, entry.response);
      if (!status || status === entry.response) matchingGuestIds.push(entry.guestId);
    }
    filters._id = { $in: matchingGuestIds };
    total = active.size;
  } else {
    total = await guests.countDocuments(scope);
  }

  if (group) filters.groupName = group;
  if (household) filters.householdName = household;
  if (search) {
    const term = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filters.$or = [{ displayName: term }, { email: term }, { phone: term }];
  }

  if (availableForEvent) {
    const target = new ObjectId(availableForEvent);
    if (!activeEvents.some((id) => id.equals(target))) return fail(res, 404, "NOT_FOUND", "Event not found.");
    const assigned = await invitations.distinct("guestId", { ...rsvpFilter, eventId: target });
    filters._id = { $nin: assigned };
    total = await guests.countDocuments(filters);
  }

  const records = await guests.find(cursor ? { $and: [filters, { _id: { $lt: new ObjectId(cursor) } }] } : filters)
    .sort({ _id: -1 }).limit(pageSize + 1).toArray();

  const pageRecords = records.slice(0, pageSize);
  const assigned = await invitations.find({
    ...rsvpFilter, guestId: { $in: pageRecords.map((guest) => guest._id) }, eventId: { $in: activeEvents },
  }).toArray();
  const replies = new Map<string, NonNullable<GuestSummary["replies"]>>();
  for (const assignment of assigned) {
    const key = assignment.guestId.toHexString();
    const entries = replies.get(key) ?? [];
    entries.push({ eventId: assignment.eventId.toHexString(), response: assignment.response });
    replies.set(key, entries);
  }
  const deliveries = pageRecords.length ? await (await getEmailInvites()).find({
    weddingId, guestId: { $in: pageRecords.map((guest) => guest._id) }, revokedAt: null,
  }, { projection: { guestId: 1, status: 1, acceptedBy: 1, decision: 1 } }).toArray() : [];
  const deliveryByGuest = new Map(deliveries.map((delivery) => [delivery.guestId.toHexString(), delivery]));
  const page = pageRecords.map((guest) => {
    const id = guest._id.toHexString();
    const eventReplies = replies.get(id) ?? [];
    const delivery = deliveryByGuest.get(id);
    return {
      ...summarize(guest, eventReplies.map((reply) => reply.eventId), responses.get(id)),
      replies: eventReplies, inviteStatus: delivery?.status,
      inviteAccepted: delivery?.decision ? delivery.decision === "accepted" : Boolean(delivery?.acceptedBy),
      inviteDecision: delivery?.decision,
    };
  });
  res.json({ guests: page, total, rsvpCounts,
    nextCursor: records.length > pageSize ? page[page.length - 1].id : null });
}));

const assignmentInput = z.object({
  guestIds: z.array(objectId).max(100),
  removeGuestIds: z.array(objectId).max(100).default([]),
  confirmRespondedRemoval: z.boolean().default(false),
}).strict().refine(({ guestIds, removeGuestIds }) => {
  const removed = new Set(removeGuestIds.map((id) => id.toLowerCase()));
  return guestIds.length + removeGuestIds.length > 0 && !guestIds.some((id) => removed.has(id.toLowerCase()));
});

guestRouter.post("/:weddingId/events/:eventId/guests", plannerGuestRoute(async (req, res, { events, guests, invitations, weddingId, userId }) => {
  const eventParam = objectId.safeParse(req.params.eventId);
  const input = assignmentInput.safeParse(req.body);
  if (!eventParam.success || !input.success) return fail(res, 400, "VALIDATION_ERROR", "Choose valid guests and an event.");
  const eventId = new ObjectId(eventParam.data);
  const guestIds = [...new Set(input.data.guestIds.map((id) => id.toLowerCase()))].map((id) => new ObjectId(id));
  const removeIds = [...new Set(input.data.removeGuestIds.map((id) => id.toLowerCase()))].map((id) => new ObjectId(id));
  const allIds = [...guestIds, ...removeIds];
  const client = await getMongoClient();
  const assign = () => client.withSession((session) => session.withTransaction(async () => {
    if (!await events.findOne({ _id: eventId, weddingId, deletedAt: null }, { session, projection: { _id: 1 } })) return null;
    if (await guests.countDocuments({ _id: { $in: allIds }, weddingId, archivedAt: null }, { session }) !== allIds.length) return null;
    const remove = { weddingId, eventId, guestId: { $in: removeIds }, invitationStatus: "invited" as const, archivedAt: null };
    if (removeIds.length && !input.data.confirmRespondedRemoval
      && await invitations.findOne({ ...remove, response: { $ne: "no_response" } }, { session, projection: { _id: 1 } })) return "confirm" as const;
    let added = 0;
    const now = new Date();
    for (const guestId of guestIds) {
      const result = await invitations.updateOne({ weddingId, eventId, guestId }, {
        $setOnInsert: { invitationStatus: "invited", response: "no_response", createdBy: userId,
          createdAt: now, updatedAt: now, revision: 1, archivedAt: null },
      }, { upsert: true, session });
      added += result.upsertedCount;
      if (!result.upsertedCount) {
        const restored = await invitations.updateOne({ weddingId, eventId, guestId, invitationStatus: "removed" }, {
          $set: { invitationStatus: "invited", archivedAt: null, updatedAt: now }, $inc: { revision: 1 },
        }, { session });
        added += restored.modifiedCount;
      }
    }
    const removed = removeIds.length ? (await invitations.updateMany(remove, {
      $set: { invitationStatus: "removed", archivedAt: now, updatedAt: now }, $inc: { revision: 1 },
    }, { session })).modifiedCount : 0;
    return { added, removed };
  }));
  let added;
  try { added = await assign(); }
  catch (error) {
    if (!isDuplicateKey(error)) throw error;
    added = await assign();
  }
  if (added === null) return fail(res, 404, "NOT_FOUND", "Choose active guests and an event from this wedding.");
  if (added === "confirm") return fail(res, 409, "CONFLICT", "One or more guests already replied. Confirm removal to continue.");
  res.json(added);
}));

guestRouter.post("/:weddingId/guests", plannerGuestRoute(async (req, res, { guests, events, invitations, weddingId, weddingName, userId, plannerEmail }) => {
  const input = createGuestRequest.safeParse(req.body);
  if (!input.success) {
    const message = input.error.issues.some(({ path }) => path[0] === "groupName")
      ? "Choose Bride’s side or Groom’s side."
      : "Check the guest details and try again.";
    return fail(res, 400, "VALIDATION_ERROR", message);
  }

  const { email, sendInvite } = input.data;
  if (email === plannerEmail) return fail(res, 400, "VALIDATION_ERROR", selfInviteMessage);
  const duplicate = () => fail(res, 409, "CONFLICT", "A guest with this email is already on this wedding’s guest list.");
  if (await guests.findOne({ weddingId, archivedAt: null, email }, { projection: { _id: 1 } })) {
    return duplicate();
  }

  const resend = resendSettings();
  const key = inviteSigningKey();
  if (sendInvite && ((!resend && !authMailSettings()) || !key)) {
    return fail(res, 503, "DEPENDENCY_UNAVAILABLE", "Invitation email is currently unavailable.");
  }

  const ids = [...new Set(input.data.eventIds.map((id) => id.toLowerCase()))].map((id) => new ObjectId(id));
  const now = new Date();
  const record: GuestRecord = {
    _id: new ObjectId(), weddingId, displayName: input.data.displayName,
    email, uniqueEmail: email, phone: input.data.phone ?? null,
    groupId: null, householdId: null,
    groupName: input.data.groupName, householdName: input.data.householdName || null,
    archivedAt: null, createdAt: now, updatedAt: now, createdBy: userId, updatedBy: userId,
  };

  try {
    if (ids.length || sendInvite) {
      const client = await getMongoClient();
      const emailInvites = sendInvite ? await getEmailInvites() : undefined;
      if (emailInvites && !await allowInvitationEmail(weddingId, res)) return;
      const saved = await client.withSession((session) => session.withTransaction(async () => {
        if (ids.length) {
          const count = await events.countDocuments({ _id: { $in: ids }, weddingId, deletedAt: null }, { session });
          if (count !== ids.length) return false;
        }
        await guests.insertOne(record, { session });
        if (ids.length) {
          await invitations.insertMany(ids.map((eventId) => ({
            weddingId, eventId, guestId: record._id, invitationStatus: "invited", response: "no_response",
            createdBy: userId, createdAt: now, updatedAt: now, revision: 1, archivedAt: null,
          })), { session });
        }
        if (emailInvites) {
          await emailInvites.insertOne({
            _id: new ObjectId(), weddingId, guestId: record._id, status: "queued", availableAt: now, requiresAccount: true,
          }, { session });
        }
        return true;
      }));
      if (!saved) return fail(res, 400, "VALIDATION_ERROR", "Choose events from this wedding.");
    } else {
      await guests.insertOne(record);
    }
  } catch (error) {
    if (isDuplicateKey(error)) return duplicate();
    throw error;
  }

  const summary = summarize(record, ids.map((id) => id.toHexString()));
  if (sendInvite) {
    summary.inviteStatus = resend && key
      ? await deliverGuestInvite(resend, key, weddingId, record._id, { email, displayName: record.displayName }, weddingName)
        .catch(() => {
          console.error("Could not update guest invitation delivery.");
          return "queued" as const;
        })
      : "queued";
  }
  res.status(201).json(summary);
}));

guestRouter.delete("/:weddingId/guests/:guestId", plannerGuestRoute(async (req, res, { guests, invitations, weddingId, userId }) => {
  if (!req.params.guestId || !ObjectId.isValid(req.params.guestId)) {
    return fail(res, 404, "NOT_FOUND", "Guest not found.");
  }

  const guestId = new ObjectId(req.params.guestId);
  const emailInvites = await getEmailInvites();
  const client = await getMongoClient();
  const now = new Date();
  const found = await client.withSession((session) => session.withTransaction(async () => {
    const scope = { _id: guestId, weddingId };
    const archived = await guests.updateOne(
      { ...scope, archivedAt: null },
      { $set: { archivedAt: now, updatedAt: now, updatedBy: userId } },
      { session },
    );
    if (!archived.matchedCount) return Boolean(await guests.findOne(scope, { session }));

    await invitations.updateMany(
      { weddingId, guestId, archivedAt: null },
      { $set: { archivedAt: now, updatedAt: now, updatedBy: userId }, $inc: { revision: 1 } },
      { session },
    );
    await emailInvites.updateOne(
      { weddingId, guestId, revokedAt: null },
      { $set: { revokedAt: now }, $unset: { tokenHash: "" } },
      { session },
    );
    return true;
  }));

  if (!found) return fail(res, 404, "NOT_FOUND", "Guest not found.");
  res.sendStatus(204);
}, true));

async function allowInvitationEmail(weddingId: ObjectId, res: Response) {
  const limit = await consumeRateLimit("guest-email:wedding", weddingId.toHexString(), 100);
  if (!limit.allowed) {
    res.setHeader("Retry-After", String(limit.retryAfter));
    fail(res, 429, "RATE_LIMITED", "Too many invitations. Try again in a few minutes.");
  }
  return limit.allowed;
}

guestRouter.post("/:weddingId/guests/:guestId/send-invite", plannerGuestRoute(async (req, res, { guests, weddingId, weddingName, plannerEmail }) => {
  const id = req.params.guestId;
  if (typeof id !== "string" || !ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Guest not found.");
  const guestId = new ObjectId(id);
  const guest = await guests.findOne({ _id: guestId, weddingId, archivedAt: null });
  if (!guest) return fail(res, 404, "NOT_FOUND", "Guest not found.");
  if (!guest.email) return fail(res, 400, "VALIDATION_ERROR", "Add an email address for this guest first.");
  if (guest.email.trim().toLowerCase() === plannerEmail) return fail(res, 400, "VALIDATION_ERROR", selfInviteMessage);

  const resend = resendSettings();
  const key = inviteSigningKey();
  if ((!resend && !authMailSettings()) || !key) {
    return fail(res, 503, "DEPENDENCY_UNAVAILABLE", "Invitation email is currently unavailable.");
  }

  const emailInvites = await getEmailInvites();
  const previous = await emailInvites.findOne({ weddingId, guestId });
  if (previous?.status === "queued" && !resend) {
    res.status(202).json({ status: "queued" });
    return;
  }

  if (!await allowInvitationEmail(weddingId, res)) return;

  if (previous?.status !== "queued") {
    try {
      await emailInvites.updateOne(
        { weddingId, guestId, revokedAt: null, status: previous?.status ?? { $ne: "queued" } },
        { $set: { status: "queued", availableAt: new Date() }, $setOnInsert: { requiresAccount: true } },
        { upsert: !previous },
      );
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }
  }
  const status = resend
    ? await deliverGuestInvite(resend, key, weddingId, guestId, { email: guest.email, displayName: guest.displayName }, weddingName)
    : "queued";
  res.status(status === "queued" ? 202 : 200).json({ status });
}));

export const guestRsvpRouter = Router();
guestRsvpRouter.use(privateRequests);
guestRsvpRouter.use(async (req, res, next) => {
  const forwarded = process.env.VERCEL === "1" ? req.get("x-vercel-forwarded-for") : undefined;
  const client = forwarded && isIP(forwarded) ? forwarded : req.ip ?? "unknown";
  const limit = await consumeRateLimit("guest-rsvp:client", client, 300);
  if (!limit.allowed) {
    res.setHeader("Retry-After", String(limit.retryAfter));
    return fail(res, 429, "RATE_LIMITED", "Too many requests. Try again in a few minutes.");
  }
  next();
});

export async function readRsvpGrant(token: string, res: Response) {
  const limit = await consumeRateLimit("guest-rsvp:link", token, 90);
  if (!limit.allowed) {
    res.setHeader("Retry-After", String(limit.retryAfter));
    fail(res, 429, "RATE_LIMITED", "Too many requests. Try again in a few minutes.");
    return;
  }

  const grant = await (await getEmailInvites()).findOne({ tokenHash: hashToken(token), revokedAt: null, expiresAt: { $gt: new Date() } });
  if (grant) {
    const { guests } = await getGuests();
    const guest = await guests.findOne({ _id: grant.guestId, weddingId: grant.weddingId, archivedAt: null });
    if (guest) return { grant, guest };
  }
  fail(res, 404, "NOT_FOUND", "This invitation link is invalid or has expired.");
}

guestRsvpRouter.post("/register", async (req, res) => {
  const input = guestSignupRequest.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Enter a password to continue.");
  const access = await readRsvpGrant(input.data.token, res);
  if (!access) return;
  const email = access.guest.email;
  if (!access.grant.requiresAccount || !email) return fail(res, 403, "FORBIDDEN", "This invitation cannot create an account.");

  const { users } = await getAuthStore();
  const existing = await users.findOne({ emailNormalized: email });
  if (existing) return fail(res, 409, "CONFLICT", "An account already exists. Reopen the invitation to sign in.");
  const client = await getMongoClient();
  const now = new Date();
  const account = {
    _id: new ObjectId(), emailNormalized: email, displayName: access.guest.displayName,
    passwordHash: await hashPassword(input.data.password), accountKind: "guest" as const,
    status: "active" as const, emailVerifiedAt: now, sessionVersion: createToken(), createdAt: now, updatedAt: now,
  };
  try {
    const token = await client.withSession((session) => session.withTransaction(async () => {
      await users.insertOne(account, { session });
      return createSession(account, session);
    }));
    setSessionCookie(res, token);
    res.sendStatus(204);
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    fail(res, 409, "CONFLICT", "An account already exists. Reopen the invitation to sign in.");
  }
});

async function respondToInvitation(req: Request, res: Response, token: string, decision: GuestInviteDecision) {
  const access = await readRsvpGrant(token, res);
  if (!access) return;
  const user = await resolvePlanner(req);
  if (!access.grant.requiresAccount || !user || user.emailNormalized !== access.guest.email) {
    return fail(res, 403, "FORBIDDEN", "Sign in with the invited email address to respond.");
  }
  const now = new Date();
  const result = await (await getEmailInvites()).updateOne({
    _id: access.grant._id, revokedAt: null, expiresAt: { $gt: now },
    $or: [{ acceptedBy: { $exists: false } }, { acceptedBy: user._id }],
  }, { $set: {
    decision,
    decisionAt: now,
    ...(decision === "accepted" ? { acceptedBy: user._id, acceptedAt: access.grant.acceptedAt ?? now } : {}),
  } });
  if (!result.matchedCount) return fail(res, 404, "NOT_FOUND", "This invitation is unavailable.");
  res.sendStatus(204);
}

guestRsvpRouter.post("/accept", async (req, res) => {
  const input = rsvpLinkRequest.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "This invitation link is incomplete.");
  await respondToInvitation(req, res, input.data.token, "accepted");
});

guestRsvpRouter.post("/respond", async (req, res) => {
  const input = guestInviteDecisionRequest.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Choose Accept, Maybe, or Reject.");
  await respondToInvitation(req, res, input.data.token, input.data.decision);
});

guestRsvpRouter.post("/read", async (req, res) => {
  const input = rsvpLinkRequest.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "This invitation link is incomplete.");
  const access = await readRsvpGrant(input.data.token, res);
  if (!access) return;

  const { guest, grant } = access;
  const { weddings } = await getWeddingStore();
  const wedding = await weddings.findOne({ _id: grant.weddingId }, {
    projection: { displayName: 1, brideName: 1, groomName: 1, weddingDate: 1, primaryLocation: 1 },
  });
  if (!wedding) return fail(res, 404, "NOT_FOUND", "This wedding invitation is unavailable.");
  const invitation = {
    brideName: wedding.brideName, groomName: wedding.groomName,
    weddingDate: wedding.weddingDate, primaryLocation: wedding.primaryLocation,
  };
  if (grant.requiresAccount) {
    if (!guest.email) return fail(res, 404, "NOT_FOUND", "This invitation is unavailable.");
    const user = await resolvePlanner(req);
    const email = guest.email;
    if (user?.emailNormalized !== email) {
      const { users } = await getAuthStore();
      const existing = await users.findOne({ emailNormalized: email }, { projection: { _id: 1 } });
      res.json({ next: existing ? "sign-in" : "sign-up", email, guestName: guest.displayName });
      return;
    }
    if (!grant.acceptedBy?.equals(user._id) || (grant.decision && grant.decision !== "accepted")) {
      res.json({ next: "accept", email, guestName: guest.displayName, decision: grant.decision, invitation });
      return;
    }
  }

  const { events, invitations } = await getGuests();
  const assigned = await invitations.find({
    weddingId: grant.weddingId, guestId: grant.guestId, archivedAt: null, invitationStatus: "invited",
  }).toArray();
  const byEvent = new Map(assigned.map(({ eventId, response }) => [eventId.toHexString(), response]));
  const invitedEvents = await events.find({
    weddingId: grant.weddingId, _id: { $in: assigned.map(({ eventId }) => eventId) }, deletedAt: null,
  }).sort({ startsAt: 1 }).toArray();
  res.json({ weddingName: wedding.displayName, guestName: guest.displayName,
    canChangeInvitationResponse: Boolean(grant.requiresAccount),
    ...(grant.requiresAccount ? { invitation } : {}),
    events: invitedEvents.map((event) => ({
    ...eventSummary(event), endsAt: event.endsAt?.toISOString() ?? null, guestNotes: event.guestNotes,
    response: byEvent.get(event._id.toHexString()) ?? "no_response",
  })) });
});

guestRsvpRouter.post("/reply", async (req, res) => {
  const input = guestReplyRequest.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Choose whether you’re attending.");
  const access = await readRsvpGrant(input.data.token, res);
  if (!access) return;

  const { grant, guest } = access;
  if (grant.requiresAccount) {
    const user = await resolvePlanner(req);
    if (!user || user.emailNormalized !== guest.email || !grant.acceptedBy?.equals(user._id)
      || (grant.decision && grant.decision !== "accepted")) {
      return fail(res, 403, "FORBIDDEN", "Accept this invitation before replying.");
    }
  }
  const { events, invitations } = await getGuests();
  const eventId = new ObjectId(input.data.eventId);
  if (!await events.findOne({ _id: eventId, weddingId: grant.weddingId, deletedAt: null })) {
    return fail(res, 404, "NOT_FOUND", "This event isn’t available on your invitation.");
  }
  const now = new Date();
  const updated = await invitations.updateOne(
    { weddingId: grant.weddingId, guestId: grant.guestId, eventId, archivedAt: null, invitationStatus: "invited" },
    { $set: { response: input.data.response, updatedAt: now, respondedAt: now, responseSource: "guest_link" }, $inc: { revision: 1 } },
  );
  if (!updated.matchedCount) return fail(res, 404, "NOT_FOUND", "This event isn’t available on your invitation.");
  res.json({ response: input.data.response });
});
