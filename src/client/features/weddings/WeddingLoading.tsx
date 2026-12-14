import { OnboardingLayout } from "./OnboardingLayout.js";
import { LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";
import { GuestTableSkeleton } from "../guests/GuestTableSkeleton.js";

export function WeddingWorkspaceSkeleton({ guests }: { guests: boolean }) {
  return (
    <LoadingSkeleton label={guests ? "Opening the guest workspace" : "Opening your wedding workspace"}>
      <div className="overview-layout">
        <div className="overview-sidebar">
          <SkeletonBlock width="84%" height={22} />
          <div className="overview-navigation workspace-skeleton-navigation">
            {[0, 1, 2, 3, 4, 5].map((item) => (
              <SkeletonBlock key={item} width={item % 2 ? "62%" : "78%"} height={38} />
            ))}
          </div>
        </div>
        <div className="overview-topbar workspace-skeleton-topbar">
          <SkeletonBlock width="min(38%, 230px)" height={16} />
          <SkeletonBlock width="min(30%, 160px)" height={34} />
        </div>
        <div className="overview-main">
          <div className="skeleton-stack">
            <SkeletonBlock width="min(68%, 420px)" height={36} />
            <SkeletonBlock width="min(85%, 520px)" />
          </div>
          {guests ? <>
            <SkeletonBlock width="min(100%, 200px)" height={37} />
            <SkeletonBlock height={58} />
            <GuestTableSkeleton byEvent={false} />
          </> : <>
            <div className="workspace-skeleton-card skeleton-stack">
              <SkeletonBlock width="32%" height={20} />
              <div className="workspace-skeleton-grid">
                <SkeletonBlock height={88} />
                <SkeletonBlock height={88} />
              </div>
            </div>
            <div className="workspace-skeleton-grid">
              {[0, 1, 2, 3].map((card) => (
                <div className="workspace-skeleton-card skeleton-stack" key={card}>
                  <SkeletonBlock width="58%" height={19} />
                  <SkeletonBlock width="85%" />
                  <SkeletonBlock width="72%" />
                </div>
              ))}
            </div>
          </>}
        </div>
      </div>
    </LoadingSkeleton>
  );
}

function SetupField({ label, height = 44, suggest = false, required = true }: { label: string; height?: number; suggest?: boolean; required?: boolean }) {
  return <div className="skeleton-field onboarding-skeleton-field">
    <div className="wedding-label-line"><span>{label}{required && <b> *</b>}</span>{suggest && <span className="wedding-suggestion">Suggest</span>}</div>
    <SkeletonBlock height={height} />
  </div>;
}

export function WeddingOnboardingSkeleton({ eventStep = false, label }: { eventStep?: boolean; label?: string }) {
  return <OnboardingLayout eventStep={eventStep} profile={<SkeletonBlock width="82px" height={28} />}>
    <LoadingSkeleton label={label ?? (eventStep ? "Loading first event setup" : "Preparing wedding setup")}>
      <div className={eventStep ? "onboarding-event-card onboarding-skeleton-card" : "wedding-form onboarding-skeleton-card"}>
        <header className="onboarding-card-heading">
          {eventStep && <div className="button button-secondary onboarding-skip">Skip for now</div>}
          <p className="wedding-onboarding-step-label">{eventStep ? "Step 2 of 2 · Optional" : "Step 1 of 2"}</p>
          <h2>{eventStep ? "Create your first event" : "Tell us about your wedding"}</h2>
          <p>{eventStep ? "Add one celebration to start your schedule, or skip and set up events later."
            : "You’ll start as Couple Admin and can invite your partner or organizers anytime."}</p>
        </header>
        {eventStep ? <>
          <div className="event-form-fields">
            <div className="skeleton-field">
              <span>Quick suggestions</span>
              <div className="onboarding-skeleton-suggestions">
                {[63, 48, 69, 104, 77].map((width) => <SkeletonBlock key={width} width={`${width}px`} height={30} />)}
              </div>
            </div>
            <SetupField label="Event name" />
            <div className="event-form-row event-date-row"><SetupField label="Date" /><SetupField label="Start time" /></div>
            <SetupField label="Venue" />
          </div>
          <div className="event-dialog-actions">
            <div className="onboarding-back-row"><span className="button button-secondary">← Back</span></div>
            <span className="button button-secondary">Skip &amp; create workspace</span>
            <span className="button button-primary">Create workspace ✓</span>
          </div>
        </> : <>
          <div className="wedding-form-row"><SetupField label="Bride’s name" /><SetupField label="Groom’s name" /></div>
          <SetupField label="Wedding title" suggest />
          <div className="wedding-form-row"><SetupField label="Wedding date" /><SetupField label="Event place" /></div>
          <div className="wedding-form-row"><SetupField label="Time zone" /><SetupField label="Currency" /></div>
          <SetupField label="Short description" height={60} suggest required={false} />
          <div className="wedding-submit"><span className="button button-primary">Next: Create event →</span></div>
        </>}
      </div>
    </LoadingSkeleton>
  </OnboardingLayout>;
}
