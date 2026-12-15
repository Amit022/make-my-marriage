import { z } from "zod";

export const guestResponseStatuses = ["no_response", "attending", "not_attending", "maybe"] as const;
export type GuestResponseStatus = typeof guestResponseStatuses[number];
export const guestInviteDecisions = ["accepted", "maybe", "rejected"] as const;
export type GuestInviteDecision = typeof guestInviteDecisions[number];

export const guestFamilySides = ["Bride’s side", "Groom’s side"] as const;

export const createGuestRequest = z.object({
  displayName: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  phone: z.string().trim().max(32).regex(/^\+?[\d(). -]+$/).refine((phone) => {
    const digits = phone.replace(/\D/g, "").length;
    return digits >= 7 && digits <= 15;
  }).nullish(),
  groupName: z.enum(guestFamilySides),
  householdName: z.string().trim().max(80).nullish(),
  eventIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).default([]),
  sendInvite: z.boolean().optional(),
}).strict();

export interface GuestEvent {
  id: string;
  name: string;
  startsAt: string;
  timeZone: string;
  location: string | null;
}

export interface GuestSummary {
  id: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  groupName: string | null;
  householdName: string | null;
  eventIds: string[];
  response?: GuestResponseStatus;
  inviteStatus?: InviteDeliveryStatus;
  inviteAccepted?: boolean;
  inviteDecision?: GuestInviteDecision;
  replies?: { eventId: string; response: GuestResponseStatus }[];
}

export interface GuestList {
  guests: GuestSummary[];
  nextCursor: string | null;
  total: number;
  rsvpCounts?: Record<GuestResponseStatus, number>;
}

export interface GuestOptions {
  events: GuestEvent[];
  groups: string[];
  households: string[];
}

export type InviteDeliveryStatus = "queued" | "sent" | "failed";

export const rsvpLinkRequest = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict();
export const guestReplyRequest = rsvpLinkRequest.extend({
  eventId: z.string().regex(/^[a-f\d]{24}$/i),
  response: z.enum(["attending", "not_attending"]),
}).strict();

export interface GuestInvitationDetails {
  brideName: string;
  groomName: string;
  weddingDate: string;
  primaryLocation: string;
}

export interface GuestRsvpPage {
  weddingName: string;
  guestName: string;
  events: (GuestEvent & { response: GuestResponseStatus; endsAt?: string | null; guestNotes?: string })[];
}

export const guestSignupRequest = rsvpLinkRequest.extend({ password: z.string().min(1) }).strict();
export const guestInviteDecisionRequest = rsvpLinkRequest.extend({ decision: z.enum(guestInviteDecisions) }).strict();

export type GuestInviteView = (GuestRsvpPage & {
  canChangeInvitationResponse?: boolean;
  invitation?: GuestInvitationDetails;
}) | {
  next: "sign-in" | "sign-up" | "accept";
  decision?: GuestInviteDecision;
  email: string;
  guestName: string;
  invitation?: GuestInvitationDetails;
};

export type GuestDirectorySummary = { invited: number; households: number; confirmed: number; awaiting: number; declined: number; maybe: number };
