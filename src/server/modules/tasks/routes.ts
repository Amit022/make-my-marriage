import { Router, type Request, type RequestHandler, type Response } from "express";
import { ObjectId, type Filter } from "mongodb";
import { z } from "zod";
import { taskId, taskInput, taskStatus, taskToday, type TaskInput, type WeddingTask } from "../../../shared/contracts/task.js";
import { getDatabase } from "../../infrastructure/mongodb/client.js";
import { fail, resolvePlanner } from "../auth/session.js";
import { getAuthStore } from "../auth/store.js";
import { getEventStore } from "../events/store.js";
import { getWeddingStore } from "../weddings/store.js";

type Record = Omit<TaskInput, "assigneeId" | "eventId" | "dueDate"> & {
  _id: ObjectId; weddingId: ObjectId; assigneeId: ObjectId | null; eventId: ObjectId | null;
  dueAt: Date | null; completedAt: Date | null; archivedAt: Date | null; revision: number;
  createdAt: Date; updatedAt: Date; createdBy: ObjectId; updatedBy: ObjectId;
};
async function initialize() {
  const collection = (await getDatabase()).collection<Record>("tasks");
  await Promise.all([
    collection.createIndex({ weddingId: 1, archivedAt: 1, _id: -1 }),
    collection.createIndex({ weddingId: 1, archivedAt: 1, status: 1, dueAt: 1 }),
  ]);
  return collection;
}
let store: ReturnType<typeof initialize> | undefined;
const plannerRoles = ["admin", "organizer"] as const;
type Params = { weddingId: string; taskId?: string };
type Context = { weddingId: ObjectId; userId: ObjectId; timeZone: string; tasks: Awaited<ReturnType<typeof initialize>> };
function plannerRoute(handler: (req: Request<Params>, res: Response, context: Context) => Promise<void>): RequestHandler<Params> {
  return async (req, res) => {
    const user = await resolvePlanner(req);
    if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
    if (!taskId.safeParse(req.params.weddingId).success) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
    const weddingId = new ObjectId(req.params.weddingId);
    const { memberships, weddings } = await getWeddingStore();
    const membership = await memberships.findOne({ weddingId, userId: user._id, status: "active", role: { $in: [...plannerRoles] } });
    if (!membership) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
    const wedding = await weddings.findOne({ _id: weddingId }, { projection: { timeZone: 1 } });
    if (!wedding) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
    store ??= initialize().catch((error: unknown) => { store = undefined; throw error; });
    await handler(req, res, { weddingId, userId: user._id, timeZone: wedding.timeZone, tasks: await store });
  };
}

function serialize(task: Record): WeddingTask {
  const { _id, title, description, assigneeId, eventId, dueAt, status, revision } = task;
  return { id: _id.toHexString(), title, description, assigneeId: assigneeId?.toHexString() ?? null,
    eventId: eventId?.toHexString() ?? null, dueDate: dueAt?.toISOString().slice(0, 10) ?? null, status, revision };
}

const listQuery = z.object({
  status: taskStatus.optional(), assigneeId: z.union([taskId, z.literal("unassigned")]).optional(),
  eventId: z.union([taskId, z.literal("wedding-wide")]).optional(), search: z.string().trim().max(160).optional(), due: z.enum(["overdue", "week", "none"]).optional(),
  cursor: taskId.optional(),
});
const updateInput = taskInput.partial().extend({ expectedRevision: z.number().int().positive() });
export const taskRouter = Router();

