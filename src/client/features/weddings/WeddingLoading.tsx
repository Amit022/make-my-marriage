import { DashboardBrand } from "./DashboardBrand.js";
import type { GuestPage } from "../guests/GuestWorkspace.js";
import type { EventPage } from "../events/EventsWorkspace.js";
import { OnboardingLayout } from "./OnboardingLayout.js";
import { LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";
import { WorkspaceContentSkeleton, type WorkspaceView } from "./WorkspaceSkeletons.js";

export function weddingLoadingView({ guestPage, eventPage, taskPage, budgetPage, organizersPage, schedulePage, galleryPage, comingSoonPage }: {
  guestPage?: GuestPage; eventPage?: EventPage; taskPage?: boolean; budgetPage?: boolean;
  organizersPage?: boolean; schedulePage?: boolean; galleryPage?: boolean; comingSoonPage?: string;
}, vendor: boolean, fromEventDetails: boolean): WorkspaceView {
  if (eventPage) return eventPage.mode === "view" || (eventPage.mode === "edit" && fromEventDetails) ? "event" : "events";
  if (guestPage) return "guests";
  if (taskPage) return "tasks";
  if (budgetPage) return vendor ? "vendor" : "budget";
  if (organizersPage) return "organizers";
  if (galleryPage) return "gallery";
  if (schedulePage) return "schedule";
  if (comingSoonPage) return "coming-soon";
  return "overview";
}

export function WeddingWorkspaceSkeleton({ view }: { view: WorkspaceView }) {
  return (
    <LoadingSkeleton label="Opening your wedding workspace">
      <div className={`overview-layout overview-layout-modern overview-layout-${view === "vendor" ? "budget" : view}`}>
        <aside className="overview-sidebar">
          <div className="overview-sidebar-heading"><div className="dashboard-brand"><DashboardBrand /></div></div>
          <div className="overview-wedding-card workspace-shimmer-lines">
            <SkeletonBlock width="68%" height={16} />
            <SkeletonBlock width="86%" height={12} />
            <SkeletonBlock height={8} />
          </div>
          <div className="overview-navigation overview-navigation-grouped">
            {[4, 3, 2, 2].map((count, group) => <div className="overview-nav-group" key={group}>
              <span className="overview-nav-label"><SkeletonBlock width="95px" height={10} /></span>
              {Array.from({ length: count }, (_, item) => <span className="workspace-shimmer-nav-item" key={item}>
                <SkeletonBlock width="15px" height={15} /><SkeletonBlock width={item % 2 ? "95px" : "72px"} height={13} />
              </span>)}
            </div>)}
          </div>
          <div className="overview-guest-card"><div>
            <SkeletonBlock width="75%" height={16} /><SkeletonBlock height={14} /><SkeletonBlock width="80%" height={14} />
            <SkeletonBlock height={34} />
          </div></div>
        </aside>
        <header className="overview-topbar workspace-skeleton-topbar" data-workspace-header={view === "events" ? "events" : view === "event" ? "event" : "standard"}>
          <SkeletonBlock width="min(42%, 260px)" height={18} />
          <SkeletonBlock width="min(32%, 180px)" height={34} />
        </header>
        <main className="overview-main"><WorkspaceContentSkeleton view={view} /></main>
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
