import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { PlannerSession } from "../../../shared/contracts/auth.js";
import { AuthLayout } from "./AuthLayout.js";
import { AuthApiError, authErrorMessage, authRequest } from "./auth-api.js";

export function AccountPage() {
  const navigate = useNavigate();
  const [retryCount, setRetryCount] = useState(0);
  const [session, setSession] = useState<PlannerSession>();
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    authRequest<PlannerSession>("/me", undefined, controller.signal)
      .then(setSession)
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof AuthApiError && error.status === 401) {
          navigate("/sign-in", { replace: true });
          return;
        }
        setError(authErrorMessage(error));
      });
    return () => controller.abort();
  }, [navigate, retryCount]);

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

  return (
    <AuthLayout title="Your planner account">
      {session ? (
        <>
          <p>Welcome, {session.user.displayName}.</p>
          <p>{session.user.email}</p>
          <button className="button button-secondary" type="button" disabled={signingOut} onClick={signOut}>
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </>
      ) : !error && <p role="status">Checking your session…</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {!session && error && <button className="button button-secondary" type="button" onClick={() => { setError(""); setRetryCount((count) => count + 1); }}>Try again</button>}
    </AuthLayout>
  );
}