taskRouter.get("/:weddingId/tasks/options", plannerRoute(async (_req, res, { weddingId }) => {
  const [{ memberships }, { users }, { events }] = await Promise.all([getWeddingStore(), getAuthStore(), getEventStore()]);
  const [members, activeEvents] = await Promise.all([
    memberships.find({ weddingId, status: "active", role: { $in: [...plannerRoles] } }).toArray(),
    events.find({ weddingId, deletedAt: null }).project<{ _id: ObjectId; name: string }>({ name: 1 }).sort({ startsAt: 1 }).toArray(),
  ]);
  const owners = await users.find({ _id: { $in: members.map(({ userId }) => userId) }, status: "active" })
    .project<{ _id: ObjectId; displayName: string }>({ displayName: 1 }).sort({ displayName: 1 }).toArray();
  res.json({ owners: owners.map(({ _id, displayName }) => ({ id: _id.toHexString(), name: displayName })),
    events: activeEvents.map(({ _id, name }) => ({ id: _id.toHexString(), name })) });
}));

taskRouter.get("/:weddingId/tasks/due-next", plannerRoute(async (req, res, { weddingId, tasks }) => {
  const event = taskId.optional().safeParse(req.query.eventId);
  if (!event.success) return fail(res, 400, "VALIDATION_ERROR", "Choose a valid event.");
  const open = { weddingId, archivedAt: null, status: { $ne: "done" as const },
    ...(event.data && { eventId: new ObjectId(event.data) }) };
  const [dated, total] = await Promise.all([
    tasks.find({ ...open, dueAt: { $type: "date" } }).sort({ dueAt: 1, _id: 1 }).limit(4).toArray(),
    tasks.countDocuments(open),
  ]);
  const undated = dated.length < 4
    ? await tasks.find({ ...open, dueAt: null }).sort({ _id: -1 }).limit(4 - dated.length).toArray()
    : [];
  res.json({ tasks: [...dated, ...undated].map(serialize), total });
}));

taskRouter.get("/:weddingId/tasks/summary", plannerRoute(async (_req, res, { weddingId, timeZone, tasks }) => {
  const base = { weddingId, archivedAt: null };
  const late = { ...base, status: { $ne: "done" as const }, dueAt: { $lt: new Date(taskToday(timeZone)) } };
  const [total, done, overdue, nextOverdue] = await Promise.all([
    tasks.countDocuments(base),
    tasks.countDocuments({ ...base, status: "done" }),
    tasks.countDocuments(late),
    tasks.findOne(late, { sort: { dueAt: 1, _id: 1 } }),
  ]);
  res.json({ total, done, overdue, nextOverdue: nextOverdue ? serialize(nextOverdue) : null });
}));

taskRouter.get("/:weddingId/tasks", plannerRoute(async (req, res, { weddingId, timeZone, tasks }) => {
  const parsed = listQuery.safeParse(req.query);
  if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", "Check the task filters.");
  const { status, assigneeId, eventId, search, due, cursor } = parsed.data;
  const today = new Date(taskToday(timeZone));
  const week = new Date(today.getTime() + 7 * 86_400_000);
  const base = { weddingId, archivedAt: null };
  const filters: Filter<Record> = {
    ...base, ...(status && { status }),
    ...(assigneeId && { assigneeId: assigneeId === "unassigned" ? null : new ObjectId(assigneeId) }),
    ...(eventId && { eventId: eventId === "wedding-wide" ? null : new ObjectId(eventId) }),
    ...(search && { title: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }),
    ...(due === "none" && { dueAt: null }),
    ...(due === "week" && { dueAt: { $gte: today, $lt: week } }),
  };
  const overdue = { status: { $ne: "done" as const }, dueAt: { $lt: today } };
  const filtered = due === "overdue" ? { $and: [filters, overdue] } : filters;
  const [records, total, late, any] = await Promise.all([
    tasks.find(cursor ? { $and: [filtered, { _id: { $lt: new ObjectId(cursor) } }] } : filtered)
      .sort({ _id: -1 }).limit(51).toArray(),
    tasks.countDocuments(filtered),
    tasks.countDocuments({ $and: [filtered, overdue] }),
    tasks.findOne(base, { projection: { _id: 1 } }),
  ]);
  res.json({ tasks: records.slice(0, 50).map(serialize), total, overdue: late, hasTasks: Boolean(any),
    nextCursor: records.length > 50 ? records[49]._id.toHexString() : null });
}));

