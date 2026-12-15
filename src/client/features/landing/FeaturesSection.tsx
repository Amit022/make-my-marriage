import { Icon } from "../../components/Icon.js";

const features = [
  ["event", "Ceremonies & Events", "Organize every function with dates, venues, guest notes, and per-event guest lists."],
  ["schedule", "Day-of Schedule", "Keep vendor arrivals, soundchecks, and couple entries synced in IST with clear owners."],
  ["group", "Guests & RSVPs", "Track individual invitations and ceremony-by-ceremony confirmations."],
  ["account_balance_wallet", "Budget & Vendors", "Record agreed vendor quotes, deposits paid, and upcoming installments, privately for Couple Admins."],
  ["group_add", "Organizer Roles", "Invite relatives or planners with private links and clear Manager permissions you can revoke anytime."],
  ["task_alt", "Shared Tasks", "Assign responsibilities across events and spot overdue items before wedding week arrives."],
] as const;

export function FeaturesSection() {
  return <section id="features" className="landing-section">
    <div className="landing-container">
      <p className="landing-eyebrow">Everything in one place</p>
      <h2>Designed for multi-day<br className="landing-desktop-break" /> weddings and real family teams.</h2>
      <div className="landing-card-grid landing-feature-grid">
        {features.map(([icon, title, description]) => <article key={title} className="landing-card">
          <span className="landing-feature-icon"><Icon name={icon} /></span>
          <h3>{title}</h3>
          <p>{description}</p>
        </article>)}
      </div>
    </div>
  </section>;
}
