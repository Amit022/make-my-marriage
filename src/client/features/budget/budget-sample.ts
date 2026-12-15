import type { BudgetWorkspace, Vendor } from "../../../shared/contracts/budget.js";

const events = [
  { id: "100000000000000000000001", name: "Wedding Ceremony" },
  { id: "100000000000000000000002", name: "Sangeet Night" },
  { id: "100000000000000000000003", name: "Reception" },
];

function sampleVendor(index: number, name: string, category: Vendor["category"], agreed: number, paid: number, eventId: string | null, installments: Vendor["installments"]): Vendor {
  return {
    id: String(index).repeat(24), name, category, eventId, revision: 1, agreedAmountMinor: agreed * 100,
    contactName: "", phone: "", email: "", notes: "", installments,
    payments: paid ? [{ installmentId: index === 1 ? installments[0].id : null, date: "2027-09-15", amountMinor: paid * 100,
      method: "Bank transfer (NEFT / RTGS)", reference: "", requestId: `00000000-0000-4000-8000-00000000000${index}` }] : [],
  };
}

function installment(id: string, name: string, dueDate: string, amount: number) {
  return { id: id.repeat(24), name, dueDate, amountMinor: amount * 100 };
}

export const budgetSample: BudgetWorkspace = {
  targetMinor: 250000000, events,
  vendors: [
    { ...sampleVendor(1, "Royal Courtyard Catering", "Catering", 950000, 500000, events[0].id, [
      installment("a", "Booking Advance (50%)", "2027-09-15", 500000),
      installment("b", "2nd Installment — Menu Tasting & Deposit", "2027-11-18", 185000),
      installment("c", "Final Settlement — Event Day", "2027-12-15", 265000),
    ]), contactName: "Vikram Singhania", phone: "+91 98290 41200", email: "bookings@royalcourtyard.in",
    notes: "Includes 450-plate Rajasthani & North Indian dinner service, live chaat counters, and complimentary Jain counter. Final headcount lock 7 days before the Wedding Ceremony." },
    sampleVendor(2, "Rhythm Craft Udaipur", "Music & DJ", 320000, 160000, events[1].id,
      [installment("d", "Final payment", "2027-11-10", 160000)]),
    sampleVendor(3, "Marigold Studio", "Decor & Florals", 580000, 300000, null,
      [installment("e", "Final payment", "2027-11-25", 280000)]),
    sampleVendor(4, "Darbar Heritage Palace", "Venue", 460000, 460000, events[2].id, []),
    sampleVendor(5, "Lens & Light Films", "Photography", 140000, 0, null,
      [installment("f", "Booking deposit", "2027-11-28", 70000)]),
  ],
};
