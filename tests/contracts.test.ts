import { describe, expect, it, vi } from "vitest";
import { forgotPasswordRequest, loginRequest, registerRequest, resetPasswordRequest, updateProfileRequest } from "../src/shared/contracts/auth.js";
import { currencyDigits, installmentInput, moneyMinor, paymentInput, vendorInput, vendorPaid, vendorStatus } from "../src/shared/contracts/budget.js";
import { eventCueEdit, eventCueInput } from "../src/shared/contracts/event-cue.js";
import { eventDetailsRequest, eventStreamRequest } from "../src/shared/contracts/event.js";
import { galleryRequest, maxPhotoBytes } from "../src/shared/contracts/gallery.js";
import { createGuestRequest, guestInviteDecisionRequest, guestReplyRequest, guestSignupRequest, rsvpLinkRequest } from "../src/shared/contracts/guest.js";
import { healthResponseSchema } from "../src/shared/contracts/health.js";
import { taskInput, taskToday } from "../src/shared/contracts/task.js";
import { createWeddingRequest } from "../src/shared/contracts/wedding.js";

const id = "123456789abcdef123456789";
const token = "a".repeat(43);
const wedding = { brideName: " Asha ", groomName: "Amit", displayName: "Asha & Amit", weddingDate: "2027-12-01",
  primaryLocation: "Kolkata", timeZone: "UTC", currency: "INR" };
const event = { name: " Sangeet ", startsAt: "2027-12-01T12:00:00Z", timeZone: "UTC", location: { name: " Hall " } };
const guest = { displayName: " Mira ", email: " MIRA@example.com ", groupName: "Bride’s side" };
const vendor = { name: " Catering ", category: "Catering", eventId: null, agreedAmountMinor: 1_000 };
const payment = { installmentId: null, date: "2027-12-01", amountMinor: 300, method: "UPI",
  requestId: "076fafb3-c231-469d-acef-776ffb746377" };

describe("account requests", () => {
  it("normalizes email on sign-in, registration and password recovery", () => {
    expect(loginRequest.parse({ email: guest.email, password: "pw" }).email).toBe("mira@example.com");
    expect(registerRequest.parse({ ...loginRequest.parse({ email: guest.email, password: "pw" }), displayName: " Mira " }).displayName).toBe("Mira");
    expect(forgotPasswordRequest.parse({ email: guest.email }).email).toBe("mira@example.com");
  });

  it("rejects empty passwords, spoofed profile fields and malformed reset tokens", () => {
    expect(loginRequest.safeParse({ email: guest.email, password: "" }).success).toBe(false);
    expect(updateProfileRequest.safeParse({ displayName: "Mira", role: "admin" }).success).toBe(false);
    expect(resetPasswordRequest.safeParse({ token: token.slice(1), newPassword: "pw" }).success).toBe(false);
    expect(resetPasswordRequest.safeParse({ token, newPassword: "pw" }).success).toBe(true);
  });
});

describe("wedding, event and schedule requests", () => {
  it("normalizes wedding details and rejects impossible dates, currencies and zones", () => {
    expect(createWeddingRequest.parse(wedding)).toMatchObject({ brideName: "Asha", description: "" });
    for (const invalid of [{ weddingDate: "2027-02-30" }, { currency: "not-a-currency" }, { timeZone: "Tomorrow" }]) {
      expect(createWeddingRequest.safeParse({ ...wedding, ...invalid }).success).toBe(false);
    }
  });

  it("normalizes event defaults and checks date order and map protocols", () => {
    expect(eventDetailsRequest.parse(event)).toMatchObject({ name: "Sangeet", eventType: "custom", location: { name: "Hall", mapUrl: null } });
    expect(eventDetailsRequest.safeParse({ ...event, endsAt: event.startsAt }).success).toBe(false);
    expect(eventDetailsRequest.safeParse({ ...event, location: { name: "Hall", mapUrl: "ftp://example.com" } }).success).toBe(false);
  });

  it("accepts valid YouTube links and rejects unrelated hosts", () => {
    const stream = { visibility: "visible", state: "live" };
    expect(eventStreamRequest.safeParse({ ...stream, youtubeUrl: "https://youtu.be/abcdefghijk" }).success).toBe(true);
    expect(eventStreamRequest.safeParse({ ...stream, youtubeUrl: "https://www.youtube.com/live/abcdefghijk" }).success).toBe(true);
    expect(eventStreamRequest.safeParse({ ...stream, youtubeUrl: "https://youtube.example/live/abcdefghijk" }).success).toBe(false);
  });

  it("sets cue defaults and requires a positive revision for edits", () => {
    const cue = { title: " Lighting ", startsAt: event.startsAt };
    expect(eventCueInput.parse(cue)).toMatchObject({ title: "Lighting", tag: null, notes: "" });
    expect(eventCueEdit.safeParse({ ...cue, expectedRevision: 0 }).success).toBe(false);
    expect(eventCueEdit.safeParse({ ...cue, expectedRevision: 2 }).success).toBe(true);
  });
});

