import { z } from "zod";
import type { WeddingMembership } from "./wedding.js";

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z.string().min(1);
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const registerRequest = z.object({
  email,
  password,
  displayName: z.string().trim().min(1).max(80),
}).strict();

export const updateProfileRequest = registerRequest.pick({ displayName: true });

export const loginRequest = z.object({ email, password }).strict();
export const forgotPasswordRequest = z.object({ email }).strict();
export const resetPasswordRequest = z.object({ token, newPassword: password }).strict();

export interface PlannerSession {
  user: { id: string; email: string; displayName: string };
  canCreateWedding: boolean;
  memberships: WeddingMembership[];
  pendingOnboardingWeddingId?: string;
}
