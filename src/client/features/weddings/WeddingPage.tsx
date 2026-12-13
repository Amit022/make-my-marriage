import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import type { PlannerSession } from "../../../shared/contracts/auth.js";
import type { WeddingSummary } from "../../../shared/contracts/wedding.js";
import { apiRequest, AuthApiError, authErrorMessage, authRequest } from "../auth/auth-api.js";
import { Icon } from "../../components/Icon.js";
import { WeddingOnboarding, formatWeddingDate } from "./WeddingOnboarding.js";
import "./weddings.css";

export function WeddingPage({ path, weddingId }: { path: string; weddingId?: string }) {
  const navigate = useNavigate();
  const [session, setSession] = useState<PlannerSession>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    authRequest<PlannerSession>("/me", undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setSession(data); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof AuthApiError && error.status === 401) {
          navigate("/sign-in", { replace: true });
          return;
        }
        setError(authErrorMessage(error));
      });
    return () => controller.abort();
  }, [attempt, navigate]);

  async function signOut() {
    setSigningOut(true);
    setError("");
    try {
      await authRequest("/logout", {});
      navigate("/", { replace: true });
    } catch (error) {
      setError(authErrorMessage(error));
      setSigningOut(false);
    }
  }

  function refreshSession() {
    setError("");
    setAttempt((count) => count + 1);
  }

  const initials = session?.user.displayName.trim().split(/\s+/).slice(0, 2)
    .map((part) => Array.from(part)[0]).join("");
  const firstMembership = session?.memberships[0];
  const workspaceRole = session?.memberships.find((membership) => membership.weddingId === weddingId)?.role;
  const roleLabel = workspaceRole === "admin" ? "Admin"
    : workspaceRole === "organizer" ? "Organizer"
    : !firstMembership && session?.canCreateWedding ? "Couple" : undefined;
  if (session && !weddingId && firstMembership) {
    return <Navigate to={`/weddings/${firstMembership.weddingId}`} replace />;
  }
  if (session?.canCreateWedding && path === "/account") return <Navigate to="/onboarding" replace />;

  return (
    <div className="wedding-page">
      <header className="auth-header wedding-header">
        <div className="auth-header-inner">
          <Link to="/account" className="auth-brand wedding-wordmark">
            <span className="wedding-brand-mark" aria-hidden="true">M</span>
            <span>Make My Marriage</span>
          </Link>
          {session && (
            <div className="wedding-account">
              <div className="wedding-account-profile">
                <span className="wedding-account-avatar" aria-hidden="true">{initials}</span>
                <div className="wedding-account-identity">
                  <span className="wedding-account-name">{session.user.displayName}</span>
                  {roleLabel && <span className="wedding-role" data-role={workspaceRole}>{roleLabel}</span>}
                </div>
              </div>
              <button className="button wedding-sign-out" type="button" disabled={signingOut} onClick={signOut}>
                <Icon name="logout" />
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </div>
          )}
        </div>
      </header>
      {error && <div className="wedding-status" role="alert">{error}</div>}
      {!session && (
        <main className="wedding-status">
          {error
            ? <button type="button" className="button button-secondary" onClick={refreshSession}>Try again</button>
            : <p role="status">Checking your session…</p>}
        </main>
      )}
      {session && weddingId && <WeddingDashboard key={weddingId} weddingId={weddingId} />}
      {session && !weddingId && (session.canCreateWedding
        ? <WeddingOnboarding onCreated={(wedding) => {
          setSession({ ...session, memberships: [{ weddingId: wedding.id, role: "admin" }] });
          navigate(`/weddings/${wedding.id}`, { replace: true });
        }} onConflict={refreshSession} />
        : <main className="wedding-status"><h1>Your planner account</h1><p>Open your wedding invitation to join a workspace.</p></main>)}
    </div>
  );
}

function WeddingDashboard({ weddingId }: { weddingId: string }) {
  const navigate = useNavigate();
  const [wedding, setWedding] = useState<WeddingSummary>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<WeddingSummary>(`/weddings/${encodeURIComponent(weddingId)}`, undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setWedding(data); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof AuthApiError && error.status === 401) {
          navigate("/sign-in", { replace: true });
          return;
        }
        setError(authErrorMessage(error));
      });
    return () => controller.abort();
  }, [attempt, navigate, weddingId]);

  if (!wedding) {
    return (
      <main className="wedding-status">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="button button-secondary" type="button" onClick={() => {
              setError("");
              setAttempt((count) => count + 1);
            }}>Try again</button>
            <Link to="/account">Go to my workspace</Link>
          </>
        ) : <p role="status">Opening your wedding workspace…</p>}
      </main>
    );
  }

  return (
    <main className="wedding-dashboard">
      <header className="wedding-dashboard-title">
        <h1>{wedding.displayName}</h1>
        <p>{wedding.brideName} &amp; {wedding.groomName}</p>
        <div className="wedding-meta">
          <span><Icon name="calendar_today" /> {formatWeddingDate(wedding.weddingDate)}</span>
          <span><Icon name="location_on" /> {wedding.primaryLocation}</span>
        </div>
        {wedding.description && <p className="wedding-description">{wedding.description}</p>}
      </header>
      <section className="wedding-empty" aria-labelledby="first-event-title">
        <Icon name="event" />
        <h2 id="first-event-title">Add your first event</h2>
        <p>Start with any ceremony or celebration. You can add the rest later.</p>
        <button className="button button-primary" type="button" disabled aria-describedby="event-availability">Add event</button>
        <p id="event-availability">Event creation is coming soon.</p>
      </section>
    </main>
  );
}
