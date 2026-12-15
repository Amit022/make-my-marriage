import { Link } from "react-router-dom";

export function ClosingSection({ signedIn }: { signedIn: boolean }) {
  return <section className="landing-section landing-closing">
    <div className="landing-container">
      <h2>Ready to bring your wedding plan <em>together?</em></h2>
      <p>Set up your private workspace in two minutes and invite your partner or family organizers whenever you’re ready.</p>
      <div className="landing-actions">
        <Link to={signedIn ? "/account" : "/sign-up"} className="button button-primary">{signedIn ? "Go to your wedding" : "Start planning"}</Link>
        {!signedIn && <Link to="/sign-in" className="button button-secondary">Sign in</Link>}
      </div>
    </div>
  </section>;
}
