import type { GuestEvent, GuestResponseStatus, GuestSummary } from "../../../shared/contracts/guest.js";

export const previewEvents: GuestEvent[] = [
  { id: "mehendi", name: "Mehendi", startsAt: "2026-11-14T10:30:00Z", timeZone: "Asia/Kolkata", location: "Lakeview Lawn" },
  { id: "sangeet", name: "Sangeet", startsAt: "2026-11-15T14:00:00Z", timeZone: "Asia/Kolkata", location: "Durbar Hall, City Palace" },
  { id: "ceremony", name: "Wedding Ceremony", startsAt: "2026-11-16T05:00:00Z", timeZone: "Asia/Kolkata", location: "Courtyard Pavilion" },
  { id: "reception", name: "Reception", startsAt: "2026-11-16T14:30:00Z", timeZone: "Asia/Kolkata", location: "City Palace" },
];

type PreviewGuest = Omit<GuestSummary, "replies"> & { replies: Partial<Record<string, GuestResponseStatus>> };

const bride = "Bride’s family";
const groom = "Groom’s family";

export const previewGuests: PreviewGuest[] = [
  { id: "meera", displayName: "Meera Nair", email: "meera@example.com", phone: null, groupName: bride, householdName: "Nair Family",
    eventIds: ["mehendi", "sangeet", "ceremony"], inviteStatus: "sent", inviteAccepted: true, replies: { ceremony: "not_attending", mehendi: "attending" } },
  { id: "vikram", displayName: "Vikram Kapoor", email: "vikram@example.com", phone: null, groupName: groom, householdName: "Kapoor Household",
    eventIds: ["mehendi", "sangeet", "ceremony", "reception"], inviteStatus: "sent", replies: { sangeet: "attending", ceremony: "attending" } },
  { id: "kavita", displayName: "Kavita Nair", email: "kavita@example.com", phone: null, groupName: bride, householdName: "Nair Family",
    eventIds: ["mehendi", "sangeet", "ceremony", "reception"], replies: { sangeet: "attending" } },
  { id: "priya", displayName: "Priya Deshmukh", email: "priya@example.com", phone: null, groupName: "Friends", householdName: null,
    eventIds: ["sangeet", "ceremony", "reception"], inviteStatus: "queued", replies: { ceremony: "attending" } },
  { id: "siddharth", displayName: "Siddharth Mehta", email: "siddharth@example.com", phone: null, groupName: groom, householdName: "Mehta Cousins",
    eventIds: ["sangeet", "ceremony", "reception"], inviteStatus: "failed", replies: { sangeet: "not_attending" } },
  { id: "nandini", displayName: "Nandini Rao", email: "nandini@example.com", phone: null, groupName: "Friends", householdName: "College Friends",
    eventIds: ["mehendi", "ceremony"], inviteStatus: "sent", inviteDecision: "maybe", replies: {} },
  { id: "raghavendra", displayName: "Raghavendra Joshi", email: "raghavendra@example.com", phone: null, groupName: "Family friends", householdName: "Joshi Family",
    eventIds: ["ceremony", "reception"], inviteStatus: "sent", inviteDecision: "rejected", replies: {} },
];
