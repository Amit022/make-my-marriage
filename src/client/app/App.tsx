import { useLocation } from "react-router-dom";
import { AccountPage } from "../features/auth/AccountPage.js";
import { AuthPage, isAuthFormRoute } from "../features/auth/AuthPage.js";
import { LandingPage } from "../features/landing/LandingPage.js";

export function App() {
  const path = useLocation().pathname.replace(/\/$/, "") || "/";
  if (path === "/account") return <AccountPage />;
  if (isAuthFormRoute(path)) return <AuthPage key={path} route={path} />;
  return <LandingPage />;
}
