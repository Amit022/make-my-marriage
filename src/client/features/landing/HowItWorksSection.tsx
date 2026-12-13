import { Link } from "react-router-dom";
import { SectionHeading } from "./SectionHeading.js";

const steps = [
  {
    title: "Set up the wedding",
    description: "Create your wedding workspace with your events, dates, venues, and initial budget categories.",
  },
  {
    title: "Invite organizers and guests",
    description: "Invite family members as organizers, then send guests personalized digital invitation links via WhatsApp.",
  },
  {
    title: "Coordinate the celebration",
    description: "Track event-by-event RSVPs, run the day-of schedule, share your YouTube Live stream, and collect guest photos.",
  },
];

export function HowItWorksSection({ signedIn }: { signedIn: boolean }) {
  return (
    <section id="how-it-works" className="section section-tinted">
      <div className="site-container section-stack">
        <div className="steps-heading">
          <SectionHeading
            title="How it works"
            description="Go from scattered notes to a shared wedding plan in three straightforward steps."
          />
          <Link to={signedIn ? "/account" : "/sign-up"} className="button button-primary">{signedIn ? "Go to your wedding" : "Start planning"}</Link>
        </div>
        <ol className="card-grid card-grid-three">
          {steps.map((step, index) => (
            <li key={step.title} className="card card-copy">
              <span className="text-label text-primary">Step {index + 1}</span>
              <h3 className="display-small">{step.title}</h3>
              <p>{step.description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
