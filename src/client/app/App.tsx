import { WorkspaceToasts } from "../components/WorkspaceToasts.js";
import { useLocation } from "react-router-dom";
import { GuestRsvp } from "../features/guests/GuestRsvp.js";
import { WeddingPage } from "../features/weddings/WeddingPage.js";
import { AuthPage, isAuthFormRoute } from "../features/auth/AuthPage.js";
import { LandingPage } from "../features/landing/LandingPage.js";

export function App() {
  const { pathname, hash } = useLocation();
  const path = pathname.replace(/\/$/, "") || "/";
  const weddingPath = /^\/weddings\/([^/]+)(?:\/(guests)(?:\/(new))?)?$/.exec(path);
  if (path === "/account" || path === "/onboarding" || weddingPath) {
    return <WorkspaceToasts>
      <WeddingPage path={path} weddingId={weddingPath?.[1]}
        guestPage={weddingPath?.[2] ? (weddingPath[3] ? "new" : "list") : undefined} />
    </WorkspaceToasts>;
  }
  if (path === "/rsvp" || ((path === "/sign-in" || path === "/sign-up") && hash.startsWith("#invite="))) return <GuestRsvp />;
  if (isAuthFormRoute(path)) return <AuthPage key={path} route={path} />;
  return <LandingPage />;
}
