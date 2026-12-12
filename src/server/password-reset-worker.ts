import "dotenv/config";
import { setTimeout as delay } from "node:timers/promises";
import { getMongoClient } from "./infrastructure/mongodb/client.js";
import { appUrl, authMailer } from "./modules/auth/config.js";
import { createToken, hashToken } from "./modules/auth/credentials.js";
import { getAuthStore } from "./modules/auth/store.js";

const send = authMailer();
if (!send) throw new Error("Configure SMTP before starting the password reset worker.");
appUrl();

let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => { stopping = true; });
}

while (!stopping) {
  try {
    const { passwordResetJobs, users } = await getAuthStore();
    const now = new Date();
    const leaseUntil = new Date(+now + 2 * 60 * 1000);
    const job = await passwordResetJobs.findOneAndUpdate(
      { availableAt: { $lte: now }, expiresAt: { $gt: now } },
      { $set: { availableAt: leaseUntil } },
      { sort: { availableAt: 1 }, returnDocument: "after" },
    );

    if (!job) {
      await delay(1_000);
      continue;
    }

    const token = createToken();
    const update = await users.updateOne(
      { emailNormalized: job.email, status: "active", emailVerifiedAt: { $type: "date" } },
      { $set: { passwordReset: { hash: hashToken(token), expiresAt: new Date(Date.now() + 30 * 60 * 1000) } } },
    );
    if (update.modifiedCount) await send(job.email, token);

    await passwordResetJobs.deleteOne({ _id: job._id, availableAt: leaseUntil });
  } catch {
    // Unfinished jobs become eligible again when their lease expires.
    console.error("Password reset worker could not process a job.");
    await delay(5_000);
  }
}

await (await getMongoClient()).close();
