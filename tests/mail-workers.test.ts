import { ObjectId } from "mongodb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  send: vi.fn(), close: vi.fn(), delay: vi.fn(), lease: vi.fn(), update: vi.fn(),
  guest: vi.fn(), wedding: vi.fn(), resetLease: vi.fn(), resetRemove: vi.fn(), userUpdate: vi.fn(),
}));

vi.mock("dotenv/config", () => ({}));
vi.mock("node:timers/promises", () => ({ setTimeout: mocks.delay }));
vi.mock("../src/server/infrastructure/mongodb/client.js", () => ({ getMongoClient: async () => ({ close: mocks.close }) }));
vi.mock("../src/server/modules/auth/config.js", () => ({
  appUrl: () => new URL("https://wedding.example.com"),
  authMailer: () => mocks.send,
  createMailSender: () => mocks.send,
}));
vi.mock("../src/server/modules/guests/email-invites.js", async (original) => ({
  ...await original<typeof import("../src/server/modules/guests/email-invites.js")>(),
  resendSettings: () => null,
  inviteSigningKey: () => Buffer.alloc(32, 1),
  getEmailInvites: async () => ({ findOneAndUpdate: mocks.lease, updateOne: mocks.update }),
}));
vi.mock("../src/server/modules/guests/routes.js", () => ({ getGuests: async () => ({ guests: { findOne: mocks.guest } }) }));
vi.mock("../src/server/modules/weddings/store.js", () => ({ getWeddingStore: async () => ({ weddings: { findOne: mocks.wedding } }) }));
vi.mock("../src/server/modules/auth/store.js", () => ({
  getAuthStore: async () => ({
    users: { updateOne: mocks.userUpdate },
    passwordResetJobs: { findOneAndUpdate: mocks.resetLease, deleteOne: mocks.resetRemove },
  }),
}));

let stop: () => void;
beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.spyOn(process, "on").mockImplementation((event, listener) => {
    if (event === "SIGTERM") stop = listener as () => void;
    return process;
  });
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.delay.mockImplementation(async () => stop());
});

afterEach(() => vi.restoreAllMocks());

it.each([true, false])("handles guest email delivery when SMTP success is %s", async (success) => {
  const job = { _id: new ObjectId(), weddingId: new ObjectId(), guestId: new ObjectId() };
  mocks.lease.mockResolvedValueOnce(job).mockResolvedValueOnce(null);
  mocks.update.mockResolvedValue({ matchedCount: 1 });
  mocks.guest.mockResolvedValue({ email: "mira@example.com", displayName: "Mira" });
  mocks.wedding.mockResolvedValue({ displayName: "Asha & Amit" });
  if (!success) mocks.send.mockRejectedValueOnce({ responseCode: 550 });
  await import("../src/server/guest-invite-worker.js");
  expect(mocks.send).toHaveBeenCalledWith("mira@example.com", "Your wedding invitation", expect.stringContaining("/rsvp#"));
  expect(mocks.update).toHaveBeenLastCalledWith(expect.objectContaining({ _id: job._id }), {
    $set: expect.objectContaining({ status: success ? "sent" : "failed" }),
  });
  expect(mocks.close).toHaveBeenCalledOnce();
});

it("marks a queued guest invitation failed when its recipient was removed", async () => {
  const job = { _id: new ObjectId(), weddingId: new ObjectId(), guestId: new ObjectId() };
  mocks.lease.mockResolvedValueOnce(job).mockResolvedValueOnce(null);
  mocks.guest.mockResolvedValue(null);
  await import("../src/server/guest-invite-worker.js");
  expect(mocks.send).not.toHaveBeenCalled();
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ _id: job._id }), { $set: { status: "failed" } });
});

it.each([1, 0])("deletes the leased password reset job when matching accounts number %s", async (modifiedCount) => {
  const job = { _id: new ObjectId(), email: "mira@example.com" };
  mocks.resetLease.mockResolvedValueOnce(job).mockResolvedValueOnce(null);
  mocks.userUpdate.mockResolvedValue({ modifiedCount });
  await import("../src/server/password-reset-worker.js");
  expect(mocks.send).toHaveBeenCalledTimes(modifiedCount);
  expect(mocks.resetRemove).toHaveBeenCalledWith({ _id: job._id, availableAt: expect.any(Date) });
  expect(mocks.close).toHaveBeenCalledOnce();
});
