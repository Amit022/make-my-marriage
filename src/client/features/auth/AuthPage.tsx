import type { PlannerSession } from "../../../shared/contracts/auth.js";
import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Icon } from "../../components/Icon.js";
import { LoadingAction } from "../../components/LoadingSkeleton.js";
import { WeddingOnboardingSkeleton } from "../weddings/WeddingLoading.js";
import { AuthLayout } from "./AuthLayout.js";
import { authErrorMessage, authRequest } from "./auth-api.js";

const forms = {
  "/sign-in": {
    title: "Welcome back",
    description: "Sign in to your couple or organizer account.",
    path: "/login",
    action: "Sign in",
  },
  "/sign-up": {
    title: "Create your account",
    description: "Use your email to set up a planner account.",
    path: "/register",
    action: "Create account",
  },
  "/forgot-password": {
    title: "Forgot your password?",
    description: "Password reset is available for accounts with a previously verified email address.",
    path: "/password/forgot",
    action: "Send reset link",
    notice: "If this email is registered and verified, a reset link will arrive by email.",
  },
  "/reset-password": {
    title: "Choose a new password",
    description: "Enter a new password for your planner account.",
    path: "/password/reset",
    action: "Update password",
    notice: "Your password has been updated. Sign in with your new password.",
  },
};

type FormRoute = keyof typeof forms;

export function isAuthFormRoute(path: string): path is FormRoute {
  return Object.hasOwn(forms, path);
}

export function AuthPage({ route }: { route: FormRoute }) {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");
  const form = forms[route];
  const signingIn = route === "/sign-in";
  const registering = route === "/sign-up";
  const requestingReset = route === "/forgot-password";
  const resetting = route === "/reset-password";
  const workspacePreview = registering ? "sign-up" : "sign-in";
  const hasNewPassword = registering || resetting;
  const token = resetting ? hash.slice(1) : "";
  const plannerInvite = /^#(partner|organizer)=[\w-]{43}$/.exec(hash)?.[1];
  const validLink = !resetting || /^[A-Za-z0-9_-]{43}$/.test(token);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    setPending(true);
    try {
      const session = await authRequest<PlannerSession>(form.path, resetting ? { ...fields, token } : fields);
      if (signingIn || registering) {
        if (plannerInvite) { navigate(`/join-${plannerInvite}${hash}`, { replace: true }); return; }
        navigate(session?.pendingOnboardingWeddingId ? "/onboarding/events"
          : session?.canCreateWedding && !session.memberships.length ? "/onboarding" : "/account", { replace: true });
        return;
      }
      if (resetting) navigate(route, { replace: true });
      setComplete(true);
    } catch (error) {
      setError(authErrorMessage(error));
    } finally {
      setPending(false);
    }
  }

  const preparingWorkspace = pending && (signingIn || registering);

  return (
    <>
      <div hidden={preparingWorkspace}>
      <AuthLayout title={form.title} workspacePreview={workspacePreview}>
        {!complete && <p>{form.description}</p>}
        {complete && "notice" in form && <p className="auth-notice" role="status">{form.notice}</p>}
        {!complete && !validLink && <p className="auth-error" role="alert">This link is incomplete or invalid.</p>}
        {!complete && validLink && (
          <form className="auth-form" onSubmit={submit}>
            {registering && (
              <label>
                Name
                <input name="displayName" autoComplete="name" maxLength={80} required />
              </label>
            )}
            {!resetting && (
              <label>
                Email address
                <input name="email" type="email" autoComplete="email" placeholder="you@example.com" maxLength={254} required />
              </label>
            )}
            {!requestingReset && (
              <div className="auth-password-field">
                <div className="auth-password-heading">
                  <label htmlFor="auth-password">{resetting ? "New password" : "Password"}</label>
                  {signingIn && <Link to="/forgot-password">Forgot password?</Link>}
                </div>
                <div className="auth-password-input">
                  <input
                    id="auth-password"
                    name={resetting ? "newPassword" : "password"}
                    type={showPassword ? "text" : "password"}
                    autoComplete={hasNewPassword ? "new-password" : "current-password"}
                    placeholder={resetting ? "Enter a new password" : "Enter your password"}
                    required
                  />
                  <button
                    type="button"
                    className="auth-password-toggle"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    <Icon name={showPassword ? "visibility_off" : "visibility"} />
                  </button>
                </div>
              </div>
            )}
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="button button-primary" type="submit" disabled={pending} aria-busy={pending}>
              <LoadingAction pending={pending}>{form.action}</LoadingAction>
            </button>
          </form>
        )}
        <nav className="auth-links" aria-label="Account actions">
          {signingIn ? (
            <>
              <p>New to Make My Marriage? <Link to={`/sign-up${plannerInvite ? hash : ""}`}>Create an account</Link></p>
              <p>Joining as an organizer? Open the invite link shared with you.</p>
            </>
          ) : (
            <p>
              {registering && !complete && "Already have an account? "}
              <Link to={`/sign-in${plannerInvite ? hash : ""}`}>{requestingReset || resetting ? "Back to sign in" : "Sign in"}</Link>
            </p>
          )}
          {resetting && !complete && <Link to="/forgot-password">Request a new reset link</Link>}
        </nav>
      </AuthLayout>
      </div>
      {preparingWorkspace && <WeddingOnboardingSkeleton label="Checking your account" />}
    </>
  );
}
