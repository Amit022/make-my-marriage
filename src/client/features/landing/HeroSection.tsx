import { PlannerPreview } from "./PlannerPreview.js";

export function HeroSection() {
  return (
    <section className="hero">
      <div className="hero-inner">
        <div className="hero-intro">
          <div className="hero-heading">
            <h1>Plan together. Celebrate fully.</h1>
            <p>One shared wedding plan for every event, guest, and detail—so your people can help, and you stay present.</p>
          </div>
          <div className="action-group">
            <button type="button" className="button button-primary button-large" disabled>Start planning</button>
            <a href="#how-it-works" className="button button-secondary button-large">Explore how it works</a>
          </div>
        </div>
        <PlannerPreview />
      </div>
    </section>
  );
}
