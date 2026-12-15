import { z } from "zod";

export const budgetCategories = ["Catering", "Music & DJ", "Decor & Florals", "Venue", "Photography", "Entertainment & Music", "Other"] as const;
export const paymentMethods = ["Bank transfer (NEFT / RTGS)", "UPI", "Cash", "Cheque", "Card", "Other"] as const;
export const budgetId = z.string().regex(/^[a-f\d]{24}$/i);
export const moneyMinor = z.number().int().min(0).max(100_000_000_000);
const optionalText = (max: number) => z.string().trim().max(max).default("");
export const vendorInput = z.object({
  name: z.string().trim().min(1).max(120), category: z.enum(budgetCategories),
  eventId: budgetId.nullable(), phone: optionalText(40), email: z.union([z.email(), z.literal("")]).default(""),
  contactName: optionalText(120), agreedAmountMinor: moneyMinor, notes: optionalText(2000),
}).strict();
export const installmentInput = z.object({
  name: z.string().trim().min(1).max(120), dueDate: z.iso.date(), amountMinor: moneyMinor.min(1),
}).strict();
export const paymentInput = z.object({
  installmentId: budgetId.nullable(), date: z.iso.date(), amountMinor: moneyMinor.min(1),
  method: z.enum(paymentMethods), reference: optionalText(500), requestId: z.uuid(),
}).strict();

export type VendorInput = z.infer<typeof vendorInput>;
export type Installment = z.infer<typeof installmentInput> & { id: string };
export type VendorPayment = z.infer<typeof paymentInput>;
export type Vendor = VendorInput & { id: string; revision: number; installments: Installment[]; payments: VendorPayment[] };
export type BudgetWorkspace = { targetMinor: number | null; vendors: Vendor[]; events: { id: string; name: string }[] };

export function vendorPaid(vendor: Vendor, installmentId?: string) {
  return vendor.payments.reduce((total, payment) => total + (!installmentId || payment.installmentId === installmentId ? payment.amountMinor : 0), 0);
}
export function vendorStatus(vendor: Vendor) {
  const paid = vendorPaid(vendor);
  return paid >= vendor.agreedAmountMinor ? "Paid" : paid > 0 ? "Partially paid" : "Unpaid";
}
export function currencyDigits(currency: string) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
}
