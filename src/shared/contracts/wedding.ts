import { z } from "zod";

export const weddingTimeZones = [...new Set(["UTC", ...Intl.supportedValuesOf("timeZone")])].sort();
export const weddingCurrencies = Intl.supportedValuesOf("currency");

const name = z.string().trim().min(1).max(80);

export const createWeddingRequest = z.object({
  brideName: name,
  groomName: name,
  displayName: z.string().trim().min(1).max(120),
  weddingDate: z.iso.date(),
  primaryLocation: z.string().trim().min(1).max(160),
  description: z.string().trim().max(1000).default(""),
  timeZone: z.string().refine((value) => weddingTimeZones.includes(value)),
  currency: z.string().refine((value) => weddingCurrencies.includes(value)),
}).strict();

export type WeddingDetails = z.infer<typeof createWeddingRequest>;
export type WeddingSummary = WeddingDetails & { id: string; partnerStatus?: "joined" | "pending" | "available" };
export type WeddingMembership = { weddingId: string; role: "admin" | "organizer" };
