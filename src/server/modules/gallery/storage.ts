import { DeleteObjectsCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { ObjectId, type Db } from "mongodb";
import sharp from "sharp";
import { getMongoClient } from "../../infrastructure/mongodb/client.js";
import { openPrivateR2Bucket } from "../../infrastructure/r2/client.js";

export const uploadSeconds = 120;
export type Photo = {
  _id: ObjectId;
  weddingId: ObjectId;
  eventId: ObjectId | null;
  actor: string;
  uploader: string;
  createdAt: Date;
  state: "pending" | "processing" | "ready" | "discarded";
  bytes: number;
  reserve: number;
  type: string;
  cleanAfter: Date;
  stagingCleaned?: boolean;
  derivedBytes?: number;
  removedAt?: Date;
  removedBy?: string;
};

export const photoKey = ({ weddingId, _id }: Photo, kind: "incoming" | "display" | "thumb") =>
  `gallery/${kind}/${weddingId.toHexString()}/${_id.toHexString()}`;

export function photoCollection(db: Db) {
  return db.collection<Photo>("galleryPhotos");
}

const budgetCollection = (db: Db) => db.collection<{ _id: string; allocated: number }>("galleryQuota");
const envLimit = 9_000_000_000;
const weddingLimit = 1_000_000_000;

export async function reservePhoto(db: Db, bucket: string, photo: Photo) {
  const quota = budgetCollection(db);
  const keys = [[bucket, envLimit], [`${bucket}:${photo.weddingId}`, weddingLimit]] as const;
  for (const [key] of keys) {
    await quota.updateOne({ _id: key }, { $setOnInsert: { allocated: 0 } }, { upsert: true });
  }
  try {
    await (await getMongoClient()).withSession((session) => session.withTransaction(async () => {
      for (const [id, limit] of keys) {
        const result = await quota.updateOne({ _id: id, allocated: { $lte: limit - photo.reserve } },
          { $inc: { allocated: photo.reserve } }, { session });
        if (!result.modifiedCount) throw new Error("gallery_quota_full");
      }
      await photoCollection(db).insertOne(photo, { session });
    }));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message === "gallery_quota_full") return false;
    throw error;
  }
}

type R2 = ReturnType<typeof openPrivateR2Bucket>;

async function deleteObjects({ client, bucket }: R2, keys: string[]) {
  const result = await client.send(new DeleteObjectsCommand({
    Bucket: bucket, Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
  }), { abortSignal: AbortSignal.timeout(8_000) });
  if (result.Errors?.length) throw new Error("gallery_object_cleanup_failed");
}

export async function purgeDiscardedPhoto(db: Db, storage: R2, photo: Photo) {
  await deleteObjects(storage, [photoKey(photo, "incoming"), photoKey(photo, "display"), photoKey(photo, "thumb")]);
  // A signed upload may still be in flight. Keep its reservation until
  // the sweep can delete any staging object that arrives after this call.
  if (!photo.stagingCleaned && photo.cleanAfter > new Date()) return;

  await (await getMongoClient()).withSession((session) => session.withTransaction(async () => {
    const result = await photoCollection(db).deleteOne({ _id: photo._id, state: "discarded" }, { session });
    if (!result.deletedCount) return;
    await budgetCollection(db).updateOne({ _id: storage.bucket }, { $inc: { allocated: -photo.reserve } }, { session });
    await budgetCollection(db).updateOne({ _id: `${storage.bucket}:${photo.weddingId}` },
      { $inc: { allocated: -photo.reserve } }, { session });
  }));
}

export async function sweepGallery(db: Db, storage: R2) {
  const photos = photoCollection(db);
  const now = new Date();
  const expired = await photos.find({ cleanAfter: { $lte: now }, $or: [
    { state: { $in: ["pending", "processing", "discarded"] } },
    { state: "ready", stagingCleaned: { $ne: true } },
  ] }).limit(4).toArray();

  for (const candidate of expired) {
    if (candidate.state === "ready") {
      await deleteObjects(storage, [photoKey(candidate, "incoming")]);
      await (await getMongoClient()).withSession((session) => session.withTransaction(async () => {
        const retained = candidate.derivedBytes ?? candidate.reserve;
        const result = await photos.updateOne({ _id: candidate._id, state: "ready", stagingCleaned: { $ne: true } },
          { $set: { stagingCleaned: true, reserve: retained } }, { session });
        if (!result.modifiedCount) return;
        const released = candidate.reserve - retained;
        await budgetCollection(db).updateOne({ _id: storage.bucket }, { $inc: { allocated: -released } }, { session });
        await budgetCollection(db).updateOne({ _id: `${storage.bucket}:${candidate.weddingId}` }, { $inc: { allocated: -released } }, { session });
      }));
      continue;
    }
    const photo = await photos.findOneAndUpdate({ _id: candidate._id, state: candidate.state, cleanAfter: { $lte: now } },
      { $set: { state: "discarded" } }, { returnDocument: "after" });
    if (!photo) continue;
    await purgeDiscardedPhoto(db, storage, photo);
  }
}

export function signUpload({ client, bucket }: R2, photo: Photo) {
  return getSignedUrl(client, new PutObjectCommand({
    Bucket: bucket, Key: photoKey(photo, "incoming"), ContentLength: photo.bytes, ContentType: photo.type,
  }), { expiresIn: uploadSeconds, signableHeaders: new Set(["content-length", "content-type"]) });
}

export function signPhoto({ client, bucket }: R2, photo: Photo, kind: "thumb" | "display", download = false) {
  return getSignedUrl(client, new GetObjectCommand({
    Bucket: bucket,
    Key: photoKey(photo, kind),
    ResponseContentDisposition: download ? `attachment; filename="wedding-photo-${photo._id.toHexString()}.webp"` : undefined,
  }), { expiresIn: download ? 60 : 900 });
}

export async function processPhoto({ client, bucket }: R2, photo: Photo) {
  const signal = AbortSignal.timeout(25_000);
  const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: photoKey(photo, "incoming") }), { abortSignal: signal });
  if (!response.Body || response.ContentLength !== photo.bytes) {
    response.Body?.transformToWebStream().cancel().catch(() => undefined);
    return false;
  }
  const bytes = Buffer.from(await response.Body.transformToByteArray());
  if (bytes.length !== photo.bytes) return false;
  let display: Buffer;
  let thumb: Buffer;
  try {
    const source = sharp(bytes, { limitInputPixels: 50_000_000, failOn: "error" });
    const metadata = await source.metadata();
    if (!metadata.format || `image/${metadata.format}` !== photo.type || (metadata.pages ?? 1) > 1) return false;
    display = await source.clone().rotate().resize(2048, 2048, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).timeout({ seconds: 8 }).toBuffer();
    thumb = await source.clone().rotate().resize(480, 480, { fit: "inside", withoutEnlargement: true }).webp({ quality: 75 }).timeout({ seconds: 8 }).toBuffer();
  } catch {
    return false;
  }
  if (bytes.length + display.length + thumb.length > photo.reserve) return false;

  await client.send(new PutObjectCommand({ Bucket: bucket, Key: photoKey(photo, "display"), Body: display, ContentType: "image/webp" }), { abortSignal: signal });
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: photoKey(photo, "thumb"), Body: thumb, ContentType: "image/webp" }), { abortSignal: signal });
  return display.length + thumb.length;
}
