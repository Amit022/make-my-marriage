import { createHmac } from "node:crypto";
import { ObjectId } from "mongodb";
import type { InviteDeliveryStatus } from "../../../shared/contracts/guest.js";
import { getDatabase } from "../../infrastructure/mongodb/client.js";

interface EmailInvite {
  _id: ObjectId;
  weddingId: ObjectId;
  guestId: ObjectId;
  tokenHash?: string;
  expiresAt?: Date;
  status: InviteDeliveryStatus;
  availableAt: Date;
  sentAt?: Date;
  requiresAccount?: boolean;
  acceptedBy?: ObjectId;
  acceptedAt?: Date;
  revokedAt?: Date | null;
}

async function initialize() {
  const db = await getDatabase();
  const emailInvites = db.collection<EmailInvite>("guestEmailInvites");
  await Promise.all([
    emailInvites.createIndex({ weddingId: 1, guestId: 1 }, { unique: true }),
    emailInvites.createIndex({ tokenHash: 1 }, { sparse: true, unique: true }),
    emailInvites.createIndex({ status: 1, availableAt: 1 }),
  ]);
  return emailInvites;
}

let store: ReturnType<typeof initialize> | undefined;

export function getEmailInvites() {
  store ??= initialize().catch((error: unknown) => {
    store = undefined;
    throw error;
  });
  return store;
}

export function inviteSigningKey() {
  const secret = process.env.GUEST_INVITE_SECRET;
  return secret && /^[a-f\d]{64}$/i.test(secret) ? Buffer.from(secret, "hex") : null;
}

export function inviteToken(id: ObjectId, key: Buffer) {
  return createHmac("sha256", key).update(`guest-rsvp:${id.toHexString()}`).digest("base64url");
}
