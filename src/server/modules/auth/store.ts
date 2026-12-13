import { type Db, type ObjectId, MongoServerError } from "mongodb";
import { getDatabase } from "../../infrastructure/mongodb/client.js";
import { hashToken } from "./credentials.js";

interface AccountToken {
  hash: string;
  expiresAt: Date;
}

export interface PlannerAccount {
  _id: ObjectId;
  emailNormalized: string;
  displayName: string;
  passwordHash: string;
  accountKind?: "couple" | "organizer" | "guest";
  status: "pending" | "active" | "disabled";
  emailVerifiedAt: Date | null;
  sessionVersion: string;
  verification?: AccountToken;
  passwordReset?: AccountToken;
  createdAt: Date;
  updatedAt: Date;
}

interface Session {
  userId: ObjectId;
  tokenHash: string;
  sessionVersion: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}

interface PasswordResetJob {
  email: string;
  availableAt: Date;
  expiresAt: Date;
}

interface RateWindow {
  _id: string;
  count: number;
  expiresAt: Date;
}

function collections(db: Db) {
  return {
    users: db.collection<PlannerAccount>("users"),
    sessions: db.collection<Session>("sessions"),
    passwordResetJobs: db.collection<PasswordResetJob>("passwordResetJobs"),
    rateWindows: db.collection<RateWindow>("authRateWindows"),
  };
}

let store: Promise<ReturnType<typeof collections>> | undefined;

export function getAuthStore() {
  store ??= getDatabase().then(async (db) => {
    const result = collections(db);
    await Promise.all([
      result.users.createIndex({ emailNormalized: 1 }, { unique: true }),
      result.users.createIndex({ "passwordReset.hash": 1 }, { sparse: true }),
      result.sessions.createIndex({ tokenHash: 1 }, { unique: true }),
      result.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      result.passwordResetJobs.createIndex({ availableAt: 1 }),
      result.passwordResetJobs.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      result.rateWindows.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ]);
    return result;
  }).catch((error: unknown) => {
    store = undefined;
    throw error;
  });
  return store;
}

export function isDuplicateKey(error: unknown) {
  return error instanceof MongoServerError && error.code === 11000;
}

export async function consumeRateLimit(scope: string, key: string, limit: number) {
  const { rateWindows } = await getAuthStore();
  const windowMs = 15 * 60 * 1000;
  const window = Math.floor(Date.now() / windowMs);
  const id = `${scope}:${hashToken(key)}:${window}`;
  const expiresAt = new Date((window + 1) * windowMs);
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt } };

  const entry = await rateWindows.findOneAndUpdate(
    { _id: id }, update, { upsert: true, returnDocument: "after" },
  ).catch((error: unknown) => {
    if (!isDuplicateKey(error)) throw error;
    return rateWindows.findOneAndUpdate({ _id: id }, update, { returnDocument: "after" });
  });

  return { allowed: (entry?.count ?? limit + 1) <= limit, retryAfter: Math.max(1, Math.ceil((+expiresAt - Date.now()) / 1000)) };
}
