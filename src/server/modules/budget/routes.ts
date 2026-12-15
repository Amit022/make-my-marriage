import { Router, type Request, type RequestHandler, type Response } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { budgetId, installmentInput, moneyMinor, paymentInput, vendorInput, vendorPaid, type Vendor } from "../../../shared/contracts/budget.js";
import { taskToday } from "../../../shared/contracts/task.js";
import { getDatabase } from "../../infrastructure/mongodb/client.js";
import { fail, resolvePlanner } from "../auth/session.js";
import { getEventStore } from "../events/store.js";
import { getWeddingStore } from "../weddings/store.js";

type Record = Omit<Vendor, "id"> & {
  _id: ObjectId; weddingId: ObjectId; archivedAt: Date | null; currency: string;
  createdBy: ObjectId; updatedBy: ObjectId; createdAt: Date; updatedAt: Date;
};
type Params = { weddingId: string; vendorId?: string };
type Context = { weddingId: ObjectId; userId: ObjectId; currency: string; timeZone: string; targetMinor: number | null };
const budgetTarget = z.object({ targetMinor: moneyMinor.nullable() }).strict();
const editVendor = vendorInput.extend({ expectedRevision: z.number().int().positive() });
type Mutation = { payment: z.infer<typeof paymentInput> } | { installment: z.infer<typeof installmentInput> };

function route(handler: (req: Request<Params>, res: Response, context: Context) => Promise<void>): RequestHandler<Params> {
  return async (req, res) => {
    const user = await resolvePlanner(req);
    if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
    if (!budgetId.safeParse(req.params.weddingId).success) return fail(res, 404, "NOT_FOUND", "Wedding not found.");
    const weddingId = new ObjectId(req.params.weddingId);
    const { memberships, weddings } = await getWeddingStore();
    const member = await memberships.findOne({ weddingId, userId: user._id, status: "active", role: { $in: ["admin", "organizer"] } });
    if (!member) return fail(res, 404, "NOT_FOUND", "Wedding not found.");
    const database = await getDatabase();
    const wedding = await weddings.findOne({ _id: weddingId });
    if (!wedding) return fail(res, 404, "NOT_FOUND", "Wedding not found.");
    const target = await database.collection<{ _id: ObjectId; targetMinor: number | null }>("weddingBudgetTargets").findOne({ _id: weddingId });
    await handler(req, res, { weddingId, userId: user._id, currency: wedding.currency, timeZone: wedding.timeZone, targetMinor: target?.targetMinor ?? null });
  };
}

function serialize(record: Record): Vendor {
  const { _id, name, category, contactName, phone, email, eventId, agreedAmountMinor, notes, installments, payments, revision } = record;
  return { id: _id.toHexString(), name, category, contactName: contactName ?? "", phone: phone ?? "", email: email ?? "",
    eventId: eventId ?? null, agreedAmountMinor: agreedAmountMinor ?? 0, notes: notes ?? "", installments: installments ?? [], payments: payments ?? [], revision: revision ?? 1 };
}
let store: ReturnType<typeof initialize> | undefined;
async function initialize() {
  const vendors = (await getDatabase()).collection<Record>("vendors");
  await vendors.createIndex({ weddingId: 1, archivedAt: 1, name: 1 });
  return vendors;
}
function vendorStore() { return store ??= initialize().catch((error: unknown) => { store = undefined; throw error; }); }
const scope = (weddingId: ObjectId) => ({ weddingId, archivedAt: null });
const touch = (userId: ObjectId) => ({ updatedAt: new Date(), updatedBy: userId });
async function validEvent(id: string | null, weddingId: ObjectId) {
  if (!id) return true;
  return Boolean(await (await getEventStore()).events.findOne({ _id: new ObjectId(id), weddingId, deletedAt: null }, { projection: { _id: 1 } }));
}

