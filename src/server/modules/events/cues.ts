import type { ObjectId } from "mongodb";
import type { EventCue } from "../../../shared/contracts/event-cue.js";
import { getDatabase } from "../../infrastructure/mongodb/client.js";

export type CueRecord = {
  _id: ObjectId;
  weddingId: ObjectId;
  eventId: ObjectId | null;
  location?: string;
  contact?: string;
  title: string;
  startsAt: Date;
  timeZone: string;
  notes: string;
  tag?: EventCue["tag"];
  guestVisible: false;
  revision: number;
  createdBy: ObjectId;
  updatedBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
};

async function initialize() {
  const items = (await getDatabase()).collection<CueRecord>("scheduleItems");
  await items.createIndex({ weddingId: 1, eventId: 1, archivedAt: 1, startsAt: 1, _id: 1 });
  return items;
}

let store: ReturnType<typeof initialize> | undefined;
export function getCueStore() {
  return store ??= initialize().catch((error: unknown) => { store = undefined; throw error; });
}

export function serializeCue(cue: CueRecord): EventCue {
  return { id: cue._id.toHexString(), title: cue.title, notes: cue.notes ?? "", location: cue.location ?? "", contact: cue.contact ?? "", tag: cue.tag ?? null, startsAt: cue.startsAt.toISOString(), revision: cue.revision };
}
