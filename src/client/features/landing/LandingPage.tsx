import "./landing-redesign.css";
import { useEffect, useState } from "react";
import type { PlannerSession } from "../../../shared/contracts/auth.js";
import { authRequest } from "../auth/auth-api.js";
import { ClosingSection } from "./ClosingSection.js";
import { FeaturesSection } from "./FeaturesSection.js";
import { GuestsSection } from "./GuestsSection.js";
import { HeroSection } from "./HeroSection.js";
import { HowItWorksSection } from "./HowItWorksSection.js";
import { SiteFooter } from "./SiteFooter.js";
import { SiteHeader } from "./SiteHeader.js";

export function LandingPage() {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    authRequest<PlannerSession>("/me", undefined, controller.signal)
      .then(() => { if (!controller.signal.aborted) setSignedIn(true); })
      .catch(() => { /* The public home page remains available without a session. */ });
    return () => controller.abort();
  }, []);

  return (
    <div className="site-shell landing-redesign">
      <SiteHeader signedIn={signedIn} />
      <main>
        <HeroSection signedIn={signedIn} />
        <HowItWorksSection />
        <FeaturesSection />
        <GuestsSection />
        <LandingQuestions />
        <ClosingSection signedIn={signedIn} />
      </main>
      <SiteFooter />
    </div>
  );
}


function LandingQuestions() {
  return <section id="faq" className="landing-section landing-faq">
    <div className="landing-container">
      <p className="landing-eyebrow">Questions</p>
      <h2>Good to know before you start</h2>
      <div className="landing-questions">
        <details open><summary>Do our guests need to create an account to RSVP?</summary>
          <p>Guests with a new email invitation sign in with the invited email before replying. Previously issued account-free links work until they expire.</p>
        </details>
        <details><summary>Can family organizers help without seeing our wedding budget?</summary>
          <p>Yes. Organizers can help with events, guests, tasks, and the day-of schedule. Budget &amp; Vendors stays private to Couple Admins.</p>
        </details>
        <details><summary>Does it work for multi-day Indian weddings?</summary>
          <p>Yes. Plan each celebration separately, from Mehendi and Sangeet to the ceremony and reception, and track guest replies for each event.</p>
        </details>
      </div>
    </div>
  </section>;
}
