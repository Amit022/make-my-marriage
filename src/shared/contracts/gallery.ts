import { z } from "zod";
import { rsvpLinkRequest } from "./guest.js";

export const photoTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export const maxPhotoBytes = 25_000_000;
const id = z.string().regex(/^[a-f\d]{24}$/i);
const token = rsvpLinkRequest.shape.token.optional();

export const galleryRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list"), token, eventId: id.optional(), cursor: id.optional(), oldest: z.boolean().optional() }),
  z.object({ action: z.literal("start"), token, eventId: id.optional(), bytes: z.number().int().positive().max(maxPhotoBytes), type: z.enum(photoTypes) }),
  z.object({ action: z.literal("finish"), token, photoId: id }),
  z.object({ action: z.literal("view"), token, photoId: id }),
  z.object({ action: z.literal("download"), token, photoId: id }),
  z.object({ action: z.literal("remove"), token, photoId: id }),
]);

export type GalleryRequest = z.infer<typeof galleryRequest>;
export interface GalleryPhotoRecord {
  id: string;
  src: string;
  eventId: string;
  uploader: string;
  uploadedAt: string;
}
export interface GalleryList {
  photos: GalleryPhotoRecord[];
  events: { id: string; name: string }[];
  nextCursor?: string;
  total: number;
  timeZone: string;
}
