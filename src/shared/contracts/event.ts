import { z } from "zod";
import { weddingTimeZones } from "./wedding.js";

export const eventSuggestions = [
  { type: "mehendi", name: "Mehendi" },
  { type: "haldi", name: "Haldi" },
  { type: "sangeet", name: "Sangeet" },
  { type: "ceremony", name: "Wedding Ceremony" },
  { type: "reception", name: "Reception" },
] as const;

const location = z.object({
  name: z.string().trim().min(1, "Enter a venue or location.").max(160),
  address: z.string().trim().max(500).nullable().default(null),
  mapUrl: z.url({ protocol: /^https?$/ }).max(2048).nullable().default(null),
}).strict();

export const eventDetailsRequest = z.object({
  name: z.string().trim().min(1, "Enter the event name.").max(120),
  eventType: z.enum(["custom", ...eventSuggestions.map(({ type }) => type)]).default("custom"),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime().nullable().default(null),
  timeZone: z.string().refine((zone) => weddingTimeZones.includes(zone), "Choose a valid time zone."),
  location,
  description: z.string().trim().max(2000).default(""),
  guestNotes: z.string().trim().max(1000).default(""),
}).strict().refine(({ startsAt, endsAt }) => !endsAt || Date.parse(endsAt) > Date.parse(startsAt), {
  path: ["endsAt"], message: "End time must be after start time.",
});

export type EventDetails = z.infer<typeof eventDetailsRequest>;
export type WeddingEvent = EventDetails & { id: string; revision: number };
export type EventList = { events: WeddingEvent[]; nextCursor: string | null };
export type EventView = "upcoming" | "past";
