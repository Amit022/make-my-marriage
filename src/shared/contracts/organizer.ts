export type PlanningMember = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "organizer";
  joinedAt: string;
};

export type PendingOrganizerInvite = { id: string; email: string; expiresAt: string };
export type OrganizerRoster = { creatorId?: string; creatorSide?: "bride" | "groom"; members: PlanningMember[]; invitations: PendingOrganizerInvite[] };
