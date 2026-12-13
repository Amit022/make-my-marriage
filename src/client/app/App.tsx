import { useLocation } from "react-router-dom";
import { WeddingPage } from "../features/weddings/WeddingPage.js";
import { AuthPage, isAuthFormRoute } from "../features/auth/AuthPage.js";
import { LandingPage } from "../features/landing/LandingPage.js";

export function App() {
  const path = useLocation().pathname.replace(/\/$/, "") || "/";
  const weddingPath = /^\/weddings\/([^/]+)$/.exec(path);
  if (path === "/account" || path === "/onboarding" || weddingPath) {
    return <WeddingPage path={path} weddingId={weddingPath?.[1]} />;
  }
  if (isAuthFormRoute(path)) return <AuthPage key={path} route={path} />;
  return <LandingPage />;
}
