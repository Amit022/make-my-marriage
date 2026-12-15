import { z } from "zod";
import { weddingTimeZones } from "./wedding.js";
import type { GuestResponseStatus } from "./guest.js";

export const eventStreamStates = ["live", "upcoming", "ended", "unavailable"] as const;
export const eventStreamRequest = z.object({
  youtubeUrl: z.url({ protocol: /^https$/ }).max(2048).refine((value) => {
    let url: URL;
    try { url = new URL(value); } catch { return false; }
    if (url.username || url.password || url.port) return false;
    const videoId = /^[A-Za-z\d_-]{11}$/;
    if (url.hostname === "youtu.be") return videoId.test(url.pathname.slice(1));
    if (!["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) return false;
    if (url.pathname === "/watch") return videoId.test(url.searchParams.get("v") ?? "");
    return /^\/live\/[A-Za-z\d_-]{11}\/?$/.test(url.pathname)
      || /^\/(?:@[\w.-]+|channel\/[\w-]+)\/live\/?$/.test(url.pathname);
  }, "Enter a valid HTTPS YouTube livestream link."),
  visibility: z.enum(["hidden", "visible"]),
  state: z.enum(eventStreamStates),
}).strict();
export type EventStream = z.infer<typeof eventStreamRequest>;

export const eventSuggestions = [
  { type: "mehendi", name: "Mehendi" },
  { type: "haldi", name: "Haldi" },
  { type: "sangeet", name: "Sangeet" },
  { type: "ceremony", name: "Wedding Ceremony" },
  { type: "reception", name: "Reception" },
  { type: "engagement", name: "Engagement" },
  { type: "roka", name: "Roka" },
  { type: "welcome_dinner", name: "Welcome Dinner" },
  { type: "cocktail", name: "Cocktail Party" },
  { type: "baraat", name: "Baraat" },
  { type: "varmala", name: "Varmala" },
  { type: "vidai", name: "Vidai" },
  { type: "farewell_brunch", name: "Farewell Brunch" },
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
export type WeddingEvent = EventDetails & { id: string; revision: number; stream?: EventStream };
export type EventRsvpCounts = Record<GuestResponseStatus, number>;
export type WeddingEventDetails = WeddingEvent & { rsvpCounts: EventRsvpCounts };
export type EventList = { events: (WeddingEvent & { rsvpCounts?: EventRsvpCounts })[]; total?: number; nextCursor: string | null };
export type EventView = "upcoming" | "past";
