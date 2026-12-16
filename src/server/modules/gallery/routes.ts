import { Router, type Request, type Response } from "express";
import { ObjectId } from "mongodb";
import { galleryRequest } from "../../../shared/contracts/gallery.js";
import { getDatabase } from "../../infrastructure/mongodb/client.js";
import { openPrivateR2Bucket } from "../../infrastructure/r2/client.js";
import { fail, privateRequests, resolvePlanner } from "../auth/session.js";
import { consumeRateLimit } from "../auth/store.js";
import { getGuests, readRsvpGrant } from "../guests/routes.js";
import { getWeddingStore } from "../weddings/store.js";
import { photoCollection, processPhoto, purgeDiscardedPhoto, reservePhoto, signPhoto, signUpload, sweepGallery, uploadSeconds, type Photo } from "./storage.js";

export const galleryRouter = Router();
galleryRouter.use(privateRequests);

galleryRouter.post("/:scope", async (req: Request<{ scope: string }>, res: Response) => {
  const input = galleryRequest.safeParse(req.body);
  if (!input.success) return fail(res, 400, "VALIDATION_ERROR", "Invalid gallery request.");
  const data = input.data;
  const user = await resolvePlanner(req);
  const { memberships, weddings } = await getWeddingStore();
  let weddingId: ObjectId;
  let uploader: string;
  let actor: string;
  let admin = false;
  if (req.params.scope === "guest") {
    if (!data.token) return fail(res, 401, "UNAUTHENTICATED", "Open your wedding invitation first.");
    const access = await readRsvpGrant(data.token, res);
    if (!access) return;
    const { grant, guest } = access;
    if (grant.requiresAccount && (!user || !guest.email || user.emailNormalized !== guest.email
      || !grant.acceptedBy?.equals(user._id) || grant.decision !== "accepted")) {
      return fail(res, 403, "FORBIDDEN", "Accept your wedding invitation to open the gallery.");
    }
    weddingId = grant.weddingId;
    uploader = guest.displayName;
    actor = `guest:${guest._id}`;
  } else {
    if (!user) return fail(res, 401, "UNAUTHENTICATED", "Sign in to open the gallery.");
    if (!ObjectId.isValid(req.params.scope)) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
    weddingId = new ObjectId(req.params.scope);
    const membership = await memberships.findOne({ weddingId, userId: user._id, status: "active", role: { $in: ["admin", "organizer"] } });
    if (!membership) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
    admin = membership.role === "admin";
    uploader = user.displayName;
    actor = `planner:${user._id}`;
  }

  if (data.action === "remove" && !admin) return fail(res, 403, "FORBIDDEN", "Only Couple Admins can remove photos.");
  const limit = await consumeRateLimit("gallery", `${weddingId}:${actor}`, 120);
  if (!limit.allowed) return fail(res, 429, "RATE_LIMITED", "Too many gallery requests. Try again shortly.");
  const wedding = await weddings.findOne({ _id: weddingId }, { projection: { timeZone: 1 } });
  if (!wedding) return fail(res, 404, "NOT_FOUND", "Wedding workspace not found.");
  let storage;
  try { storage = openPrivateR2Bucket(); }
  catch { return fail(res, 503, "GALLERY_UNAVAILABLE", "Shared photo storage is not configured yet."); }
  const db = await getDatabase();
  const photos = photoCollection(db);
  try {
    if (data.action === "list") {
      const { events } = await getGuests();
      const eventRows = await events.find({ weddingId, deletedAt: null }, { projection: { name: 1 } }).sort({ startsAt: 1 }).toArray();
      const filter = { weddingId, state: "ready" as const, ...(data.eventId ? { eventId: new ObjectId(data.eventId) } : {}) };
      const cursor = data.cursor && new ObjectId(data.cursor);
      const [rows, total] = await Promise.all([
        photos.find({ ...filter, ...(cursor ? { _id: data.oldest ? { $gt: cursor } : { $lt: cursor } } : {}) })
          .sort({ _id: data.oldest ? 1 : -1 }).limit(9).toArray(),
        photos.countDocuments(filter),
      ]);
      res.json({
        photos: await Promise.all(rows.slice(0, 8).map(async (photo) => ({
          id: photo._id.toHexString(), src: await signPhoto(storage, photo, "thumb"), eventId: photo.eventId?.toHexString() ?? "",
          uploader: photo.uploader, uploadedAt: photo.createdAt.toISOString(),
        }))),
        nextCursor: rows.length > 8 ? rows[7]._id.toHexString() : undefined,
        total, timeZone: wedding.timeZone, events: eventRows.map(({ _id, name }) => ({ id: _id.toHexString(), name })),
      });
      return;
    }
    if (data.action === "start") {
      const eventId = data.eventId ? new ObjectId(data.eventId) : null;
      if (eventId && !(await (await getGuests()).events.findOne({ _id: eventId, weddingId, deletedAt: null }))) {
        return fail(res, 400, "VALIDATION_ERROR", "Choose an event from this wedding.");
      }
      await sweepGallery(db, storage);
      const photo: Photo = { _id: new ObjectId(), weddingId, actor, uploader, eventId, createdAt: new Date(),
        state: "pending", bytes: data.bytes, type: data.type, reserve: data.bytes + 5_000_000,
        cleanAfter: new Date(Date.now() + (uploadSeconds + 180) * 1000) };
      const url = await signUpload(storage, photo);
      if (!await reservePhoto(db, storage.bucket, photo)) return fail(res, 409, "GALLERY_FULL", "Gallery storage is full. You can still view existing photos.");
      res.json({ photoId: photo._id.toHexString(), url });
      return;
    }

    const id = { _id: new ObjectId(data.photoId), weddingId };
    if (data.action === "view" || data.action === "download") {
      const photo = await photos.findOne({ ...id, state: "ready" });
      if (!photo) return fail(res, 404, "NOT_FOUND", "Photo is unavailable.");
      res.json({ src: await signPhoto(storage, photo, "display", data.action === "download") });
      return;
    }
    if (data.action === "remove") {
      const photo = await photos.findOneAndUpdate({ ...id, state: "ready" },
        { $set: { state: "discarded", removedBy: actor, removedAt: new Date() } }, { returnDocument: "after" })
        ?? await photos.findOne({ ...id, state: "discarded", removedAt: { $exists: true } });
      if (photo) {
        try {
          await purgeDiscardedPhoto(db, storage, photo);
        } catch {
          return fail(res, 502, "PHOTO_REMOVAL_FAILED", "The photo is hidden, but storage cleanup could not finish. Retry removal.");
        }
      }
      res.status(204).end();
      return;
    }

    const original = await photos.findOne({ ...id, actor });
    if (original?.state === "ready") { res.status(204).end(); return; }
    const photo = await photos.findOneAndUpdate({ ...id, actor, state: "pending", cleanAfter: { $gt: new Date() } },
      { $set: { state: "processing" } }, { returnDocument: "after" });
    if (!photo) return fail(res, 409, "UPLOAD_UNAVAILABLE", "Start a new upload for this photo.");
    try {
      const derivedBytes = await processPhoto(storage, photo);
      if (!derivedBytes) {
        await photos.updateOne({ ...id, state: "processing" }, { $set: { state: "discarded" } });
        return fail(res, 422, "INVALID_PHOTO", "This photo could not be processed. Try a different file.");
      }
      const result = await photos.updateOne({ ...id, state: "processing" }, { $set: { state: "ready", derivedBytes, createdAt: new Date() } });
      if (!result.modifiedCount) return fail(res, 409, "UPLOAD_UNAVAILABLE", "Start a new upload for this photo.");
      res.status(204).end();
    } catch {
      await photos.updateOne({ ...id, state: "processing" }, { $set: { state: "discarded" } });
      fail(res, 502, "UPLOAD_FAILED", "Couldn’t finish the upload. You can try again.");
    }
  } finally {
    storage.client.destroy();
  }
});
