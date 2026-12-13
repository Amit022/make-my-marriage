import { Router } from "express";
import { ObjectId } from "mongodb";
import { createWeddingRequest } from "../../../shared/contracts/wedding.js";
import { getMongoClient } from "../../infrastructure/mongodb/client.js";
import { fail, privateRequests, resolvePlanner } from "../auth/session.js";
import { isDuplicateKey } from "../auth/store.js";
import { getWeddingStore, weddingSummary } from "./store.js";

export const weddingRouter = Router();
weddingRouter.use(privateRequests);

weddingRouter.post("/", async (req, res) => {
  const user = await resolvePlanner(req);
  if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
  if (user.accountKind === "organizer") {
    return fail(res, 403, "FORBIDDEN", "Only the couple can create a wedding workspace.");
  }

  const input = createWeddingRequest.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Check the wedding details and try again.");

  const { weddings, memberships } = await getWeddingStore();
  const client = await getMongoClient();

  try {
    const wedding = await client.withSession((transaction) => transaction.withTransaction(async () => {
      const existing = await memberships.findOne({ userId: user._id, status: "active" }, { session: transaction });
      if (existing) return null;

      const now = new Date();
      const document = { ...input.data, _id: new ObjectId(), createdBy: user._id, createdAt: now, updatedAt: now };
      await weddings.insertOne(document, { session: transaction });
      await memberships.insertOne({
        userId: user._id, weddingId: document._id, role: "admin", status: "active", createdAt: now,
      }, { session: transaction });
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

weddingRouter.get("/:weddingId", async (req, res) => {
  const user = await resolvePlanner(req);
  if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
  if (!ObjectId.isValid(req.params.weddingId)) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");

  const { memberships, weddings } = await getWeddingStore();
  const weddingId = new ObjectId(req.params.weddingId);
  const membership = await memberships.findOne({ userId: user._id, weddingId, status: "active" });
  const wedding = membership && await weddings.findOne({ _id: weddingId });
  if (!wedding) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");

  res.json(weddingSummary(wedding));
});
