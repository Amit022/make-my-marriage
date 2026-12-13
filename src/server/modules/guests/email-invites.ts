import { createHmac } from "node:crypto";
import { ObjectId } from "mongodb";
import type { GuestInviteDecision, InviteDeliveryStatus } from "../../../shared/contracts/guest.js";
import { getDatabase } from "../../infrastructure/mongodb/client.js";
import { appUrl } from "../auth/config.js";
import { hashToken } from "../auth/credentials.js";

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
  decision?: GuestInviteDecision;
  decisionAt?: Date;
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

export function resendSettings() {
  const { RESEND_API_KEY, VERCEL, SMTP_HOST, SMTP_USER, SMTP_PASSWORD, AUTH_EMAIL_FROM } = process.env;
  const apiKey = RESEND_API_KEY || (
    VERCEL === "1" && SMTP_HOST === "smtp.resend.com" && SMTP_USER === "resend" ? SMTP_PASSWORD : undefined
  );
  return apiKey && AUTH_EMAIL_FROM ? { apiKey, from: AUTH_EMAIL_FROM } : null;
}

export function guestInviteMessage(guestName: string, weddingName: string, link: URL) {
  return `Hello ${guestName},\n\nYou’re invited to ${weddingName}. Open your personal link to accept the invitation and RSVP when your events are available.\n\n${link.href}\n\nPlease keep this link private.`;
}

export async function deliverGuestInvite(
  settings: NonNullable<ReturnType<typeof resendSettings>>, key: Buffer,
  weddingId: ObjectId, guestId: ObjectId, guest: { email: string; displayName: string }, weddingName: string,
): Promise<InviteDeliveryStatus> {
  const now = new Date();
  const availableAt = new Date(+now + 2 * 60 * 1000);
  const invites = await getEmailInvites();
  const job = await invites.findOneAndUpdate(
    { weddingId, guestId, status: "queued", revokedAt: null, availableAt: { $lte: now } },
    { $set: { availableAt } },
    { returnDocument: "after" },
  );
  if (!job) return (await invites.findOne({ weddingId, guestId }))?.status ?? "failed";

  const lease = { _id: job._id, status: "queued" as const, revokedAt: null, availableAt };
  const token = inviteToken(job._id, key);
  const link = new URL("/rsvp", appUrl());
  link.hash = token;
  const expiresAt = new Date(+now + 90 * 24 * 60 * 60 * 1000);
  const prepared = await invites.updateOne(lease, { $set: { tokenHash: hashToken(token), expiresAt } });
  if (!prepared.matchedCount) return "failed";

  let status: InviteDeliveryStatus = "failed";
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${settings.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `guest-invite/${job._id}/${job.sentAt?.getTime() ?? "first"}`,
      },
      body: JSON.stringify({
        from: settings.from, to: [guest.email], subject: "Your wedding invitation",
        text: guestInviteMessage(guest.displayName, weddingName, link),
      }),
      signal: AbortSignal.timeout(8_000),
    });
    await response.body?.cancel();
    if (response.ok) status = "sent";
    else console.error("Guest invitation rejected by Resend", response.status);
  } catch {
    console.error("Guest invitation could not reach Resend.");
  }

  const updated = await invites.updateOne(lease, {
    $set: status === "sent" ? { status, sentAt: new Date() } : { status },
  });
  return updated.matchedCount ? status : "failed";
}
