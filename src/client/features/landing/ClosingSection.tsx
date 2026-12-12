import { Link } from "react-router-dom";
import { SectionHeading } from "./SectionHeading.js";

export function ClosingSection() {
  return (
    <section className="section">
      <div className="closing-card">
        <SectionHeading
          title="Ready to bring your wedding plan together?"
          description="Set up your events, invite your organizers, and share your guest links from one calm place."
        />
        <div className="action-group">
          <Link to="/sign-up" className="button button-primary button-large">Start planning</Link>
          <Link to="/sign-in" className="button button-secondary button-large">Sign in</Link>
        </div>
      </div>
    </section>
  );
}
