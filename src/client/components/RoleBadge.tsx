import "./role-badge.css";

const labels = { admin: "Couple Admin", organizer: "Manager", guest: "Guest" };

export function RoleBadge({ role }: { role: keyof typeof labels }) {
  return <span className="role-badge" data-role={role}>{labels[role]}</span>;
}
