import { z } from "zod";
import { eventDetailsRequest } from "../../../shared/contracts/event.js";
import { getEventStore } from "../events/store.js";
import { Router, type RequestHandler } from "express";
import { ObjectId } from "mongodb";
import { createWeddingRequest } from "../../../shared/contracts/wedding.js";
import { getMongoClient } from "../../infrastructure/mongodb/client.js";
import { fail, privateRequests, resolvePlanner } from "../auth/session.js";
import { isDuplicateKey } from "../auth/store.js";
import { eventRouter } from "../events/routes.js";
import { organizerRouter } from "./organizer.js";
import { partnerRouter } from "./partner.js";
import { budgetRouter } from "../budget/routes.js";
import { taskRouter } from "../tasks/routes.js";
import { guestRouter } from "../guests/routes.js";
import { getWeddingStore, weddingSummary } from "./store.js";

const onboardingRequest = z.object({
  wedding: createWeddingRequest,
  firstEvent: eventDetailsRequest.nullable(),
  creatorSide: z.enum(["bride", "groom"]).optional(),
}).strict().refine(({ wedding, firstEvent }) => !firstEvent || firstEvent.timeZone === wedding.timeZone);

export const weddingRouter = Router();
weddingRouter.use(privateRequests);
weddingRouter.use(partnerRouter);
weddingRouter.use(organizerRouter);
weddingRouter.use(guestRouter);
weddingRouter.use(eventRouter);
weddingRouter.use(taskRouter);
weddingRouter.use(budgetRouter);

weddingRouter.post("/", async (req, res) => {
  const user = await resolvePlanner(req);
  if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
  if (user.accountKind !== undefined && user.accountKind !== "couple") {
    return fail(res, 403, "FORBIDDEN", "Only the couple can create a wedding workspace.");
  }

  const onboarding = onboardingRequest.safeParse(req.body);
  const input = onboarding.success ? onboarding.data.wedding : createWeddingRequest.safeParse(req.body).data;
  if (!input) return fail(res, 400, "VALIDATION_ERROR", "Check the wedding and event details and try again.");
  const firstEvent = onboarding.success ? onboarding.data.firstEvent : null;

  const { weddings, memberships } = await getWeddingStore();
  const client = await getMongoClient();
  const eventStore = firstEvent ? await getEventStore() : undefined;

  try {
    const wedding = await client.withSession((transaction) => transaction.withTransaction(async () => {
      const existing = await memberships.findOne({ userId: user._id, status: "active" }, { session: transaction });
      if (existing) return null;

      const now = new Date();
      const document = { ...input, _id: new ObjectId(), createdBy: user._id, createdAt: now, updatedAt: now,
        ...(onboarding.success && onboarding.data.creatorSide && { creatorSide: onboarding.data.creatorSide }),
        ...(!onboarding.success && { onboardingPending: true }) };
      await weddings.insertOne(document, { session: transaction });
      await memberships.insertOne({
        userId: user._id, weddingId: document._id, role: "admin", status: "active", createdAt: now,
      }, { session: transaction });
      if (firstEvent && eventStore) {
        const { startsAt, endsAt, ...event } = firstEvent;
        await eventStore.events.insertOne({
          ...event, _id: new ObjectId(), weddingId: document._id, revision: 1, deletedAt: null,
          startsAt: new Date(startsAt), endsAt: endsAt ? new Date(endsAt) : null,
          createdBy: user._id, updatedBy: user._id, createdAt: now, updatedAt: now,
        }, { session: transaction });
      }
      return document;
    }));

    if (wedding) {
      res.status(201).json(weddingSummary(wedding));
      return;
    }
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
  fail(res, 409, "CONFLICT", "You already have a wedding workspace.");
});

function readWedding(dashboard: boolean): RequestHandler<{ weddingId: string }> {
  return async (req, res) => {
    const user = await resolvePlanner(req);
    if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
    if (!ObjectId.isValid(req.params.weddingId)) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");

    const { memberships, weddings } = await getWeddingStore();
    const weddingId = new ObjectId(req.params.weddingId);
    const membership = await memberships.findOne({ userId: user._id, weddingId, status: "active" });
    if (!membership) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
    if (dashboard && membership.role !== "admin") {
      return fail(res, 403, "FORBIDDEN", "The dashboard is currently available to wedding admins.");
    }

    const wedding = await weddings.findOne({ _id: weddingId });
    if (!wedding) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");

    const summary = weddingSummary(wedding);
    if (!dashboard) { res.json(summary); return; }
    const admins = await memberships.countDocuments({ weddingId, role: "admin", status: "active" });
    const partnerStatus = admins >= 2 ? "joined"
      : wedding.partnerInvite && wedding.partnerInvite.expiresAt.getTime() > Date.now() ? "pending" : "available";
    res.json({ wedding: { ...summary, partnerStatus } });
  };
}

weddingRouter.get("/:weddingId", readWedding(false));
weddingRouter.get("/:weddingId/dashboard", readWedding(true));

weddingRouter.post("/:weddingId/finish-onboarding", async (req, res) => {
  const user = await resolvePlanner(req);
  if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
  if (!ObjectId.isValid(req.params.weddingId)) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
  const weddingId = new ObjectId(req.params.weddingId);
  const { memberships, weddings } = await getWeddingStore();
  const admin = await memberships.findOne({ weddingId, userId: user._id, role: "admin", status: "active" });
  if (!admin) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
  const result = await weddings.updateOne({ _id: weddingId, createdBy: user._id }, { $unset: { onboardingPending: "" } });
  if (!result.matchedCount) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
  res.sendStatus(204);
});

weddingRouter.patch("/:weddingId", async (req, res) => {
  const user = await resolvePlanner(req);
  if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
  if (!ObjectId.isValid(req.params.weddingId)) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");

  const { memberships, weddings } = await getWeddingStore();
  const weddingId = new ObjectId(req.params.weddingId);
  const membership = await memberships.findOne({ userId: user._id, weddingId, status: "active" });
  if (!membership) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
  if (membership.role !== "admin") return fail(res, 403, "FORBIDDEN", "Only a wedding admin can edit this workspace.");

  const input = createWeddingRequest.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Check the wedding details and try again.");

  const wedding = await weddings.findOneAndUpdate(
    { _id: weddingId },
    { $set: { ...input.data, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!wedding) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");

  res.json(weddingSummary(wedding));
});
