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

export function WeddingOnboardingSkeleton() {
  return (
    <main>
      <LoadingSkeleton label="Preparing wedding setup">
        <div className="wedding-onboarding">
          <div className="skeleton-stack">
            <SkeletonBlock width="79%" height={38} />
            <SkeletonBlock width="95%" />
            <div className="wedding-preview"><SkeletonBlock height={220} /></div>
          </div>
          <div className="wedding-form skeleton-stack">
            {[0, 1, 2, 3, 4].map((field) => <div className="skeleton-field" key={field}>
              <SkeletonBlock width="28%" height={11} />
              <SkeletonBlock height={47} />
            </div>)}
            <SkeletonBlock height={48} />
          </div>
        </div>
      </LoadingSkeleton>
    </main>
  );
}
