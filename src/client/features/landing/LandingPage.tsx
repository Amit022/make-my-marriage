import { useEffect, useState } from "react";
import type { PlannerSession } from "../../../shared/contracts/auth.js";
import { authRequest } from "../auth/auth-api.js";
import { ClosingSection } from "./ClosingSection.js";
import { FeaturesSection } from "./FeaturesSection.js";
import { GuestsSection } from "./GuestsSection.js";
import { HeroSection } from "./HeroSection.js";
import { HowItWorksSection } from "./HowItWorksSection.js";
import { PermissionsSection } from "./PermissionsSection.js";
import { RolesSection } from "./RolesSection.js";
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
    <div className="site-shell">
      <SiteHeader signedIn={signedIn} />
      <main>
        <HeroSection signedIn={signedIn} />
        <RolesSection />
        <FeaturesSection />
        <HowItWorksSection signedIn={signedIn} />
        <GuestsSection />
        <PermissionsSection />
        <ClosingSection signedIn={signedIn} />
      </main>
      <SiteFooter signedIn={signedIn} />
    </div>
  );
}
