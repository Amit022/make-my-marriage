import "dotenv/config";
import { setTimeout as delay } from "node:timers/promises";
import { getMongoClient } from "./infrastructure/mongodb/client.js";
import { appUrl, createMailSender } from "./modules/auth/config.js";
import { hashToken } from "./modules/auth/credentials.js";
import { getEmailInvites, guestInviteMessage, inviteSigningKey, inviteToken, resendSettings } from "./modules/guests/email-invites.js";
import { getGuests } from "./modules/guests/routes.js";
import { getWeddingStore } from "./modules/weddings/store.js";

const send = createMailSender();
const key = inviteSigningKey();
if (resendSettings()) {
  console.info("Guest invitations are sent through the Resend API.");
  process.exit(0);
}
if (!send || !key) {
  const message = "Guest invitations need SMTP settings and GUEST_INVITE_SECRET.";
  if (!process.argv.includes("--if-configured")) throw new Error(message);
  console.info(message);
  process.exit(0);
}
const origin = appUrl();
console.info("Guest invitation worker started.");

let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => { stopping = true; });
}

while (!stopping) {
  try {
    const emailInvites = await getEmailInvites();
    const now = new Date();
    const leaseUntil = new Date(+now + 2 * 60 * 1000);
    const job = await emailInvites.findOneAndUpdate(
      { status: "queued", revokedAt: null, availableAt: { $lte: now } },
      { $set: { availableAt: leaseUntil } },
      { sort: { availableAt: 1 }, returnDocument: "after" },
    );
    if (!job) {
      await delay(1_000);
      continue;
    }

    const lease = { _id: job._id, status: "queued" as const, revokedAt: null, availableAt: leaseUntil };
    const { guests } = await getGuests();
    const { weddings } = await getWeddingStore();
    const [guest, wedding] = await Promise.all([
      guests.findOne({ _id: job.guestId, weddingId: job.weddingId, archivedAt: null }),
      weddings.findOne({ _id: job.weddingId }),
    ]);

    if (!guest?.email || !wedding) {
      await emailInvites.updateOne(lease, { $set: { status: "failed" } });
      continue;
    }

    const token = inviteToken(job._id, key);
    const link = new URL("/rsvp", origin);
    link.hash = token;
    const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    const prepared = await emailInvites.updateOne(lease, { $set: { tokenHash: hashToken(token), expiresAt } });
    if (!prepared.matchedCount) continue;

    try {
      await send(guest.email, "Your wedding invitation",
        guestInviteMessage(guest.displayName, wedding.displayName, link));
    } catch (error) {
      await emailInvites.updateOne(lease, { $set: { status: "failed" } });
      const responseCode = error && typeof error === "object" && "responseCode" in error
        && typeof error.responseCode === "number" ? error.responseCode : undefined;
      console.error(responseCode
        ? `Guest invitation email delivery failed (SMTP ${responseCode}).`
        : "Guest invitation email delivery failed.");
      continue;
    }
    await emailInvites.updateOne(lease, { $set: { status: "sent", sentAt: new Date() } });
  } catch {
    console.error("Guest invitation worker could not process a job.");
    await delay(5_000);
  }
}

await (await getMongoClient()).close();