async function references(input: Partial<TaskInput>, weddingId: ObjectId) {
  const assigneeId = input.assigneeId ? new ObjectId(input.assigneeId) : null;
  const eventId = input.eventId ? new ObjectId(input.eventId) : null;
  if (assigneeId) {
    const [{ memberships }, { users }] = await Promise.all([getWeddingStore(), getAuthStore()]);
    const [member, user] = await Promise.all([
      memberships.findOne({ weddingId, userId: assigneeId, status: "active", role: { $in: [...plannerRoles] } }),
      users.findOne({ _id: assigneeId, status: "active" }, { projection: { _id: 1 } }),
    ]);
    if (!member || !user) return;
  }
  if (eventId) {
    const { events } = await getEventStore();
    if (!await events.findOne({ _id: eventId, weddingId, deletedAt: null }, { projection: { _id: 1 } })) return;
  }
  return { assigneeId, eventId };
}

taskRouter.post("/:weddingId/tasks", plannerRoute(async (req, res, { weddingId, userId, tasks }) => {
  const parsed = taskInput.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", "Check the task details.");
  const { dueDate, status, title, description } = parsed.data;
  const refs = await references(parsed.data, weddingId);
  if (!refs) return fail(res, 400, "VALIDATION_ERROR", "Choose an active owner and event from this wedding.");
  const now = new Date();
  const task: Record = { ...refs, _id: new ObjectId(), weddingId, title, description, status,
    dueAt: dueDate ? new Date(dueDate) : null, completedAt: status === "done" ? now : null,
    archivedAt: null, revision: 1, createdBy: userId, updatedBy: userId, createdAt: now, updatedAt: now };
  await tasks.insertOne(task);
  res.status(201).json(serialize(task));
}));

taskRouter.patch("/:weddingId/tasks/:taskId", plannerRoute(async (req, res, { weddingId, userId, tasks }) => {
  if (!taskId.safeParse(req.params.taskId).success) return fail(res, 404, "NOT_FOUND", "Task not found.");
  const parsed = updateInput.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", "Check the task details.");
  const scope = { _id: new ObjectId(req.params.taskId), weddingId, archivedAt: null };
  const current = await tasks.findOne(scope);
  if (!current) return fail(res, 404, "NOT_FOUND", "Task not found.");
  const { expectedRevision, dueDate, assigneeId, eventId, status, ...fields } = parsed.data;
  if (current.revision !== expectedRevision) return fail(res, 409, "CONFLICT", "This task changed. Reload it and try again.");
  const refs = await references({
    assigneeId: assigneeId === current.assigneeId?.toHexString() ? undefined : assigneeId,
    eventId: eventId === current.eventId?.toHexString() ? undefined : eventId,
  }, weddingId);
  if (!refs) return fail(res, 400, "VALIDATION_ERROR", "Choose an active owner and event from this wedding.");
  const now = new Date();
  const saved = await tasks.findOneAndUpdate({ ...scope, revision: expectedRevision }, {
    $set: { ...fields, updatedBy: userId, updatedAt: now,
      ...(dueDate !== undefined && { dueAt: dueDate ? new Date(dueDate) : null }),
      ...(assigneeId !== undefined && { assigneeId: assigneeId === current.assigneeId?.toHexString() ? current.assigneeId : refs.assigneeId }),
      ...(eventId !== undefined && { eventId: eventId === current.eventId?.toHexString() ? current.eventId : refs.eventId }),
      ...(status && { status, completedAt: status === "done" ? current.completedAt ?? now : null }),
    }, $inc: { revision: 1 },
  }, { returnDocument: "after" });
  if (!saved) return fail(res, 409, "CONFLICT", "This task changed. Reload it and try again.");
  res.json(serialize(saved));
}));
