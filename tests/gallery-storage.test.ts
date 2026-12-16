import { beforeEach, describe, expect, it, vi } from "vitest";
import { DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { ObjectId, type Db } from "mongodb";
import { purgeDiscardedPhoto, photoKey, type Photo } from "../src/server/modules/gallery/storage.js";
import type { openPrivateR2Bucket } from "../src/server/infrastructure/r2/client.js";

const { withSession } = vi.hoisted(() => ({ withSession: vi.fn() }));
vi.mock("../src/server/infrastructure/mongodb/client.js", () => ({ getMongoClient: async () => ({ withSession }) }));

const photo: Photo = {
  _id: new ObjectId(), weddingId: new ObjectId(), eventId: null, actor: "planner:test", uploader: "Mira",
  createdAt: new Date(0), state: "discarded", bytes: 100, reserve: 250, type: "image/jpeg", cleanAfter: new Date(0),
};
const deleteOne = vi.fn();
const updateOne = vi.fn();
const send = vi.fn();
const session = { withTransaction: (work: () => Promise<void>) => work() };
const db = { collection: (name: string) => name === "galleryPhotos" ? { deleteOne } : { updateOne } } as unknown as Db;
const storage = { client: { send }, bucket: "test-gallery" } as unknown as ReturnType<typeof openPrivateR2Bucket>;

beforeEach(() => {
  vi.resetAllMocks();
  withSession.mockImplementation((work) => work(session));
  deleteOne.mockResolvedValue({ deletedCount: 1 });
  send.mockResolvedValue({});
});

describe("gallery removal and quota", () => {
  it("removes the three R2 objects and decrements both quotas after deletion", async () => {
    await purgeDiscardedPhoto(db, storage, photo);
    const [request] = send.mock.calls[0];
    expect(request).toBeInstanceOf(DeleteObjectsCommand);
    expect(request.input.Delete.Objects).toEqual(["incoming", "display", "thumb"].map((kind) => ({
      Key: photoKey(photo, kind as "incoming" | "display" | "thumb"),
    })));
    expect(updateOne.mock.calls.map(([query, update]) => [query._id, update.$inc.allocated]))
      .toEqual([["test-gallery", -250], [`test-gallery:${photo.weddingId}`, -250]]);
  });

  it("retains quotas if R2 reports a partial delete", async () => {
    send.mockResolvedValueOnce({ Errors: [{ Code: "AccessDenied" }] });
    await expect(purgeDiscardedPhoto(db, storage, photo)).rejects.toThrow("gallery_object_cleanup_failed");
    expect(deleteOne).not.toHaveBeenCalled();
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("keeps the reservation during the upload grace period", async () => {
    await purgeDiscardedPhoto(db, storage, { ...photo, cleanAfter: new Date(Date.now() + 60_000) });
    expect(send).toHaveBeenCalledOnce();
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("does not release quota twice if another request already removed the record", async () => {
    deleteOne.mockResolvedValueOnce({ deletedCount: 0 });
    await purgeDiscardedPhoto(db, storage, photo);
    expect(updateOne).not.toHaveBeenCalled();
  });
});

describe("photo processing", () => {
  it("rejects invalid image bytes without writing derivatives", async () => {
    const { processPhoto } = await import("../src/server/modules/gallery/storage.js");
    const bytes = Buffer.from("this is not a photo");
    send.mockResolvedValueOnce({ ContentLength: bytes.length, Body: { transformToByteArray: async () => bytes } });
    await expect(processPhoto(storage, { ...photo, bytes: bytes.length })).resolves.toBe(false);
    expect(send).toHaveBeenCalledOnce();
  });

  it("generates WebP display and thumbnail images and reports reserved bytes used", async () => {
    const { default: sharp } = await import("sharp");
    const { processPhoto } = await import("../src/server/modules/gallery/storage.js");
    const source = await sharp({ create: { width: 640, height: 320, channels: 3, background: "white" } }).jpeg().toBuffer();
    send.mockResolvedValueOnce({ ContentLength: source.length, Body: { transformToByteArray: async () => source } });
    const used = await processPhoto(storage, { ...photo, bytes: source.length, reserve: 5_000_000 });
    const [, display, thumbnail] = send.mock.calls.map(([command]) => command.input);
    expect([display.ContentType, thumbnail.ContentType]).toEqual(["image/webp", "image/webp"]);
    expect(await sharp(display.Body).metadata()).toMatchObject({ width: 640, height: 320 });
    expect(await sharp(thumbnail.Body).metadata()).toMatchObject({ width: 480, height: 240 });
    expect(used).toBe(display.Body.length + thumbnail.Body.length);
  });
});
