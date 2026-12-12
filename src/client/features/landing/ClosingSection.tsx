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
          <button type="button" className="button button-primary button-large" disabled>Start planning</button>
          <button type="button" className="button button-secondary button-large" disabled>Sign in</button>
        </div>
      </div>
    </section>
  );
}
