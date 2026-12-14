import { Router, type Request, type RequestHandler, type Response } from "express";
import { ObjectId, type Filter } from "mongodb";
import { z } from "zod";
import { eventDetailsRequest, eventStreamRequest, type EventRsvpCounts } from "../../../shared/contracts/event.js";
import { getMongoClient } from "../../infrastructure/mongodb/client.js";
import { fail, resolvePlanner } from "../auth/session.js";
import { getGuests } from "../guests/routes.js";
import { getWeddingStore } from "../weddings/store.js";
import { eventDetails, getEventStore, type WeddingEventRecord } from "./store.js";

type Params = { weddingId: string; eventId?: string };
type Context = { weddingId: ObjectId; userId: ObjectId; admin: boolean };
const id = z.string().regex(/^[a-f\d]{24}$/i);
const listQuery = z.object({
  state: z.enum(["upcoming", "past", "all"]).default("all"),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: id.optional(),
  includeTotal: z.literal("true").optional(),
});
const revision = z.object({ expectedRevision: z.number().int().nonnegative().optional() });

function memberRoute(handler: (req: Request<Params>, res: Response, ctx: Context) => Promise<void>): RequestHandler<Params> {
  return async (req, res) => {
    const user = await resolvePlanner(req);
    if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
    if (!id.safeParse(req.params.weddingId).success) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
    const weddingId = new ObjectId(req.params.weddingId);
    const { memberships } = await getWeddingStore();
    const membership = await memberships.findOne({ userId: user._id, weddingId, status: "active" });
    if (!membership) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
    if (membership.role !== "admin" && membership.role !== "organizer") {
      return fail(res, 403, "FORBIDDEN", "You do not have permission to manage events.");
    }
    await handler(req, res, { weddingId, userId: user._id, admin: membership.role === "admin" });
  };
}

function eventFilter(weddingId: ObjectId, eventId?: string) {
  return id.safeParse(eventId).success ? { _id: new ObjectId(eventId), weddingId, deletedAt: null } : null;
}

function parseDetails(body: unknown, res: Response) {
  const result = eventDetailsRequest.safeParse(body);
  if (!result.success) {
    fail(res, 400, "VALIDATION_ERROR", result.error.issues[0]?.message ?? "Check the event details and try again.");
    return;
  }
  const { startsAt, endsAt, ...details } = result.data;
  return { ...details, startsAt: new Date(startsAt), endsAt: endsAt ? new Date(endsAt) : null };
}

export const eventRouter = Router();

eventRouter.get("/:weddingId/events", memberRoute(async (req, res, { weddingId }) => {
  const input = listQuery.safeParse(req.query);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Check the event filters.");
  const { state, from, to, limit, cursor, includeTotal } = input.data;
  const { events } = await getEventStore();
  const base = { weddingId, deletedAt: null };
  const filters: Filter<WeddingEventRecord>[] = [base];
  if (from || to) filters.push({ startsAt: { ...(from && { $gte: new Date(from) }), ...(to && { $lt: new Date(to) }) } });
  if (state !== "all") {
    const now = new Date();
    const condition = state === "upcoming" ? { $gte: now } : { $lt: now };
    filters.push({ $or: [{ endsAt: condition }, { endsAt: null, startsAt: condition }] });
  }
  const countFilter = { $and: [...filters] };
  if (cursor) {
    const previous = await events.findOne({ ...base, _id: new ObjectId(cursor) }, { projection: { startsAt: 1 } });
    if (!previous) return fail(res, 400, "VALIDATION_ERROR", "Refresh the list before loading more events.");
    filters.push({ $or: [
      { startsAt: { $gt: previous.startsAt } },
      { startsAt: previous.startsAt, _id: { $gt: previous._id } },
    ] });
  }

  const [records, total] = await Promise.all([
    events.find({ $and: filters }).sort({ startsAt: 1, _id: 1 }).limit(limit + 1).toArray(),
    includeTotal ? events.countDocuments(countFilter) : undefined,
  ]);
  const page = records.slice(0, limit).map(eventDetails);
  res.json({ events: page, total, nextCursor: records.length > limit ? page.at(-1)?.id : null });
}));

eventRouter.post("/:weddingId/events", memberRoute(async (req, res, { weddingId, userId }) => {
  const details = parseDetails(req.body, res);
  if (!details) return;
  const now = new Date();
  const record = {
    ...details, _id: new ObjectId(), weddingId, revision: 1, deletedAt: null,
    createdAt: now, updatedAt: now, createdBy: userId, updatedBy: userId,
  };
  const { events } = await getEventStore();
  await events.insertOne(record);
  res.status(201).json(eventDetails(record));
}));

