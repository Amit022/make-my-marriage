import { type ObjectId } from "mongodb";
import type { WeddingDetails, WeddingMembership, WeddingSummary } from "../../../shared/contracts/wedding.js";
import { getDatabase } from "../../infrastructure/mongodb/client.js";

interface Wedding extends WeddingDetails {
  _id: ObjectId;
  createdBy: ObjectId;
  creatorSide?: "bride" | "groom";
  partnerInvite?: { email: string; hash: string; expiresAt: Date };
  onboardingPending?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface Membership {
  weddingId: ObjectId;
  userId: ObjectId;
  role: WeddingMembership["role"];
  status: "active" | "revoked";
  createdAt: Date;
}

async function initializeStore() {
  const db = await getDatabase();
  const weddings = db.collection<Wedding>("weddings");
  const memberships = db.collection<Membership>("memberships");
  await Promise.all([
    weddings.createIndex({ createdBy: 1 }, { unique: true }),
    weddings.createIndex({ "partnerInvite.hash": 1 }, { sparse: true, unique: true }),
    memberships.createIndex({ userId: 1, weddingId: 1 }, { unique: true }),
    memberships.createIndex({ userId: 1, status: 1, createdAt: 1 }),
  ]);
  return { weddings, memberships };
}

let store: ReturnType<typeof initializeStore> | undefined;

export function getWeddingStore() {
  store ??= initializeStore().catch((error: unknown) => {
    store = undefined;
    throw error;
  });
  return store;
}

export async function listMemberships(userId: ObjectId): Promise<WeddingMembership[]> {
  const { memberships } = await getWeddingStore();
  const results = await memberships.find({ userId, status: "active" }).sort({ createdAt: 1 }).toArray();
  return results.map(({ weddingId, role }) => ({ weddingId: weddingId.toHexString(), role }));
}

export function weddingSummary(wedding: Wedding): WeddingSummary {
  const {
    _id, brideName, groomName, displayName, weddingDate, primaryLocation, description, timeZone, currency,
  } = wedding;
  return { id: _id.toHexString(), brideName, groomName, displayName, weddingDate, primaryLocation, description, timeZone, currency };
}
