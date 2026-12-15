import { isComingSoonPage } from "../features/weddings/ComingSoon.js";
import { JoinPlanner } from "../features/weddings/PartnerInvite.js";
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
  const eventPath = /^\/weddings\/([^/]+)\/events(?:\/(new|[a-f\d]{24})(?:\/(edit))?)?$/i.exec(path);
  const taskPath = /^\/weddings\/([^/]+)\/tasks$/.exec(path);
  const budgetPath = /^\/weddings\/([^/]+)\/budget$/.exec(path);
  const organizersPath = /^\/weddings\/([^/]+)\/organizers$/.exec(path);
  const galleryPath = /^\/weddings\/([^/]+)\/gallery$/.exec(path);
  const schedulePath = /^\/weddings\/([^/]+)\/schedule$/.exec(path);
  const logisticsPath = /^\/weddings\/([^/]+)\/([^/]+)$/.exec(path);
  const logisticsSlug = logisticsPath?.[2];
  const comingSoonPage = isComingSoonPage(logisticsSlug) ? logisticsSlug : undefined;
  const onboardingPath = /^\/onboarding(?:\/(events|details))?$/.exec(path);
  if (path === "/account" || onboardingPath || weddingPath || eventPath || taskPath || budgetPath || organizersPath || schedulePath || galleryPath || comingSoonPage) {
    return <WorkspaceToasts>
      <WeddingPage path={path} weddingId={weddingPath?.[1] ?? eventPath?.[1] ?? taskPath?.[1] ?? budgetPath?.[1] ?? organizersPath?.[1] ?? schedulePath?.[1] ?? galleryPath?.[1] ?? (comingSoonPage ? logisticsPath?.[1] : undefined)} comingSoonPage={comingSoonPage} galleryPage={Boolean(galleryPath)} schedulePage={Boolean(schedulePath)} organizersPage={Boolean(organizersPath)} budgetPage={Boolean(budgetPath)} taskPage={Boolean(taskPath)}
        eventPage={eventPath ? { mode: eventPath[2] === "new" ? "new" : eventPath[3] ? "edit" : eventPath[2] ? "view" : "list",
          id: eventPath[2] === "new" ? undefined : eventPath[2] } : undefined}
        guestPage={weddingPath?.[2] ? (weddingPath[3] ? "new" : "list") : undefined} />
    </WorkspaceToasts>;
  }
  if (path === "/rsvp" || ((path === "/sign-in" || path === "/sign-up") && hash.startsWith("#invite="))) return <GuestRsvp />;
  if (path === "/join-partner" || path === "/join-organizer") return <JoinPlanner kind={path === "/join-partner" ? "partner" : "organizer"} />;
  if (isAuthFormRoute(path)) return <AuthPage key={path} route={path} />;
  return <LandingPage />;
}
