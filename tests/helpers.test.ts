import { describe, expect, it, vi, afterEach } from "vitest";
import { AuthApiError, apiRequest, authErrorMessage, authRequest } from "../src/client/features/auth/auth-api.js";
import { eventPhoto } from "../src/client/features/events/event-photos.js";
import { eventDayLabel, eventInstant, eventTimeLabel, eventZoneLabel, localEventTime } from "../src/client/features/events/event-time.js";
import { openPrivateR2Bucket } from "../src/server/infrastructure/r2/client.js";
import { createToken, hashPassword, hashToken, passwordMatches } from "../src/server/modules/auth/credentials.js";
import { readSessionToken } from "../src/server/modules/auth/session.js";
import { inviteToken, guestInviteMessage } from "../src/server/modules/guests/email-invites.js";
import { ObjectId } from "mongodb";
import type { Request } from "express";

afterEach(() => vi.unstubAllGlobals());

describe("authentication helpers", () => {
  it("creates distinct URL-safe tokens and hashes deterministically", () => {
    const token = createToken();
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(createToken()).not.toBe(token);
    expect(hashToken(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashToken(token)).toBe(hashToken(token));
  });

  it("uses distinct password salts and rejects incorrect or missing credentials", async () => {
    const password = "example-passphrase";
    const [first, second] = await Promise.all([hashPassword(password), hashPassword(password)]);
    expect(first).not.toBe(second);
    expect(await passwordMatches(password, first)).toBe(true);
    expect(await passwordMatches("wrong", first)).toBe(false);
    expect(await passwordMatches(password)).toBe(false);
  }, 10_000);

  it("reads a matching session cookie and ignores unrelated cookies", () => {
    expect(readSessionToken({ headers: { cookie: "other=value" } } as Request)).toBeUndefined();
  });

  it("creates stable invitation tokens and preserves the guest invitation URL", () => {
    const id = new ObjectId();
    const key = Buffer.alloc(32, 1);
    const url = new URL("https://example.com/rsvp#sample");
    expect(inviteToken(id, key)).toBe(inviteToken(id, key));
    expect(inviteToken(id, key)).not.toBe(inviteToken(id, Buffer.alloc(32, 2)));
    expect(JSON.stringify(guestInviteMessage("Mira", "Asha & Amit", url))).toContain(url.href);
  });
});

describe("event time and photos", () => {
  it("round-trips a half-hour offset and handles date rollover", () => {
    expect(eventInstant("2027-12-02", "02:30", "Asia/Kolkata")).toBe("2027-12-01T21:00:00.000Z");
    expect(localEventTime("2027-12-01T21:00:00Z", "Asia/Kolkata")).toEqual({ date: "2027-12-02", time: "02:30" });
    expect(eventTimeLabel("2027-12-01T21:00:00Z", "Asia/Kolkata")).toContain("2:30");
    expect(eventDayLabel("2027-12-01")).toBe("Wednesday, 1 December 2027");
    expect(eventZoneLabel("Asia/Calcutta")).toBe("India Standard Time (Asia/Kolkata)");
  });

  it("rejects a nonexistent daylight-saving time and chooses the first occurrence in a fold", () => {
    expect(eventInstant("2027-03-14", "02:30", "America/New_York")).toBeUndefined();
    expect(eventInstant("2027-11-07", "01:30", "America/New_York")).toBe("2027-11-07T05:30:00.000Z");
  });

  it("prefers explicit event types and supports name aliases and fallback artwork", () => {
    expect(eventPhoto({ eventType: "reception", name: "Sangeet" })).toBe("reception");
    expect(eventPhoto({ eventType: "custom", name: "Evening Mehndi!" })).toBe("mehendi");
    expect(eventPhoto({ eventType: "custom", name: "Pheras" })).toBe("ceremony");
    expect(eventPhoto({ eventType: "custom", name: "Family dinner" })).toBe("generic");
  });
});

describe("client API", () => {
  it("serializes requests, propagates abort signals, and accepts an empty response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const controller = new AbortController();
    vi.stubGlobal("fetch", fetchMock);
    await expect(apiRequest("/sample", { value: 1 }, controller.signal, "PATCH")).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/sample", {
      method: "PATCH", body: '{"value":1}', headers: { "Content-Type": "application/json" }, signal: controller.signal,
    });
  });

  it("prefixes auth routes and surfaces an API error message", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ error: { message: "Sign in first" } }, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(authRequest("/me")).rejects.toMatchObject({ status: 401, message: "Sign in first" });
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/auth/me", expect.objectContaining({ method: "GET" }));
    expect(authErrorMessage(new AuthApiError(401, "Sign in first"))).toBe("Sign in first");
    expect(authErrorMessage(new Error("private details"))).not.toContain("private details");
  });
});

it("validates R2 configuration before making requests", async () => {
  const creds = { R2_ACCESS_KEY_ID: "test", R2_SECRET_ACCESS_KEY: "test", R2_BUCKET: "test-bucket" };
  expect(() => openPrivateR2Bucket({})).toThrow("Fill in R2_ACCOUNT_ID");
  expect(() => openPrivateR2Bucket({ ...creds, R2_ACCOUNT_ID: "invalid" })).toThrow("Check the Cloudflare account ID");
  const storage = openPrivateR2Bucket({ ...creds, R2_ACCOUNT_ID: "a".repeat(32) });
  try {
    expect(storage.bucket).toBe("test-bucket");
    expect(await storage.client.config.region()).toBe("auto");
  } finally {
    storage.client.destroy();
  }
});

describe("deployment and invitation settings", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("requires HTTPS for deployed app origins", async () => {
    const { appUrl } = await import("../src/server/modules/auth/config.js");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_BASE_URL", "http://example.com");
    expect(() => appUrl()).toThrow("must use HTTPS");
    vi.stubEnv("APP_BASE_URL", "https://example.com");
    expect(appUrl().origin).toBe("https://example.com");
    const token = "a".repeat(43);
    expect(readSessionToken({ headers: { cookie: `other=value; __Host-planner_session=${token}` } } as Request)).toBe(token);
    expect(readSessionToken({ headers: { cookie: `planner_session=${token}` } } as Request)).toBeUndefined();
  });

  it("requires a complete mail credential pair and validates the invite signing key", async () => {
    const { authMailSettings } = await import("../src/server/modules/auth/config.js");
    const { inviteSigningKey } = await import("../src/server/modules/guests/email-invites.js");
    vi.stubEnv("SMTP_HOST", "smtp.example.com");
    vi.stubEnv("AUTH_EMAIL_FROM", "planner@example.com");
    vi.stubEnv("SMTP_PORT", "587");
    vi.stubEnv("SMTP_USER", "example");
    vi.stubEnv("SMTP_PASSWORD", "");
    expect(authMailSettings()).toBeNull();
    vi.stubEnv("SMTP_PASSWORD", "fixture-password");
    expect(authMailSettings()).toMatchObject({ host: "smtp.example.com", port: 587 });
    vi.stubEnv("GUEST_INVITE_SECRET", "bad");
    expect(inviteSigningKey()).toBeNull();
    vi.stubEnv("GUEST_INVITE_SECRET", "aa".repeat(32));
    expect(inviteSigningKey()).toEqual(Buffer.alloc(32, 0xaa));
  });
});
