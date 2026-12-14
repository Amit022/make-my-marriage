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

function SetupField({ width = "35%", height = 50 }: { width?: string; height?: number }) {
  return <div className="skeleton-field onboarding-skeleton-field">
    <SkeletonBlock width={width} height={13} />
    <SkeletonBlock height={height} />
  </div>;
}

export function WeddingOnboardingSkeleton({ eventStep = false }: { eventStep?: boolean }) {
  return (
    <main>
      <LoadingSkeleton label={eventStep ? "Loading first event setup" : "Preparing wedding setup"}>
        <div className="wedding-onboarding onboarding-skeleton">
          <div className="wedding-onboarding-preview">
            <div className="wedding-intro onboarding-skeleton-intro">
              <SkeletonBlock width="90%" />
              <SkeletonBlock width="88%" height={16} />
            </div>
            <div className="wedding-preview">
              <div className="wedding-preview-top">
                <div className="wedding-preview-label">
                  <SkeletonBlock width="44px" height={44} />
                  <SkeletonBlock width="28%" height={22} />
                </div>
                <SkeletonBlock width="76%" height={32} />
                <SkeletonBlock width="58%" height={18} />
                <div className="wedding-meta">
                  <SkeletonBlock width="28%" />
                  <SkeletonBlock width="38%" />
                </div>
              </div>
              <div className="wedding-preview-body">
                <SkeletonBlock width="91%" height={20} />
                <div className="onboarding-skeleton-preview-details">
                  <SkeletonBlock height={65} />
                  <SkeletonBlock height={65} />
                </div>
              </div>
            </div>
          </div>
          {eventStep ? <div className="wedding-event-step">
            <header className="onboarding-skeleton-event-header">
              <SkeletonBlock width="32%" height={12} />
              <SkeletonBlock width="70%" height={33} />
              <SkeletonBlock width="90%" height={18} />
            </header>
            <div className="event-form">
              <div className="event-form-fields">
                <div className="skeleton-field">
                  <SkeletonBlock width="38%" height={12} />
                  <div className="onboarding-skeleton-suggestions">
                    {["65px", "48px", "71px", "122px", "80px", "116px"].map((width) =>
                      <SkeletonBlock key={width} width={width} height={30} />)}
                  </div>
                </div>
                <SetupField height={42} />
                <div className="event-form-row event-date-row">
                  <SetupField width="42%" height={42} /><SetupField width="60%" height={42} /><SetupField width="63%" height={42} />
                </div>
                <SetupField width="49%" height={42} />
              </div>
              <div className="event-dialog-actions">
                <SkeletonBlock width="109px" height={40} /><SkeletonBlock width="124px" height={40} />
              </div>
            </div>
          </div> : <div className="wedding-form">
            <SkeletonBlock width="90px" height={12} />
            <div className="wedding-form-row"><SetupField width="47%" /><SetupField width="51%" /></div>
            <SetupField width="30%" />
            <div className="wedding-form-row"><SetupField width="47%" /><SetupField width="44%" /></div>
            <SetupField width="26%" height={80} />
            <SetupField width="22%" />
            <SetupField width="20%" />
            <div className="wedding-submit"><SkeletonBlock height={50} /></div>
          </div>}
        </div>
      </LoadingSkeleton>
    </main>
  );
}
