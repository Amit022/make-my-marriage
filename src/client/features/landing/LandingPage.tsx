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
  return (
    <div className="site-shell">
      <SiteHeader />
      <main>
        <HeroSection />
        <RolesSection />
        <FeaturesSection />
        <HowItWorksSection />
        <GuestsSection />
        <PermissionsSection />
        <ClosingSection />
      </main>
      <SiteFooter />
    </div>
  );
}
