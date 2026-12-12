import { Icon } from "../../components/Icon.js";
import { GuestPreview } from "./GuestPreview.js";
import { SectionHeading } from "./SectionHeading.js";

const guestBenefits = [
  {
    icon: "mail",
    title: "Personal digital invitation",
    description: "Displays only the events each household is invited to, with dates, venues, and attire notes.",
  },
  {
    icon: "how_to_reg",
    title: "RSVP without an account",
    description: "Guests confirm attendance per event in two taps right from their phone.",
  },
  {
    icon: "live_tv",
    title: "Direct YouTube Live access",
    description: "Relatives celebrating from afar can open the ceremony stream with one tap.",
  },
  {
    icon: "add_a_photo",
    title: "Shared photo gallery",
    description: "Guests view event albums and upload their own photos directly—no app download needed.",
  },
];

export function GuestsSection() {
  return (
    <section id="for-guests" className="section">
      <div className="site-container guest-layout">
        <div className="guest-copy">
          <SectionHeading
            title="Effortless for every guest—no sign-up required"
            description="Guests shouldn't need a password to tell you they're coming. One private link gives them everything they need."
          />
          <ul className="guest-benefits">
            {guestBenefits.map((benefit) => (
              <li key={benefit.title}>
                <Icon name={benefit.icon} />
                <div className="stack">
                  <span className="title-medium">{benefit.title}</span>
                  <span className="text-small text-neutral">{benefit.description}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <GuestPreview />
      </div>
    </section>
  );
}