export const budgetRouter = Router();
budgetRouter.get("/:weddingId/budget", route(async (_req, res, { weddingId, targetMinor }) => {
  const [vendors, events] = await Promise.all([
    (await vendorStore()).find(scope(weddingId)).sort({ name: 1, _id: 1 }).toArray(),
    (await getEventStore()).events.find({ weddingId, deletedAt: null }, { projection: { name: 1 } }).sort({ startsAt: 1 }).toArray(),
  ]);
  res.json({ targetMinor, vendors: vendors.map(serialize), events: events.map(({ _id, name }) => ({ id: _id.toHexString(), name })) });
}));
budgetRouter.put("/:weddingId/budget/target", route(async (req, res, { weddingId }) => {
  const input = budgetTarget.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Enter a valid budget target.");
  await (await getDatabase()).collection<{ _id: ObjectId; targetMinor: number | null }>("weddingBudgetTargets")
    .updateOne({ _id: weddingId }, { $set: input.data }, { upsert: true });
  res.json(input.data);
}));
budgetRouter.post("/:weddingId/vendors", route(async (req, res, { weddingId, userId, currency }) => {
  const input = vendorInput.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Check the vendor details.");
  if (!await validEvent(input.data.eventId, weddingId)) return fail(res, 400, "VALIDATION_ERROR", "Choose an event from this wedding.");
  const vendor: Record = { ...input.data, _id: new ObjectId(), ...scope(weddingId), currency,
    installments: [], payments: [], revision: 1, createdAt: new Date(), createdBy: userId, ...touch(userId) };
  await (await vendorStore()).insertOne(vendor);
  res.status(201).json(serialize(vendor));
}));
budgetRouter.patch("/:weddingId/vendors/:vendorId", route(async (req, res, { weddingId, userId }) => {
  const { vendorId } = req.params;
  if (!budgetId.safeParse(vendorId).success) return fail(res, 404, "NOT_FOUND", "Vendor not found.");
  const input = editVendor.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Check the vendor details.");
  const { expectedRevision, ...fields } = input.data;
  const vendors = await vendorStore();
  const filter = { ...scope(weddingId), _id: new ObjectId(vendorId) };
  const record = await vendors.findOne(filter);
  if (!record) return fail(res, 404, "NOT_FOUND", "Vendor not found.");
  if (fields.eventId !== record.eventId && !await validEvent(fields.eventId, weddingId)) return fail(res, 400, "VALIDATION_ERROR", "Choose an event from this wedding.");
  const minimum = Math.max(vendorPaid(serialize(record)), (record.installments ?? []).reduce((sum, entry) => sum + entry.amountMinor, 0));
  if (fields.agreedAmountMinor < minimum) return fail(res, 400, "VALIDATION_ERROR", "Agreed cost must cover recorded payments and scheduled installments.");
  const saved = await vendors.findOneAndUpdate({ ...filter, revision: expectedRevision }, {
    $set: { ...fields, ...touch(userId) }, $inc: { revision: 1 },
  }, { returnDocument: "after" });
  if (!saved) return fail(res, 409, "CONFLICT", "This vendor changed. Refresh and try again.");
  res.json(serialize(saved));
}));

function appendEntry(kind: "installment" | "payment") {
  return route(async (req, res, { weddingId, userId, timeZone }) => {
    const { vendorId } = req.params;
    if (!budgetId.safeParse(vendorId).success) return fail(res, 404, "NOT_FOUND", "Vendor not found.");
    const input = kind === "installment" ? installmentInput.transform((installment): Mutation => ({ installment })).safeParse(req.body)
      : paymentInput.transform((payment): Mutation => ({ payment })).safeParse(req.body);
    if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Check the amount and date.");
    const vendors = await vendorStore();
    const filter = { ...scope(weddingId), _id: new ObjectId(vendorId) };
    const record = await vendors.findOne(filter);
    if (!record) return fail(res, 404, "NOT_FOUND", "Vendor not found.");
    const vendor = serialize(record);
    let append;
    if ("payment" in input.data) {
      const { payment } = input.data;
      if (vendor.payments.some(({ requestId }) => requestId === payment.requestId)) { res.json(vendor); return; }
      const installment = vendor.installments.find(({ id }) => id === payment.installmentId);
      if (payment.installmentId && !installment) return fail(res, 400, "VALIDATION_ERROR", "Choose an installment for this vendor.");
      const remaining = vendor.agreedAmountMinor - vendorPaid(vendor);
      const installmentRemaining = installment ? installment.amountMinor - vendorPaid(vendor, installment.id) : remaining;
      if (payment.amountMinor > Math.min(remaining, installmentRemaining)) return fail(res, 400, "VALIDATION_ERROR", "Payment exceeds the remaining balance.");
      if (payment.date > taskToday(timeZone)) return fail(res, 400, "VALIDATION_ERROR", "Payment date cannot be in the future.");
      append = { payments: payment };
    } else {
      const { installment } = input.data;
      const scheduled = vendor.installments.reduce((sum, item) => sum + item.amountMinor, 0);
      if (scheduled + installment.amountMinor > vendor.agreedAmountMinor) return fail(res, 400, "VALIDATION_ERROR", "Installments exceed the agreed cost.");
      append = { installments: { ...installment, id: new ObjectId().toHexString() } };
    }
    const saved = await vendors.findOneAndUpdate({ ...filter, revision: record.revision }, {
      $push: append, $set: touch(userId), $inc: { revision: 1 },
    }, { returnDocument: "after" });
    if (!saved) return fail(res, 409, "CONFLICT", "This vendor changed. Try again.");
    res.status(201).json(serialize(saved));
  });
}

budgetRouter.post("/:weddingId/vendors/:vendorId/installments", appendEntry("installment"));
budgetRouter.post("/:weddingId/vendors/:vendorId/payments", appendEntry("payment"));
