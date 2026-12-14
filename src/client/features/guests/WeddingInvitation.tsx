import { useEffect, useRef, type ReactNode, type Ref } from "react";
import { Link } from "react-router-dom";
import type { GuestInvitationDetails } from "../../../shared/contracts/guest.js";
import { LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";
import "./wedding-invitation.css";

const weddingDateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});

function InvitationFrame({ children, details }: { children: ReactNode; details?: ReactNode }) {
  return (
    <div className="invitation-page">
      <header className="invitation-header">
        <Link to="/">Make My Marriage</Link>
      </header>
      <main className="invitation-main">
        {children}
        {details}
      </main>
    </div>
  );
}

export function WeddingInvitation({ invitation, guestName, children, details }: {
  invitation: GuestInvitationDetails; guestName: string; children: ReactNode; details?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, []);

  return <InvitationFrame details={details}>
    <WeddingInvitationCard invitation={invitation} guestName={guestName} headingRef={heading}>{children}</WeddingInvitationCard>
  </InvitationFrame>;
}

export function WeddingInvitationCard({ invitation, guestName, headingRef, children }: {
  invitation: Pick<GuestInvitationDetails, "brideName" | "groomName" | "weddingDate" | "primaryLocation">;
  guestName: string;
  headingRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  const date = weddingDateFormat.format(new Date(`${invitation.weddingDate}T00:00:00Z`));
  return (
    <div className="invitation-card">
      <div className="invitation-ornament" aria-hidden="true"><span /></div>
      <p className="invitation-eyebrow">You’re invited</p>
      <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
        {invitation.brideName} <span>&amp;</span> {invitation.groomName}
      </h1>
      <p className="invitation-meta">
        <time dateTime={invitation.weddingDate}>{date}</time>
        {" · "}{invitation.primaryLocation}
      </p>
      <hr className="invitation-rule" />
      <p className="invitation-greeting">Dear {guestName}, we’d love to celebrate our wedding with you.</p>
      <section className="invitation-response" aria-labelledby="invitation-response-heading">
        {children}
      </section>
    </div>
  );
}

export function WeddingInvitationSkeleton() {
  return (
    <InvitationFrame>
      <div className="invitation-card"><LoadingSkeleton label="Opening your invitation">
        <div className="invitation-placeholder">
          <SkeletonBlock width="52px" height={20} />
          <SkeletonBlock width="108px" height={13} />
          <SkeletonBlock width="72%" height={42} />
          <SkeletonBlock width="52%" height={17} />
          <hr className="invitation-rule" />
          <SkeletonBlock width="82%" height={16} />
          <SkeletonBlock width="56%" height={16} />
          <div className="invitation-choices">
            {[0, 1, 2].map((choice) => <SkeletonBlock key={choice} height={48} />)}
          </div>
        </div>
      </LoadingSkeleton></div>
    </InvitationFrame>
  );
}
