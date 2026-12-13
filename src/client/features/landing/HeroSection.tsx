import { Link } from "react-router-dom";
import { PlannerPreview } from "./PlannerPreview.js";

export function HeroSection({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="hero">
      <div className="hero-inner">
        <div className="hero-intro">
          <div className="hero-heading">
            <h1>Plan together. Celebrate fully.</h1>
            <p>One shared wedding plan for every event, guest, and detail—so your people can help, and you stay present.</p>
          </div>
          <div className="action-group">
            <Link to={signedIn ? "/account" : "/sign-up"} className="button button-primary button-large">{signedIn ? "Go to your wedding" : "Start planning"}</Link>
            <a href="#how-it-works" className="button button-secondary button-large">Explore how it works</a>
          </div>
        </div>
        <PlannerPreview />
      </div>
    </section>
  );
}
