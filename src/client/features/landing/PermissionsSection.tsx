import { Icon } from "../../components/Icon.js";
import { SectionHeading } from "./SectionHeading.js";

const controls = [
  {
    icon: "admin_panel_settings",
    title: "Role-based permissions",
    description: "Couple admins manage organizer access. Invited organizers can help manage events, guests, schedules, and budgets.",
  },
  {
    icon: "visibility",
    title: "Event-scoped guest views",
    description: "Guest invitation links show only the ceremonies and details assigned to that guest—never internal planning notes or budgets.",
  },
  {
    icon: "history",
    title: "Clear accountability",
    description: "Every task, payment milestone, and schedule update has a named owner so nothing is assumed or duplicated.",
  },
];

export function PermissionsSection() {
  return (
    <section className="section section-tinted">
      <div className="site-container section-stack">
        <SectionHeading
          title="Shared work, clear boundaries"
          description="Invite family and coordinators into the planning without giving up control over your decisions or budget."
        />
        <div className="card-grid card-grid-three">
          {controls.map((control) => (
            <article key={control.title} className="card card-copy trust-card">
              <Icon name={control.icon} />
              <h3 className="title-large">{control.title}</h3>
              <p>{control.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
