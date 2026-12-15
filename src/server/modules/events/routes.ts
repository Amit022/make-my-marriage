import { Router, type Request, type RequestHandler, type Response } from "express";
import { ObjectId, type Filter } from "mongodb";
import { z } from "zod";
import { eventCueEdit, eventCueInput } from "../../../shared/contracts/event-cue.js";
import { getCueStore, serializeCue, type CueRecord } from "./cues.js";
import { eventDetailsRequest, eventStreamRequest, type EventRsvpCounts } from "../../../shared/contracts/event.js";
import { getMongoClient } from "../../infrastructure/mongodb/client.js";
import { fail, resolvePlanner } from "../auth/session.js";
import { getGuests } from "../guests/routes.js";
import { getWeddingStore } from "../weddings/store.js";
import { eventDetails, getEventStore, type WeddingEventRecord } from "./store.js";

type Params = { weddingId: string; eventId?: string; cueId?: string };
type Context = { weddingId: ObjectId; userId: ObjectId; admin: boolean };
const id = z.string().regex(/^[a-f\d]{24}$/i);
const listQuery = z.object({
  state: z.enum(["upcoming", "past", "all"]).default("all"),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: id.optional(),
  includeTotal: z.literal("true").optional(),
  includeRsvps: z.literal("true").optional(),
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

async function eventRsvpCounts(weddingId: ObjectId, eventIds: ObjectId[]) {
  const totals = new Map(eventIds.map((eventId) => [eventId.toHexString(),
    { no_response: 0, attending: 0, not_attending: 0, maybe: 0 } satisfies EventRsvpCounts]));
  if (!eventIds.length) return totals;
  const { invitations, guests } = await getGuests();
  const counts = await invitations.aggregate<{ _id: { eventId: ObjectId; response: keyof EventRsvpCounts }; count: number }>([
    { $match: { weddingId, eventId: { $in: eventIds }, invitationStatus: "invited", archivedAt: null } },
    { $lookup: { from: guests.collectionName, localField: "guestId", foreignField: "_id",
      pipeline: [{ $match: { weddingId, archivedAt: null } }, { $project: { _id: 1 } }], as: "activeGuest" } },
    { $match: { "activeGuest.0": { $exists: true } } },
    { $group: { _id: { eventId: "$eventId", response: "$response" }, count: { $sum: 1 } } },
  ]).toArray();
  for (const { _id, count } of counts) {
    const event = totals.get(_id.eventId.toHexString());
    if (event && Object.hasOwn(event, _id.response)) event[_id.response] = count;
  }
  return totals;
}

export const eventRouter = Router();

eventRouter.get("/:weddingId/events", memberRoute(async (req, res, { weddingId }) => {
  const input = listQuery.safeParse(req.query);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Check the event filters.");
  const { state, from, to, limit, cursor, includeTotal, includeRsvps } = input.data;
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
  const pageRecords = records.slice(0, limit);
  const counts = includeRsvps ? await eventRsvpCounts(weddingId, pageRecords.map(({ _id }) => _id)) : undefined;
  const page = pageRecords.map((record) => ({ ...eventDetails(record), rsvpCounts: counts?.get(record._id.toHexString()) }));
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
  const counts = await eventRsvpCounts(weddingId, [record._id]);
  res.json({ ...eventDetails(record), rsvpCounts: counts.get(record._id.toHexString()) });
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

function cueRoute(handler: (req: Request<Params & { cueId?: string }>, res: Response,
  context: Context, event: WeddingEventRecord) => Promise<void>) {
  return memberRoute(async (req, res, context) => {
    const filter = eventFilter(context.weddingId, req.params.eventId);
    const { events } = await getEventStore();
    const event = filter && await events.findOne(filter);
    if (!event) return fail(res, 404, "NOT_FOUND", "Event not found.");
    await handler(req, res, context, event);
  });
}

eventRouter.get("/:weddingId/events/:eventId/cues", cueRoute(async (_req, res, { weddingId }, event) => {
  const cues = await getCueStore();
  const records = await cues.find({ weddingId, eventId: event._id, archivedAt: null }).sort({ startsAt: 1, _id: 1 }).toArray();
  res.json({ cues: records.map(serializeCue) });
}));

eventRouter.get("/:weddingId/schedule", memberRoute(async (_req, res, { weddingId }) => {
  const { events } = await getEventStore();
  const records = await events.find({ weddingId, deletedAt: null }).project<{ _id: ObjectId; name: string; startsAt: Date; timeZone: string }>({ name: 1, startsAt: 1, timeZone: 1 }).sort({ startsAt: 1 }).toArray();
  const byId = new Map(records.map((event) => [event._id.toHexString(), event]));
  const cues = await (await getCueStore()).find({ weddingId, archivedAt: null,
    $or: [{ eventId: null }, { eventId: { $in: records.map(({ _id }) => _id) } }],
  }).sort({ startsAt: 1, _id: 1 }).toArray();
  res.json({
    events: records.map(({ _id, ...event }) => ({ id: _id.toHexString(), ...event })),
    cues: cues.map((cue) => {
      const eventId = cue.eventId?.toHexString() ?? null;
      return { ...serializeCue(cue), eventId, eventName: eventId ? byId.get(eventId)?.name : undefined, timeZone: cue.timeZone };
    }),
  });
}));

async function saveNewCue(req: Request, res: Response, { weddingId, userId }: Context,
  eventId: ObjectId | null, timeZone: string) {
  const input = eventCueInput.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", input.error.issues[0].message);
  const now = new Date();
  const cue: CueRecord = {
    ...input.data, _id: new ObjectId(), weddingId, eventId, timeZone,
    startsAt: new Date(input.data.startsAt), guestVisible: false, revision: 1, archivedAt: null,
    createdAt: now, updatedAt: now, createdBy: userId, updatedBy: userId,
  };
  await (await getCueStore()).insertOne(cue);
  res.status(201).json(serializeCue(cue));
}

eventRouter.post("/:weddingId/events/:eventId/cues", cueRoute((req, res, context, event) =>
  saveNewCue(req, res, context, event._id, event.timeZone)));

eventRouter.post("/:weddingId/schedule", memberRoute(async (req, res, context) => {
  const { weddings } = await getWeddingStore();
  const wedding = await weddings.findOne({ _id: context.weddingId });
  if (!wedding) return fail(res, 404, "NOT_FOUND", "Wedding not found.");
  await saveNewCue(req, res, context, null, wedding.timeZone);
}));

async function updateCue(req: Request<{ cueId?: string }>, res: Response, { weddingId, userId }: Context,
  eventId: ObjectId | null) {
  const cueId = id.safeParse(req.params.cueId);
  if (!cueId.success) return fail(res, 404, "NOT_FOUND", "Cue not found.");
  const input = eventCueEdit.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", input.error.issues[0].message);
  const cues = await getCueStore();
  const filter = { _id: new ObjectId(cueId.data), weddingId, eventId, archivedAt: null };
  const { expectedRevision, startsAt, ...fields } = input.data;
  const saved = await cues.findOneAndUpdate({ ...filter, revision: expectedRevision }, {
    $set: { ...fields, startsAt: new Date(startsAt), updatedAt: new Date(), updatedBy: userId },
    $inc: { revision: 1 },
  }, { returnDocument: "after" });
  if (saved) { res.json(serializeCue(saved)); return; }
  if (await cues.findOne(filter, { projection: { _id: 1 } })) {
    return fail(res, 409, "CONFLICT", "This cue changed. Reopen it and try again.");
  }
  return fail(res, 404, "NOT_FOUND", "Cue not found.");
}

eventRouter.patch("/:weddingId/events/:eventId/cues/:cueId", cueRoute((req, res, context, event) =>
  updateCue(req, res, context, event._id)));

eventRouter.patch("/:weddingId/schedule/:cueId", memberRoute((req, res, context) =>
  updateCue(req, res, context, null)));
