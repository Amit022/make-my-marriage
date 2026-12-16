import { once } from "node:events";
import { type Server } from "node:http";
import { ObjectId } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index.js";

const { resolvePlanner, findMembership } = vi.hoisted(() => ({
  resolvePlanner: vi.fn(),
  findMembership: vi.fn(),
}));

vi.mock("../src/server/modules/auth/session.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/server/modules/auth/session.js")>(),
  resolvePlanner,
}));
vi.mock("../src/server/modules/weddings/store.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/server/modules/weddings/store.js")>(),
  getWeddingStore: async () => ({ memberships: { findOne: findMembership } }),
}));
vi.mock("../src/server/modules/auth/store.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/server/modules/auth/store.js")>(),
  consumeRateLimit: async () => ({ allowed: true, retryAfter: 0 }),
}));

const id = new ObjectId().toHexString();
let server: Server;
let origin: string;

beforeAll(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected an ephemeral test port.");
  origin = `http://127.0.0.1:${address.port}`;
  vi.stubEnv("APP_BASE_URL", origin);
});

afterAll(async () => {
  if (server?.listening) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  vi.unstubAllEnvs();
});

beforeEach(() => {
  resolvePlanner.mockReset().mockResolvedValue(null);
  findMembership.mockReset().mockResolvedValue(null);
});

function request(path: string, body?: object, requestOrigin = origin) {
  return fetch(`${origin}/api/v1${path}`, body ? {
    method: "POST", headers: { Origin: requestOrigin, "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : undefined);
}

describe("Express API boundaries", () => {
  it("serves health and disables caching on the health endpoint", async () => {
    const response = await request("/health");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "ok", service: "make-my-marriage-api" });
  });

  it.each(["/auth/me", `/weddings/${id}/events`, `/weddings/${id}/schedule`, `/weddings/${id}/tasks`, `/weddings/${id}/budget`, `/weddings/${id}/guests`])(
    "rejects an anonymous request for %s", async (path) => {
      expect((await request(path)).status).toBe(401);
    },
  );

  it.each(["list", "start", "download", "remove"])("rejects anonymous gallery %s", async (action) => {
    expect((await request(`/gallery/${id}`, { action, photoId: id, bytes: 42, type: "image/jpeg" })).status).toBe(401);
    expect(findMembership).not.toHaveBeenCalled();
  });

  it("rejects requests with an unrelated origin before resolving the user", async () => {
    expect((await request(`/gallery/${id}`, { action: "list" }, "https://unrelated.example")).status).toBe(403);
    expect(resolvePlanner).not.toHaveBeenCalled();
  });

  it("validates malformed gallery and RSVP requests", async () => {
    expect((await request(`/gallery/${id}`, { action: "download", photoId: "invalid" })).status).toBe(400);
    expect((await request("/guest/rsvp/read", { token: "invalid" })).status).toBe(400);
  });

  it.each([
    ["/events", 404], ["/schedule", 404], ["/tasks", 404], ["/guests", 404], ["/dashboard", 404],
  ])("hides %s from a signed-in planner without wedding membership", async (suffix, status) => {
    resolvePlanner.mockResolvedValue({ _id: new ObjectId() });
    expect((await request(`/weddings/${id}${suffix}`)).status).toBe(status);
  });

  it("requires a guest invitation token for the gallery guest route", async () => {
    expect((await request("/gallery/guest", { action: "list" })).status).toBe(401);
    expect(findMembership).not.toHaveBeenCalled();
  });

  it("rejects wedding creation from an organizer account", async () => {
    resolvePlanner.mockResolvedValue({ _id: new ObjectId(), accountKind: "organizer" });
    expect((await request("/weddings", {})).status).toBe(403);
  });

  it("denies an organizer permission to remove a gallery photo", async () => {
    const userId = new ObjectId();
    resolvePlanner.mockResolvedValue({ _id: userId, displayName: "Mira" });
    findMembership.mockResolvedValue({ role: "organizer" });
    const response = await request(`/gallery/${id}`, { action: "remove", photoId: id });
    expect(response.status).toBe(403);
    expect(findMembership).toHaveBeenCalledWith(expect.objectContaining({ weddingId: new ObjectId(id), userId, status: "active" }));
  });
});
