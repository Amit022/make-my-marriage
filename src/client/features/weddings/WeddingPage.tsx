import type { WorkspaceView } from "./WorkspaceSkeletons.js";
import type { ComingSoonPage } from "./ComingSoon.js";
import { useCallback, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import type { PlannerSession } from "../../../shared/contracts/auth.js";
import type { WeddingMembership, WeddingSummary } from "../../../shared/contracts/wedding.js";
import { apiRequest, AuthApiError, authErrorMessage, authRequest } from "../auth/auth-api.js";
import type { EventPage } from "../events/EventsWorkspace.js";
import type { GuestPage } from "../guests/GuestWorkspace.js";
import { useWorkspaceToast } from "../../components/WorkspaceToasts.js";
import { RoleBadge } from "../../components/RoleBadge.js";
import { Icon } from "../../components/Icon.js";
import { FormSkeleton, LoadingAction } from "../../components/LoadingSkeleton.js";
import { WeddingOnboarding } from "./WeddingOnboarding.js";
import { EditProfileDialog } from "./EditProfileDialog.js";
import { WeddingOverview } from "./WeddingOverview.js";
import { WeddingOnboardingSkeleton, WeddingWorkspaceSkeleton, weddingLoadingView } from "./WeddingLoading.js";
import "./weddings.css";

export function WeddingPage({ path, weddingId, guestPage, eventPage, taskPage, budgetPage, organizersPage, schedulePage, galleryPage, comingSoonPage }: { path: string; weddingId?: string; guestPage?: GuestPage; taskPage?: boolean; budgetPage?: boolean; organizersPage?: boolean; schedulePage?: boolean; galleryPage?: boolean; comingSoonPage?: ComingSoonPage; eventPage?: EventPage }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [params] = useSearchParams();
  const loadingView = weddingLoadingView(
    { guestPage, eventPage, taskPage, budgetPage, organizersPage, schedulePage, galleryPage, comingSoonPage },
    params.has("vendor"),
    state?.fromEventDetails === true,
  );
  const showToast = useWorkspaceToast();
  const signIn = useEffectEvent(() => navigate("/sign-in", { replace: true }));
  const [eventWedding, setEventWedding] = useState<WeddingSummary>();
  const [finishingSetup, setFinishingSetup] = useState(false);
  const [eventStepFailed, setEventStepFailed] = useState(false);
  const [session, setSession] = useState<PlannerSession>();
  const [sessionFailed, setSessionFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const signOutDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = signOutDialog.current;
    if (confirmingSignOut && dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, [confirmingSignOut]);
  const [editing, setEditing] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const profileMenu = useRef<HTMLDetailsElement>(null);
  const profileTrigger = useRef<HTMLElement>(null);

  function openEditor() {
    if (profileMenu.current) profileMenu.current.open = false;
    setEditing(true);
  }

  function closeEditor() {
    setEditing(false);
    profileTrigger.current?.focus();
  }

  const refreshSession = useCallback(() => {
    setSessionFailed(false);
    setAttempt((count) => count + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    authRequest<PlannerSession>("/me", undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setSession(data); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof AuthApiError && error.status === 401) {
          signIn();
          return;
        }
        setSessionFailed(true);
        showToast({ tone: "error", message: authErrorMessage(error), retry: refreshSession });
      });
    return () => controller.abort();
  }, [attempt, weddingId, showToast, refreshSession]);

  function closeSignOut() {
    signOutDialog.current?.close();
    setConfirmingSignOut(false);
    profileTrigger.current?.focus();
  }

  async function signOut() {
    if (signingOut) return;
    setSignOutError("");
    setSigningOut(true);
    try {
      await authRequest("/logout", {});
      navigate("/", { replace: true });
    } catch (error) {
      setSignOutError(authErrorMessage(error));
      setSigningOut(false);
    }
  }

  const initials = session?.user.displayName.trim().split(/\s+/).slice(0, 2)
    .map((part) => Array.from(part)[0]).join("");
  const firstMembership = session?.memberships[0];
  const workspaceRole = session?.memberships.find((membership) => membership.weddingId === weddingId)?.role;
  const onboarding = path === "/onboarding" || path === "/onboarding/events" || path === "/onboarding/details";
  const revisingDetails = path === "/onboarding/details" || (path === "/onboarding" && params.get("step") === "details");
  const explicitEventStep = path === "/onboarding/events" || (path === "/onboarding" && params.get("step") === "event");
  const pendingSetupId = eventWedding?.id ?? session?.pendingOnboardingWeddingId;
  const eventStep = !revisingDetails && (explicitEventStep || Boolean(pendingSetupId));
  const setupMembership = firstMembership?.role === "admin" ? firstMembership.weddingId : undefined;
  const setupId = onboarding && session?.canCreateWedding && (eventStep || revisingDetails)
    ? pendingSetupId ?? setupMembership
    : undefined;
  const setupWedding = setupId && eventWedding?.id === setupId ? eventWedding : undefined;

  useEffect(() => {
    if (!setupId || setupWedding) return;
    const controller = new AbortController();
    apiRequest<WeddingSummary>(`/weddings/${encodeURIComponent(setupId)}`, undefined, controller.signal)
      .then((wedding) => { if (!controller.signal.aborted) setEventWedding(wedding); })
      .catch(() => { if (!controller.signal.aborted) setEventStepFailed(true); });
    return () => controller.abort();
  }, [setupId, setupWedding]);

  if (path === "/account" && session?.pendingOnboardingWeddingId) {
    return <Navigate to="/onboarding/events" replace />;
  }
  if (session && !weddingId && firstMembership && !setupId) {
    return <Navigate to={`/weddings/${firstMembership.weddingId}${firstMembership.role === "organizer" ? "/events" : ""}`} replace />;
  }
  if (session?.canCreateWedding && path === "/account") return <Navigate to="/onboarding" replace />;
  if (!session && !sessionFailed && weddingId) return <WeddingWorkspaceSkeleton view={loadingView} />;

  function profileControl(settings: boolean) {
    if (!session) return null;
    return (
      <details
        className="wedding-account"
        ref={profileMenu}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && event.currentTarget.open) {
            event.currentTarget.open = false;
            profileTrigger.current?.focus();
          }
        }}
      >
        <summary className={settings ? "overview-settings-trigger" : "wedding-account-profile"}
          ref={profileTrigger} aria-label={settings ? "Settings" : undefined}>
          {settings ? <Icon name="settings" /> : (
            <>
              <span className="wedding-account-avatar" aria-hidden="true">{initials}</span>
              <span className="wedding-account-name">{session.user.displayName}</span>
              {workspaceRole && <RoleBadge role={workspaceRole} />}
              <Icon name="expand_more" />
            </>
          )}
        </summary>
        <div className="wedding-profile-menu">
          {settings && <button type="button" onClick={() => {
            if (profileMenu.current) profileMenu.current.open = false;
            setEditingProfile(true);
          }}><Icon name="person" /> Edit profile</button>}
          {workspaceRole === "admin" && (
            <button type="button" onClick={openEditor}><Icon name="edit" /> Edit wedding</button>
          )}
          <button type="button" aria-haspopup="dialog" onClick={() => {
            if (profileMenu.current) profileMenu.current.open = false;
            setSignOutError("");
            setConfirmingSignOut(true);
          }}>
            <Icon name="logout" /> Sign out
          </button>
        </div>
      </details>
    );
  }

  const confirmation = confirmingSignOut && (
    <dialog ref={signOutDialog} className="wedding-dialog sign-out-dialog" aria-labelledby="sign-out-title"
      aria-describedby="sign-out-description" onCancel={(event) => {
        event.preventDefault();
        if (!signingOut) closeSignOut();
      }}>
      <div className="sign-out-dialog-content">
        <span className="sign-out-dialog-icon"><Icon name="logout" /></span>
        <h2 id="sign-out-title">Sign out of your workspace?</h2>
        <p id="sign-out-description">You can sign back in anytime to pick up where you left off.</p>
      </div>
      {signOutError && <p className="wedding-field-error" role="alert">{signOutError}</p>}
      <div className="sign-out-dialog-actions">
        <button type="button" className="button button-secondary" onClick={closeSignOut} autoFocus disabled={signingOut}>Cancel</button>
        <button type="button" className="button button-primary" onClick={signOut} disabled={signingOut} aria-busy={signingOut}>
          <LoadingAction pending={signingOut}>Sign out</LoadingAction>
        </button>
      </div>
    </dialog>
  );

  if (session && weddingId) {
    const closeProfile = () => {
      setEditingProfile(false);
      profileTrigger.current?.focus();
    };
    return (
      <>
        <WeddingDashboard key={weddingId} weddingId={weddingId} loadingView={loadingView} guestPage={guestPage} eventPage={eventPage} taskPage={taskPage} budgetPage={budgetPage} organizersPage={organizersPage} schedulePage={schedulePage} galleryPage={galleryPage} comingSoonPage={comingSoonPage} role={workspaceRole}
          editing={editing && workspaceRole === "admin"} onCloseEditor={closeEditor}
          profile={profileControl(false)} settings={profileControl(true)} displayName={session.user.displayName} />
        {confirmation}
        {editingProfile && <EditProfileDialog displayName={session.user.displayName} onClose={closeProfile} onSaved={(user) => {
          setSession({ ...session, user });
          closeProfile();
        }} />}
      </>
    );
  }

  return (
    <div className="wedding-page">
      {!onboarding && <header className="auth-header wedding-header">
        <div className="auth-header-inner">
          <Link to="/" className="auth-brand wedding-wordmark">
            <span className="wedding-brand-mark" aria-hidden="true">M</span>
            <span>Make My Marriage</span>
          </Link>
          {profileControl(false)}
        </div>
      </header>}
      {confirmation}
      {!session && !sessionFailed && onboarding && <WeddingOnboardingSkeleton eventStep={eventStep} />}
      {!session && (sessionFailed || !onboarding) && (
        <main className="wedding-status">
          {sessionFailed
            ? <button type="button" className="button button-secondary" onClick={refreshSession}>Try again</button>
            : <FormSkeleton label="Checking your account" />}
        </main>
      )}
      {session && !weddingId && (setupId && !setupWedding
        ? eventStepFailed ? <main className="wedding-status">
          <p>Couldn’t load your wedding details.</p>
          <button className="button button-secondary" type="button" onClick={() => window.location.reload()}>Try again</button>
        </main> : <WeddingOnboardingSkeleton eventStep={eventStep} />
        : session.canCreateWedding
          ? (eventStep || revisingDetails) && !setupId
            ? <Navigate to="/onboarding" replace />
            : <WeddingOnboarding key={setupWedding?.id ?? "new"} setupWedding={setupWedding} eventStep={eventStep}
              profile={profileControl(false)} onBack={() => navigate("/onboarding/details", { replace: true })}
              finishingSetup={finishingSetup}
              onFinish={setupWedding ? async () => {
                if (finishingSetup) return;
                setFinishingSetup(true);
                try {
                  await apiRequest(`/weddings/${setupWedding.id}/finish-onboarding`, {});
                  setSession({
                    ...session,
                    pendingOnboardingWeddingId: undefined,
                    memberships: session.memberships.some(({ weddingId }) => weddingId === setupWedding.id)
                      ? session.memberships : [...session.memberships, { weddingId: setupWedding.id, role: "admin" }],
                  });
                  navigate(`/weddings/${setupWedding.id}`, { replace: true });
                } finally {
                  setFinishingSetup(false);
                }
              } : undefined}
              onCompleted={(wedding) => navigate(`/weddings/${wedding.id}`, { replace: true })}
              onCreated={(wedding) => {
                setEventWedding(wedding);
                navigate("/onboarding/events", { replace: true });
              }}
              onConflict={refreshSession} />
          : <main className="wedding-status"><h1>Your planner account</h1><p>Open your wedding invitation to join a workspace.</p></main>)}

    </div>
  );
}

