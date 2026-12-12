import { Icon } from "../../components/Icon.js";
import { SectionHeading } from "./SectionHeading.js";

const roles = [
  {
    icon: "favorite",
    tone: "primary",
    access: "Full control",
    title: "For the couple",
    description: "Set up your events, manage the guest list and budget, and see every RSVP and vendor milestone in one calm workspace.",
    summary: "Events · Budget · Invitations · Permissions",
  },
  {
    icon: "group",
    tone: "neutral",
    access: "Organizer access",
    title: "For organizers",
    description: "Parents, siblings, and coordinators can take ownership of tasks, follow up with vendors, and run the day-of schedule.",
    summary: "Assigned tasks · Vendor contacts · Day-of timeline",
  },
  {
    icon: "mail",
    tone: "positive",
    access: "No account needed",
    title: "For guests",
    description: "Guests open their invitation link to RSVP for each event, join the YouTube Live stream, and view or upload photos.",
    summary: "Direct link · Event RSVPs · Live stream · Photos",
  },
];

export function RolesSection() {
  return (
    <section className="section section-tinted">
      <div className="site-container section-stack">
        <SectionHeading
          title="One shared wedding plan, tailored to every role"
          description="Everyone involved gets the clarity they need without cluttered group chats or scattered spreadsheets."
        />
        <div className="card-grid card-grid-three">
          {roles.map((role) => (
            <article key={role.title} className="card card-split">
              <div className="card-copy">
                <div className="space-between">
                  <span className={`role-icon role-icon-${role.tone}`}><Icon name={role.icon} /></span>
                  <span className={`text-label text-${role.tone}`}>{role.access}</span>
                </div>
                <h3 className="display-small">{role.title}</h3>
                <p>{role.description}</p>
              </div>
              <div className="card-summary">
                <span className="text-label text-neutral">{role.summary}</span>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
