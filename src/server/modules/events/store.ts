import type { ObjectId } from "mongodb";
import { eventStreamRequest, type EventDetails, type EventStream, type GuestEventStream, type WeddingEvent } from "../../../shared/contracts/event.js";
import { getDatabase } from "../../infrastructure/mongodb/client.js";

export interface WeddingEventRecord extends Omit<EventDetails, "startsAt" | "endsAt"> {
  _id: ObjectId;
  weddingId: ObjectId;
  startsAt: Date;
  endsAt: Date | null;
  revision: number;
  createdBy: ObjectId;
  updatedBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  stream?: EventStream;
}

let store: ReturnType<typeof initialize> | undefined;

async function initialize() {
  const db = await getDatabase();
  const events = db.collection<WeddingEventRecord>("events");
  const audit = db.collection("auditEvents");
  await events.createIndex({ weddingId: 1, deletedAt: 1, startsAt: 1, _id: 1 });
  return { events, audit };
}

export function getEventStore() {
  return store ??= initialize().catch((error: unknown) => {
    store = undefined;
    throw error;
  });
}

export function eventDetails(record: WeddingEventRecord): WeddingEvent {
  const { _id, name, eventType, startsAt, endsAt, timeZone, location, description, guestNotes, revision } = record;
  return {
    id: _id.toHexString(), name, eventType: eventType ?? "custom", startsAt: startsAt.toISOString(),
    endsAt: endsAt?.toISOString() ?? null, timeZone,
    location: { name: location?.name ?? "", address: location?.address ?? null, mapUrl: location?.mapUrl ?? null },
    description: description ?? "", guestNotes: guestNotes ?? "", revision: revision ?? 0, stream: record.stream,
  };
}

export function guestEventStream(value: unknown): GuestEventStream | undefined {
  const stream = eventStreamRequest.safeParse(value);
  if (!stream.success || stream.data.visibility !== "visible") return undefined;
  const { state, youtubeUrl } = stream.data;
  return { state, ...(state === "live" || state === "upcoming" ? { watchUrl: youtubeUrl } : {}) };
}
