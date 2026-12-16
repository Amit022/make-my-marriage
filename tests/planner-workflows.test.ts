import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import { DeleteObjectsCommand, GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { ObjectId } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import app from "../src/index.js";
import { getMongoClient } from "../src/server/infrastructure/mongodb/client.js";
import { createToken, hashToken } from "../src/server/modules/auth/credentials.js";
import { getAuthStore } from "../src/server/modules/auth/store.js";
import { getEmailInvites } from "../src/server/modules/guests/email-invites.js";

let replica: MongoMemoryReplSet;
let server: Server;
let origin: string;

beforeAll(async () => {
  replica = await MongoMemoryReplSet.create();
  vi.stubEnv("MONGODB_URI", replica.getUri());
  vi.stubEnv("MONGODB_DATABASE", "planner_test");
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a test port.");
  origin = `http://127.0.0.1:${address.port}`;
  vi.stubEnv("APP_BASE_URL", origin);
}, 180_000);

afterAll(async () => {
  if (server?.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
  if (replica) {
    await (await getMongoClient()).close();
    await replica.stop();
  }
  vi.unstubAllEnvs();
});

function browser() {
  let cookie = "";
  return async (path: string, status: number, method = "GET", body?: object) => {
    const response = await fetch(`${origin}/api/v1${path}`, {
      method, headers: { Origin: origin, Cookie: cookie, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    const data = response.status === 204 ? null : await response.json();
    expect(response.status, `${method} ${path} ${JSON.stringify(data)}`).toBe(status);
    return data;
  };
}

const wedding = {
  brideName: "Asha Singh", groomName: "Amit Das", displayName: "Asha & Amit",
  weddingDate: "2030-12-01", primaryLocation: "Kolkata", timeZone: "UTC", currency: "INR",
};
const event = {
  name: "Sangeet", eventType: "sangeet", startsAt: "2030-12-01T13:30:00Z",
  timeZone: "UTC", location: { name: "Darbar Hall" },
};
const cue = { title: "Open the doors", startsAt: "2030-12-01T13:15:00Z", tag: "setup" };
const password = "Local-test-passphrase-123!";

async function planner() {
  const request = browser();
  const email = `${randomUUID()}@example.com`;
  const account = await request("/auth/register", 201, "POST", { email, password, displayName: "Asha" });
  const created = await request("/weddings", 201, "POST", { wedding, creatorSide: "bride", firstEvent: null });
  return { request, email, userId: account.user.id, path: `/weddings/${created.id}` };
}

it("persists the onboarding profile and signs in and out", async () => {
  const { request, path, email } = await planner();
  expect(await request(`${path}/dashboard`, 200)).toMatchObject({ wedding: { brideName: "Asha Singh" } });
  expect(await request("/auth/me", 200)).toMatchObject({ user: { email }, memberships: [{ role: "admin" }] });
  expect(await request("/auth/me", 200, "PATCH", { displayName: "Asha Singh" })).toMatchObject({ displayName: "Asha Singh" });
  await request("/auth/logout", 204, "POST", {});
  await request("/auth/me", 401);
  await request("/auth/login", 401, "POST", { email, password: "Wrong-password" });
  expect(await request("/auth/login", 200, "POST", { email, password })).toMatchObject({ user: { displayName: "Asha Singh" } });
});

it("paginates events, enforces revisions, manages streams and cues, and soft-deletes events", async () => {
  const { request, path } = await planner();
  const first = await request(`${path}/events`, 201, "POST", event);
  const second = await request(`${path}/events`, 201, "POST", { ...event, startsAt: "2030-12-02T13:30:00Z", name: "Reception" });
  const eventPath = `${path}/events/${first.id}`;
  const page = await request(`${path}/events?limit=1&includeTotal=true&includeRsvps=true`, 200);
  expect(page).toMatchObject({ total: 2, nextCursor: first.id, events: [{ id: first.id, rsvpCounts: { attending: 0 } }] });
  expect(await request(`${path}/events?cursor=${page.nextCursor}`, 200)).toMatchObject({ events: [{ id: second.id }] });
  await request(eventPath, 409, "PATCH", { ...event, expectedRevision: 0 });
  expect(await request(eventPath, 200, "PATCH", { ...event, name: "Sangeet Night", expectedRevision: 1 })).toMatchObject({ revision: 2 });
  const streamPath = `${eventPath}/youtube-live`;
  const stream = { youtubeUrl: "https://youtu.be/abcdefghijk", visibility: "visible", state: "upcoming" };
  expect(await request(streamPath, 200, "PUT", stream)).toMatchObject({ stream });
  expect(await request(streamPath, 200, "DELETE")).not.toHaveProperty("stream");
  const createdCue = await request(`${eventPath}/cues`, 201, "POST", cue);
  const cuePath = `${eventPath}/cues/${createdCue.id}`;
  await request(cuePath, 200, "PATCH", { ...cue, expectedRevision: 1, title: "Doors and welcome drinks" });
  await request(cuePath, 409, "PATCH", { ...cue, expectedRevision: 1 });
  expect(await request(`${eventPath}/cues`, 200)).toMatchObject({ cues: [{ title: "Doors and welcome drinks" }] });
  await request(`${path}/schedule`, 201, "POST", { ...cue, title: "Vendor arrival" });
  expect(await request(`${path}/schedule`, 200)).toMatchObject({
    cues: [{ eventId: first.id, eventName: "Sangeet Night" }, { eventId: null, title: "Vendor arrival" }],
  });
  await request(eventPath, 400, "DELETE", {});
  await request(eventPath, 204, "DELETE", { confirm: true });
  await request(eventPath, 404);
});

it("links and completes tasks and rejects changes based on outdated revisions", async () => {
  const { request, path, userId } = await planner();
  const { id: eventId } = await request(`${path}/events`, 201, "POST", event);
  const taskPath = `${path}/tasks`;
  const task = await request(taskPath, 201, "POST", {
    title: "Confirm venue", description: "", assigneeId: userId, eventId: null, dueDate: "2020-01-01", status: "todo",
  });
  expect(await request(`${taskPath}/options`, 200)).toMatchObject({ owners: [{ id: userId }], events: [{ id: eventId }] });
  expect(await request(`${taskPath}/summary`, 200)).toMatchObject({ total: 1, overdue: 1, done: 0 });
  expect(await request(`${taskPath}/due-next`, 200)).toMatchObject({ tasks: [{ id: task.id }] });
  const itemPath = `${taskPath}/${task.id}`;
  await request(itemPath, 200, "PATCH", { eventId, expectedRevision: task.revision });
  await request(itemPath, 409, "PATCH", { status: "done", expectedRevision: task.revision });
  await request(itemPath, 200, "PATCH", { status: "done", expectedRevision: task.revision + 1 });
  expect(await request(`${taskPath}?eventId=${eventId}&status=done`, 200)).toMatchObject({ tasks: [{ id: task.id, status: "done", eventId }] });
  expect(await request(`${taskPath}/summary`, 200)).toMatchObject({ total: 1, overdue: 0, done: 1 });
});

it("manages the guest directory and assigns guests to an event without duplicates", async () => {
  const { request, path } = await planner();
  const { id: eventId } = await request(`${path}/events`, 201, "POST", event);
  const guestPath = `${path}/guests`;
  const guest = { displayName: "Mira Sen", email: "MIRA@example.com", groupName: "Bride’s side", householdName: "Sen Family" };
  const { id } = await request(guestPath, 201, "POST", guest);
  await request(guestPath, 409, "POST", guest);
  const assignment = `${path}/events/${eventId}/guests`;
  expect(await request(assignment, 200, "POST", { guestIds: [id, id] })).toEqual({ added: 1, removed: 0 });
  expect(await request(assignment, 200, "POST", { guestIds: [id] })).toEqual({ added: 0, removed: 0 });
  expect(await request(`${guestPath}?eventId=${eventId}`, 200)).toMatchObject({ total: 1, guests: [{ email: "mira@example.com", eventIds: [eventId] }] });
  expect(await request(`${guestPath}/options`, 200)).toMatchObject({ events: [{ id: eventId }] });
  expect(await request(`${guestPath}/summary`, 200)).toMatchObject({ invited: 0, households: 0 });
  expect(await request(assignment, 200, "POST", { guestIds: [], removeGuestIds: [id] })).toEqual({ added: 0, removed: 1 });
  expect(await request(`${guestPath}?eventId=${eventId}`, 200)).toMatchObject({ guests: [] });
  await request(`${guestPath}/${id}`, 204, "DELETE", { confirm: true });
  expect(await request(guestPath, 200)).toMatchObject({ total: 0 });
});

it("tracks a vendor installment and records a retried payment only once", async () => {
  const { request, path } = await planner();
  const vendorInput = { name: "Darbar Catering", category: "Catering", eventId: null, agreedAmountMinor: 100_000 };
  await request(`${path}/budget/target`, 200, "PUT", { targetMinor: 120_000 });
  const { id } = await request(`${path}/vendors`, 201, "POST", vendorInput);
  const vendorPath = `${path}/vendors/${id}`;
  const vendor = await request(`${vendorPath}/installments`, 201, "POST", { name: "Deposit", dueDate: "2030-11-01", amountMinor: 40_000 });
  const payment = { installmentId: vendor.installments[0].id, date: "2020-10-01", method: "UPI", amountMinor: 40_000, requestId: randomUUID() };
  await request(`${vendorPath}/payments`, 201, "POST", payment);
  await request(`${vendorPath}/payments`, 200, "POST", payment);
  const budget = await request(`${path}/budget`, 200);
  expect(budget).toMatchObject({ targetMinor: 120_000, vendors: [{ name: vendorInput.name, payments: [payment] }] });
  expect(budget.vendors[0].payments).toHaveLength(1);
});

async function inviteRecipient(displayName: string) {
  const request = browser();
  const email = `${randomUUID()}@example.com`;
  const { user } = await request("/auth/register", 201, "POST", { email, password, displayName });
  return { request, email, id: user.id };
}

it("replaces and revokes organizer links and enforces manager permission after acceptance", async () => {
  const admin = await planner();
  const organizer = await inviteRecipient("Mira");
  const path = admin.path;
  const invite = `${path}/organizer-invite`;
  const accept = "/weddings/organizer-invite/accept";
  const { token: oldToken } = await admin.request(invite, 201, "POST", { email: organizer.email });
  await admin.request(invite, 409, "POST", { email: organizer.email });
  const roster = await admin.request(`${path}/members`, 200);
  expect(roster).toMatchObject({ invitations: [{ email: organizer.email }] });
  await admin.request(`${path}/organizer-invites/${roster.invitations[0].id}`, 204, "DELETE");
  await organizer.request(accept, 404, "POST", { token: oldToken });
  const { token: original } = await admin.request(invite, 201, "POST", { email: organizer.email });
  const { token } = await admin.request(invite, 201, "POST", { email: organizer.email, replace: true });
  await organizer.request(accept, 404, "POST", { token: original });
  await admin.request(accept, 404, "POST", { token });
  await organizer.request(accept, 200, "POST", { token });
  await organizer.request(accept, 404, "POST", { token });
  await admin.request(invite, 409, "POST", { email: organizer.email });
  expect(await admin.request(`${path}/members`, 200)).toMatchObject({
    members: [{ role: "admin" }, { id: organizer.id, role: "organizer" }], invitations: [],
  });
  await organizer.request(`${path}/budget`, 404);
  await organizer.request(`${path}/members`, 403);
  const { id: eventId } = await organizer.request(`${path}/events`, 201, "POST", event);
  await organizer.request(`${path}/events/${eventId}`, 403, "DELETE", { confirm: true });
  await admin.request(`${path}/members/${organizer.id}`, 204, "DELETE");
  await organizer.request(`${path}/events`, 404);
});

it("accepts an email-bound partner link once and closes the second admin slot", async () => {
  const admin = await planner();
  const partner = await inviteRecipient("Amit");
  const invite = `${admin.path}/partner-invite`;
  const accept = "/weddings/partner-invite/accept";
  await admin.request(invite, 400, "POST", { email: admin.email });
  const { token: revoked } = await admin.request(invite, 201, "POST", { email: partner.email });
  expect(await admin.request(`${admin.path}/dashboard`, 200)).toMatchObject({ wedding: { partnerStatus: "pending" } });
  await admin.request(invite, 204, "DELETE");
  await partner.request(accept, 404, "POST", { token: revoked });
  const { token } = await admin.request(invite, 201, "POST", { email: partner.email });
  await admin.request(accept, 404, "POST", { token });
  await partner.request(accept, 200, "POST", { token });
  expect(await partner.request(`${admin.path}/dashboard`, 200)).toMatchObject({ wedding: { partnerStatus: "joined" } });
  await partner.request(`${admin.path}/budget`, 200);
  await admin.request(invite, 409, "POST", { email: "third@example.com" });
});

it.each([true, false])("supports scoped RSVPs when account required is %s", async (requiresAccount) => {
  const admin = await planner();
  const assigned = await admin.request(`${admin.path}/events`, 201, "POST", { ...event, description: "Private planner notes" });
  const unassigned = await admin.request(`${admin.path}/events`, 201, "POST", { ...event, name: "Private brunch" });
  const directory = `${admin.path}/guests`;
  const guest = await admin.request(directory, 201, "POST", {
    displayName: "Mira Sen", email: `${randomUUID()}@example.com`, groupName: "Bride’s side", eventIds: [assigned.id],
  });
  const token = createToken();
  await (await getEmailInvites()).insertOne({
    _id: new ObjectId(), weddingId: new ObjectId(admin.path.split("/").at(-1)),
    guestId: new ObjectId(guest.id), status: "sent", availableAt: new Date(),
    expiresAt: new Date(Date.now() + 60_000), tokenHash: hashToken(token), requiresAccount,
  });
  const request = browser();
  const base = "/guest/rsvp";
  const reply = { token, eventId: assigned.id, response: "attending" };
  await request(`${base}/read`, 404, "POST", { token: createToken() });
  if (requiresAccount) {
    expect(await request(`${base}/read`, 200, "POST", { token })).toMatchObject({ next: "sign-up", email: guest.email });
    await request(`${base}/reply`, 403, "POST", reply);
    await admin.request(`${base}/accept`, 403, "POST", { token });
    await request(`${base}/register`, 204, "POST", { token, password });
    await request(`${base}/register`, 409, "POST", { token, password });
    await request(`${base}/respond`, 204, "POST", { token, decision: "maybe" });
    expect(await request(`${base}/read`, 200, "POST", { token })).toMatchObject({ next: "accept", decision: "maybe" });
    await request(`${base}/accept`, 204, "POST", { token });
  } else {
    await request(`${base}/register`, 403, "POST", { token, password });
  }
  const page = await request(`${base}/read`, 200, "POST", { token });
  expect(page.events).toHaveLength(1);
  expect(page.events[0]).toMatchObject({ id: assigned.id, response: "no_response" });
  expect(page.events[0]).not.toHaveProperty("description");
  await request(`${base}/reply`, 404, "POST", { ...reply, eventId: unassigned.id });
  expect(await request(`${base}/reply`, 200, "POST", reply)).toEqual({ response: "attending" });
  const assignment = `${admin.path}/events/${assigned.id}/guests`;
  await admin.request(assignment, 409, "POST", { guestIds: [], removeGuestIds: [guest.id] });
  expect(await admin.request(`${admin.path}/events/${assigned.id}`, 200)).toMatchObject({ rsvpCounts: { attending: 1 } });
  await admin.request(assignment, 200, "POST", { guestIds: [], removeGuestIds: [guest.id], confirmRespondedRemoval: true });
  await request(`${base}/reply`, 404, "POST", reply);
  await admin.request(assignment, 200, "POST", { guestIds: [guest.id] });
  expect(await request(`${base}/read`, 200, "POST", { token })).toMatchObject({ events: [{ id: assigned.id, response: "attending" }] });
});

it("persists a processed gallery photo, signs downloads, and retries failed object removal", async () => {
  const admin = await planner();
  const path = admin.path.replace("/weddings/", "/gallery/");
  vi.stubEnv("R2_ACCOUNT_ID", "a".repeat(32));
  vi.stubEnv("R2_BUCKET", "test-gallery");
  vi.stubEnv("R2_ACCESS_KEY_ID", "local-test");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "local-test");
  const bytes = await sharp({ create: { width: 16, height: 16, channels: 3, background: "white" } }).jpeg().toBuffer();
  let failDelete = true;
  const send = vi.spyOn(S3Client.prototype, "send").mockImplementation(async (command) => {
    if (command instanceof GetObjectCommand) {
      return { ContentLength: bytes.length, Body: { transformToByteArray: async () => bytes } };
    }
    if (command instanceof DeleteObjectsCommand && failDelete) return { Errors: [{ Code: "AccessDenied" }] };
    return {};
  });

  try {
    const gallery = (body: object, status = 200) => admin.request(path, status, "POST", body);
    const { id: eventId } = await admin.request(`${admin.path}/events`, 201, "POST", event);
    await gallery({ action: "start", bytes: bytes.length, type: "image/jpeg", eventId: new ObjectId().toHexString() }, 400);
    const started = await gallery({ action: "start", bytes: bytes.length, type: "image/jpeg", eventId });
    expect(new URL(started.url).pathname).toContain(`/gallery/incoming/`);
    const { photoId } = started;
    expect(await gallery({ action: "list" })).toMatchObject({ total: 0 });
    await gallery({ action: "finish", photoId }, 204);
    await gallery({ action: "finish", photoId }, 204);
    expect(await gallery({ action: "list", eventId })).toMatchObject({
      total: 1, photos: [{ id: photoId, uploader: "Asha", eventId }], events: [{ id: eventId }],
    });
    const view = await gallery({ action: "view", photoId });
    expect(new URL(view.src).pathname).toContain("/gallery/display/");
    const download = await gallery({ action: "download", photoId });
    expect(new URL(download.src).searchParams.get("response-content-disposition")).toContain("attachment");
    await gallery({ action: "remove", photoId }, 502);
    expect(await gallery({ action: "list" })).toMatchObject({ total: 0 });
    failDelete = false;
    await gallery({ action: "remove", photoId }, 204);
    await gallery({ action: "view", photoId }, 404);
    const deletion = send.mock.calls.filter(([command]) => command instanceof DeleteObjectsCommand);
    expect(deletion).toHaveLength(2);
    expect((deletion[1][0] as DeleteObjectsCommand).input.Delete?.Objects).toHaveLength(3);
  } finally {
    send.mockRestore();
  }
});

it("persists both steps of legacy onboarding and creates a first event in current onboarding", async () => {
  const legacy = await inviteRecipient("Legacy planner");
  const saved = await legacy.request("/weddings", 201, "POST", wedding);
  const path = `/weddings/${saved.id}`;
  expect(await legacy.request("/auth/me", 200)).toMatchObject({ pendingOnboardingWeddingId: saved.id });
  expect(await legacy.request(path, 200)).toMatchObject({ displayName: wedding.displayName });
  await legacy.request(path, 200, "PATCH", { ...wedding, primaryLocation: "Udaipur" });
  await legacy.request(`${path}/finish-onboarding`, 204, "POST", {});
  expect(await legacy.request("/auth/me", 200)).not.toHaveProperty("pendingOnboardingWeddingId");
  await legacy.request("/weddings", 409, "POST", wedding);

  const current = await inviteRecipient("Current planner");
  const created = await current.request("/weddings", 201, "POST", { wedding, creatorSide: "groom", firstEvent: event });
  expect(await current.request(`/weddings/${created.id}/events`, 200)).toMatchObject({ events: [{ name: event.name }] });
  expect(await current.request(`/weddings/${created.id}/members`, 200)).toMatchObject({ creatorSide: "groom" });
});

it("rejects budget updates that violate revisions, scheduled amounts, and payment dates", async () => {
  const { request, path } = await planner();
  const vendor = { name: "Darbar Catering", category: "Catering", eventId: null, agreedAmountMinor: 100_000 };
  const { id } = await request(`${path}/vendors`, 201, "POST", vendor);
  const item = `${path}/vendors/${id}`;
  await request(item, 409, "PATCH", { ...vendor, expectedRevision: 2 });
  const edited = await request(item, 200, "PATCH", { ...vendor, expectedRevision: 1, name: "Lake Catering" });
  expect(edited).toMatchObject({ name: "Lake Catering", revision: 2 });
  const installment = { name: "Deposit", dueDate: "2030-11-01", amountMinor: 80_000 };
  await request(`${item}/installments`, 201, "POST", installment);
  await request(`${item}/installments`, 400, "POST", installment);
  const payment = { installmentId: null, date: "2020-01-01", amountMinor: 100_001, method: "UPI", requestId: randomUUID() };
  await request(`${item}/payments`, 400, "POST", payment);
  await request(`${item}/payments`, 400, "POST", { ...payment, amountMinor: 1, date: "2099-01-01" });
  await request(`${item}/payments`, 400, "POST", { ...payment, amountMinor: 1, installmentId: new ObjectId().toHexString() });
});

it("rejects cross-workspace event IDs when creating guests, tasks, and vendors", async () => {
  const first = await planner();
  const second = await planner();
  const eventId = (await second.request(`${second.path}/events`, 201, "POST", event)).id;
  await first.request(`${first.path}/events/${eventId}`, 404);
  await first.request(`${first.path}/guests`, 400, "POST", {
    displayName: "Mira", email: "mira@example.com", groupName: "Bride’s side", eventIds: [eventId],
  });
  await first.request(`${first.path}/tasks`, 400, "POST", {
    title: "Book venue", description: "", status: "todo", assigneeId: null, eventId, dueDate: null,
  });
  await first.request(`${first.path}/vendors`, 400, "POST", {
    name: "Darbar Catering", category: "Catering", eventId, agreedAmountMinor: 100_000,
  });
});

it("retries a failed email and keeps its scoped invitation available after delivery", async () => {
  const { request, path } = await planner();
  vi.stubEnv("RESEND_API_KEY", "test-key");
  vi.stubEnv("AUTH_EMAIL_FROM", "test@example.com");
  vi.stubEnv("GUEST_INVITE_SECRET", "a".repeat(64));
  const realFetch = globalThis.fetch;
  let deliveries = 0;
  let token = "";
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    if (String(url) !== "https://api.resend.com/emails") return realFetch(url, options);
    deliveries++;
    const message = JSON.parse(String(options?.body));
    expect(message.to).toEqual(["mira@example.com"]);
    token = message.text.match(/#([\w-]{43})/u)?.[1] ?? "";
    return new Response(null, { status: deliveries === 1 ? 503 : 200 });
  });
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    const guest = await request(`${path}/guests`, 201, "POST", {
      displayName: "Mira", email: "mira@example.com", groupName: "Bride’s side", sendInvite: true,
    });
    expect(guest.inviteStatus).toBe("failed");
    const invite = `${path}/guests/${guest.id}/send-invite`;
    expect(await request(invite, 200, "POST", {})).toEqual({ status: "sent" });
    expect(deliveries).toBe(2);
    expect(await browser()("/guest/rsvp/read", 200, "POST", { token })).toMatchObject({ next: "sign-up", email: "mira@example.com" });
    expect(await request(`${path}/guests/summary`, 200)).toMatchObject({ invited: 1, awaiting: 1 });
  } finally {
    fetchMock.mockRestore();
    log.mockRestore();
  }
});

it("queues password reset email and invalidates the old password and session after reset", async () => {
  const { request, email } = await planner();
  vi.stubEnv("SMTP_HOST", "localhost");
  vi.stubEnv("AUTH_EMAIL_FROM", "test@example.com");
  const { users, passwordResetJobs } = await getAuthStore();
  await request("/auth/password/forgot", 202, "POST", { email });
  expect(await passwordResetJobs.findOne({ email })).toMatchObject({ email });
  const token = createToken();
  await users.updateOne({ emailNormalized: email }, { $set: {
    emailVerifiedAt: new Date(), passwordReset: { hash: hashToken(token), expiresAt: new Date(Date.now() + 60_000) },
  } });
  const resetter = browser();
  const newPassword = "New-test-passphrase-123!";
  await resetter("/auth/password/reset", 200, "POST", { token, newPassword });
  await resetter("/auth/password/reset", 400, "POST", { token, newPassword });
  await request("/auth/me", 401);
  await request("/auth/login", 401, "POST", { email, password });
  await request("/auth/login", 200, "POST", { email, password: newPassword });
});
