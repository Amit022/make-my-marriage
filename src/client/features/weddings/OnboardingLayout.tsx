import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon.js";

export function OnboardingLayout({ eventStep, profile, preview, children }: {
  eventStep: boolean; profile?: ReactNode; preview?: ReactNode; children: ReactNode;
}) {
  return <main className="onboarding-split">
    <aside className="onboarding-photo">
      <div className="onboarding-photo-heading">
        <Link to="/" className="onboarding-photo-brand">Make My Marriage</Link>
        <span><Icon name="lock" /> Private workspace</span>
      </div>
      <div className="onboarding-photo-copy">
        <header>
          <p>Partner setup</p>
          <h1>Bring your<br /> wedding to life</h1>
          <div>Set up a private space to plan your celebrations, guest list, and deadlines together.</div>
        </header>
        {preview && <div className="onboarding-photo-preview">{preview}</div>}
      </div>
    </aside>
    <section className="onboarding-panel" aria-label="Wedding setup">
      <div className="onboarding-panel-header">
        <ol className="onboarding-progress" aria-label="Setup progress">
          <li aria-current={eventStep ? undefined : "step"} data-complete={eventStep}>1 Wedding details</li>
          <li className="onboarding-progress-arrow" aria-hidden="true"><Icon name="chevron_right" /></li>
          <li aria-current={eventStep ? "step" : undefined}>2 Create event</li>
        </ol>
        {profile}
      </div>
      <div className="onboarding-panel-content">{children}</div>
      <footer className="onboarding-panel-footer">
        <span>You can edit these details anytime in Workspace settings.</span>
        <span>Make My Marriage</span>
      </footer>
    </section>
  </main>;
}