eventRouter.get("/:weddingId/events/:eventId", memberRoute(async (req, res, { weddingId }) => {
  const filter = eventFilter(weddingId, req.params.eventId);
  const { events } = await getEventStore();
  const record = filter && await events.findOne(filter);
  if (!record) return fail(res, 404, "NOT_FOUND", "Event not found.");
  const { invitations, guests } = await getGuests();
  const counts = await invitations.aggregate<{ _id: keyof EventRsvpCounts; count: number }>([
    { $match: { weddingId, eventId: record._id, invitationStatus: "invited", archivedAt: null } },
    { $lookup: { from: guests.collectionName, localField: "guestId", foreignField: "_id",
      pipeline: [{ $match: { weddingId, archivedAt: null } }, { $project: { _id: 1 } }], as: "activeGuest" } },
    { $match: { "activeGuest.0": { $exists: true } } },
    { $group: { _id: "$response", count: { $sum: 1 } } },
  ]).toArray();
  const rsvpCounts: EventRsvpCounts = { no_response: 0, attending: 0, not_attending: 0, maybe: 0 };
  for (const { _id, count } of counts) if (Object.hasOwn(rsvpCounts, _id)) rsvpCounts[_id] = count;
  res.json({ ...eventDetails(record), rsvpCounts });
}));

eventRouter.put("/:weddingId/events/:eventId/youtube-live", memberRoute(async (req, res, { weddingId, userId }) => {
  const filter = eventFilter(weddingId, req.params.eventId);
  if (!filter) return fail(res, 404, "NOT_FOUND", "Event not found.");
  const input = eventStreamRequest.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Enter a valid HTTPS YouTube livestream link and stream status.");
  const { events } = await getEventStore();
  const record = await events.findOneAndUpdate(filter, {
    $set: { stream: input.data, updatedBy: userId, updatedAt: new Date() }, $inc: { revision: 1 },
  }, { returnDocument: "after" });
  if (!record) return fail(res, 404, "NOT_FOUND", "Event not found.");
  res.json(eventDetails(record));
}));

eventRouter.delete("/:weddingId/events/:eventId/youtube-live", memberRoute(async (req, res, { weddingId, userId }) => {
  const filter = eventFilter(weddingId, req.params.eventId);
  if (!filter) return fail(res, 404, "NOT_FOUND", "Event not found.");
  const { events } = await getEventStore();
  const record = await events.findOneAndUpdate(filter, {
    $unset: { stream: "" }, $set: { updatedBy: userId, updatedAt: new Date() }, $inc: { revision: 1 },
  }, { returnDocument: "after" });
  if (!record) return fail(res, 404, "NOT_FOUND", "Event not found.");
  res.json(eventDetails(record));
}));

eventRouter.patch("/:weddingId/events/:eventId", memberRoute(async (req, res, { weddingId, userId }) => {
  const filter = eventFilter(weddingId, req.params.eventId);
  if (!filter) return fail(res, 404, "NOT_FOUND", "Event not found.");
  const { expectedRevision, ...body } = req.body ?? {};
  if (!revision.safeParse({ expectedRevision }).success) return fail(res, 400, "VALIDATION_ERROR", "Invalid event revision.");
  const details = parseDetails(body, res);
  if (!details) return;

  const { events } = await getEventStore();
  const revisionFilter = expectedRevision === undefined ? {} : expectedRevision === 0
    ? { $or: [{ revision: 0 }, { revision: { $exists: false } }] }
    : { revision: expectedRevision };
  const record = await events.findOneAndUpdate(
    { ...filter, ...revisionFilter },
    { $set: { ...details, updatedBy: userId, updatedAt: new Date() }, $inc: { revision: 1 } },
    { returnDocument: "after" },
  );
  if (record) {
    res.json(eventDetails(record));
    return;
  }
  if (await events.findOne(filter, { projection: { _id: 1 } })) {
    return fail(res, 409, "CONFLICT", "This event changed. Reopen it before saving your changes.");
  }
  return fail(res, 404, "NOT_FOUND", "Event not found.");
}));

eventRouter.delete("/:weddingId/events/:eventId", memberRoute(async (req, res, { admin, weddingId, userId }) => {
  if (!admin) return fail(res, 403, "FORBIDDEN", "Only a wedding admin can delete events.");
  const filter = eventFilter(weddingId, req.params.eventId);
  if (!filter) return fail(res, 404, "NOT_FOUND", "Event not found.");
  if (req.body?.confirm !== true) return fail(res, 400, "VALIDATION_ERROR", "Confirm the event deletion.");

  const { events, audit } = await getEventStore();
  const client = await getMongoClient();
  const now = new Date();
  const found = await client.withSession((session) => session.withTransaction(async () => {
    const result = await events.updateOne(filter, {
      $set: { deletedAt: now, updatedAt: now, updatedBy: userId }, $inc: { revision: 1 },
    }, { session });
    if (!result.matchedCount) return Boolean(await events.findOne({ _id: filter._id, weddingId }, { session }));
    await audit.insertOne({
      weddingId, actorType: "planner", actorUserId: userId,
      action: "event.delete", targetType: "event", targetId: filter._id, createdAt: now,
    }, { session });
    return true;
  }));
  if (!found) return fail(res, 404, "NOT_FOUND", "Event not found.");
  res.sendStatus(204);
}));
