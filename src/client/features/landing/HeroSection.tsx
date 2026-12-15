import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon.js";
import { PlannerPreview } from "./PlannerPreview.js";

export function HeroSection({ signedIn }: { signedIn: boolean }) {
  return <section className="landing-hero">
    <div className="landing-container">
      <div className="landing-hero-intro">
        <p className="landing-private"><Icon name="lock" /> Private wedding planning workspace</p>
        <h1>Plan your entire wedding <em>together.</em></h1>
        <p className="landing-hero-copy">One calm, shared workspace for every ceremony, guest, budget milestone, and day-of cue so your family can help, and you stay present.</p>
        <div className="landing-actions">
          <Link to={signedIn ? "/account" : "/sign-up"} className="button button-primary">
            {signedIn ? "Go to your wedding" : "Start planning"} <Icon name="arrow_forward" />
          </Link>
          <a href="#workspace" className="button button-secondary">Explore the workspace</a>
        </div>
      </div>
      <PlannerPreview />
    </div>
  </section>;
}