describe("guests and gallery", () => {
  it("requires bride or groom side and validates phone and event references", () => {
    expect(createGuestRequest.parse(guest)).toMatchObject({ displayName: "Mira", email: "mira@example.com", eventIds: [] });
    expect(createGuestRequest.safeParse({ ...guest, groupName: "Friends" }).success).toBe(false);
    expect(createGuestRequest.safeParse({ ...guest, phone: "123" }).success).toBe(false);
    expect(createGuestRequest.safeParse({ ...guest, eventIds: ["invalid"] }).success).toBe(false);
  });

  it("validates invitation tokens, decisions and account signup", () => {
    expect(rsvpLinkRequest.safeParse({ token }).success).toBe(true);
    expect(guestInviteDecisionRequest.safeParse({ token, decision: "attending" }).success).toBe(false);
    expect(guestInviteDecisionRequest.safeParse({ token, decision: "accepted" }).success).toBe(true);
    expect(guestSignupRequest.safeParse({ token, password: "" }).success).toBe(false);
    expect(guestReplyRequest.safeParse({ token, eventId: id, response: "attending" }).success).toBe(true);
  });

  it("checks upload types and sizes and photo or event references", () => {
    const upload = { action: "start", bytes: maxPhotoBytes, type: "image/webp", eventId: id };
    expect(galleryRequest.safeParse(upload).success).toBe(true);
    for (const invalid of [{ bytes: maxPhotoBytes + 1 }, { bytes: 0 }, { type: "image/svg+xml" }, { eventId: "unknown" }]) {
      expect(galleryRequest.safeParse({ ...upload, ...invalid }).success).toBe(false);
    }
    for (const action of ["finish", "view", "download", "remove"]) {
      expect(galleryRequest.safeParse({ action, token, photoId: id }).success).toBe(true);
      expect(galleryRequest.safeParse({ action, photoId: "unknown" }).success).toBe(false);
    }
  });
});

describe("tasks and finances", () => {
  it("accepts wedding-wide tasks and validates assignees and status", () => {
    const task = { title: " Confirm venue ", description: "", assigneeId: null, eventId: null, dueDate: null, status: "todo" };
    expect(taskInput.parse(task).title).toBe("Confirm venue");
    expect(taskInput.safeParse({ ...task, assigneeId: "unknown" }).success).toBe(false);
    expect(taskInput.safeParse({ ...task, status: "cancelled" }).success).toBe(false);
  });

  it("uses the local calendar date in the wedding time zone", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2027-12-01T21:00:00Z"));
      expect(taskToday("Asia/Kolkata")).toBe("2027-12-02");
      expect(taskToday("UTC")).toBe("2027-12-01");
    } finally {
      vi.useRealTimers();
    }
  });

  it("requires integer minor units and positive installments and payments", () => {
    expect(moneyMinor.safeParse(1.5).success).toBe(false);
    expect(moneyMinor.safeParse(-1).success).toBe(false);
    expect(installmentInput.safeParse({ name: "Deposit", dueDate: payment.date, amountMinor: 0 }).success).toBe(false);
    expect(paymentInput.safeParse({ ...payment, requestId: "invalid" }).success).toBe(false);
    expect(currencyDigits("INR")).toBe(2);
    expect(currencyDigits("JPY")).toBe(0);
  });

  it("totals all payments or one installment and derives status", () => {
    const entry = { ...vendorInput.parse(vendor), id, revision: 1, installments: [], payments: [] };
    expect(vendorStatus(entry)).toBe("Unpaid");
    const partiallyPaid = { ...entry, payments: [paymentInput.parse({ ...payment, installmentId: id }), paymentInput.parse(payment)] };
    expect(vendorPaid(partiallyPaid, id)).toBe(300);
    expect(vendorPaid(partiallyPaid)).toBe(600);
    expect(vendorStatus(partiallyPaid)).toBe("Partially paid");
    expect(vendorStatus({ ...partiallyPaid, agreedAmountMinor: 600 })).toBe("Paid");
  });
});

it("validates the public API health payload", () => {
  expect(healthResponseSchema.safeParse({ status: "ok", service: "make-my-marriage-api" }).success).toBe(true);
  expect(healthResponseSchema.safeParse({ status: "broken" }).success).toBe(false);
});
