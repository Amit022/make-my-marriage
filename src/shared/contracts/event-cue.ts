import { z } from "zod";

export const eventCueTags = {
  setup: { label: "Setup", tone: "neutral" },
  main_stage: { label: "Main stage", tone: "rose" },
  highlight: { label: "Highlight", tone: "green" },
  party: { label: "Party", tone: "neutral" },
} as const;

export const eventCueInput = z.object({
  location: z.string().trim().max(160).default(""),
  contact: z.string().trim().max(160).default(""),
  title: z.string().trim().min(1, "Enter a cue title.").max(160),
  startsAt: z.iso.datetime(),
  tag: z.enum(["setup", "main_stage", "highlight", "party"]).nullable().default(null),
  notes: z.string().trim().max(1000).default(""),
}).strict();

export const eventCueEdit = eventCueInput.extend({ expectedRevision: z.number().int().positive() });
export type EventCueInput = z.infer<typeof eventCueInput>;
export type EventCue = EventCueInput & { id: string; revision: number };

export type ScheduleCue = EventCue & { eventId: string | null; eventName?: string; timeZone: string };