function WeddingDashboard({ weddingId, loadingView, editing, onCloseEditor, profile, settings, displayName, guestPage, eventPage, taskPage, budgetPage, organizersPage, schedulePage, galleryPage, comingSoonPage, role }: {
  weddingId: string;
  loadingView: WorkspaceView;
  guestPage?: GuestPage;
  taskPage?: boolean; budgetPage?: boolean; organizersPage?: boolean; schedulePage?: boolean; galleryPage?: boolean; comingSoonPage?: ComingSoonPage; eventPage?: EventPage;
  role?: WeddingMembership["role"];
  editing: boolean;
  profile: ReactNode;
  settings: ReactNode;
  displayName: string;
  onCloseEditor: () => void;
}) {
  const navigate = useNavigate();
  const showToast = useWorkspaceToast();
  const signIn = useEffectEvent(() => navigate("/sign-in", { replace: true }));
  const [wedding, setWedding] = useState<WeddingSummary>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [accessDenied, setAccessDenied] = useState(false);
  const retry = useCallback(() => {
    setError("");
    setAttempt((count) => count + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const path = `/weddings/${encodeURIComponent(weddingId)}`;
    const request = role === "organizer"
      ? apiRequest<WeddingSummary>(path, undefined, controller.signal)
      : apiRequest<{ wedding: WeddingSummary }>(`${path}/dashboard`, undefined, controller.signal).then(({ wedding }) => wedding);
    request.then((wedding) => { if (!controller.signal.aborted) setWedding(wedding); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof AuthApiError && error.status === 401) {
          signIn();
          return;
        }
        const denied = error instanceof AuthApiError && [403, 404].includes(error.status);
        setAccessDenied(denied);
        const message = authErrorMessage(error);
        setError(message);
        showToast({ tone: "error", message, retry: denied ? undefined : retry });
      });
    return () => controller.abort();
  }, [attempt, weddingId, role, showToast, retry]);

  if (!wedding) {
    if (!error) return <WeddingWorkspaceSkeleton view={loadingView} />;
    return (
      <main className="wedding-status">
        {accessDenied && <p>Wedding workspace unavailable.</p>}
        {!accessDenied && <button className="button button-secondary" type="button" onClick={retry}>Try again</button>}
        <Link to="/">Back to home</Link>
        {profile}
      </main>
    );
  }

  if (role === "organizer" && (budgetPage || organizersPage || (!eventPage && !guestPage && !taskPage && !schedulePage && !galleryPage && !comingSoonPage))) return <Navigate to={`/weddings/${weddingId}/events`} replace />;

  return (
    <>
      <WeddingOverview wedding={wedding} settings={settings} displayName={displayName} guestPage={guestPage} eventPage={eventPage} taskPage={taskPage} budgetPage={budgetPage} organizersPage={organizersPage} schedulePage={schedulePage} galleryPage={galleryPage} comingSoonPage={comingSoonPage} role={role ?? "admin"} />
      {editing && <WeddingOnboarding initialWedding={wedding} onCancel={onCloseEditor} onCreated={(updated) => {
        setWedding(updated);
        onCloseEditor();
      }} />}
    </>
  );
}
