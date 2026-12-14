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

function SetupField({ width = "35%", height = 44 }: { width?: string; height?: number }) {
  return <div className="skeleton-field onboarding-skeleton-field">
    <SkeletonBlock width={width} height={13} />
    <SkeletonBlock height={height} />
  </div>;
}

export function WeddingOnboardingSkeleton({ eventStep = false }: { eventStep?: boolean }) {
  return <OnboardingLayout eventStep={eventStep} profile={<SkeletonBlock width="82px" height={28} />} preview={
    <div className="skeleton-stack"><SkeletonBlock width="70%" height={20} /><SkeletonBlock width="92%" /></div>
  }>
    <LoadingSkeleton label={eventStep ? "Loading first event setup" : "Preparing wedding setup"}>
      <div className="wedding-form">
        <div className="onboarding-card-heading skeleton-field">
          <SkeletonBlock width="90px" height={12} />
          <SkeletonBlock width="68%" height={26} />
          <SkeletonBlock width="90%" height={16} />
        </div>
        {eventStep && <div className="onboarding-skeleton-suggestions">
          {["63px", "48px", "69px", "104px", "77px"].map((width) => <SkeletonBlock key={width} width={width} height={28} />)}
        </div>}
        {!eventStep && <div className="wedding-form-row"><SetupField /><SetupField /></div>}
        <SetupField />
        <div className="wedding-form-row"><SetupField /><SetupField /></div>
        {eventStep ? <SetupField /> : <>
          <div className="wedding-form-row"><SetupField /><SetupField /></div>
          <SetupField width="30%" height={60} />
        </>}
        <div className="wedding-submit"><SkeletonBlock width="190px" height={44} /></div>
      </div>
    </LoadingSkeleton>
  </OnboardingLayout>;
}
