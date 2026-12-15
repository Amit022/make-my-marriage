import { z } from "zod";

export const eventCueInput = z.object({
  title: z.string().trim().min(1, "Enter a cue title.").max(160),
  startsAt: z.iso.datetime(),
  notes: z.string().trim().max(1000).default(""),
}).strict();

export const eventCueEdit = eventCueInput.extend({ expectedRevision: z.number().int().positive() });
export type EventCueInput = z.infer<typeof eventCueInput>;
export type EventCue = EventCueInput & { id: string; revision: number };
