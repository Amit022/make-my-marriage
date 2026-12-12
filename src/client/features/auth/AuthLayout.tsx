import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AuthWorkspacePreview } from "./AuthWorkspacePreview.js";
import "./auth.css";

interface AuthLayoutProps {
  title: string;
  children: ReactNode;
  workspacePreview?: "sign-in" | "sign-up";
}

export function AuthLayout({ title, children, workspacePreview }: AuthLayoutProps) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, [title]);

  return (
    <div className="auth-page">
      <header className="auth-header">
        <div className="auth-header-inner">
          <Link to="/" className="auth-brand">Make My Marriage</Link>
          <span>Couple &amp; Organizer Workspace</span>
        </div>
      </header>
      <main className={workspacePreview ? "auth-content auth-content-split" : "auth-content"}>
        <div className="auth-panel">
          <section className="auth-card" aria-labelledby="auth-heading">
            <h1 id="auth-heading" ref={heading} tabIndex={-1}>{title}</h1>
            {children}
          </section>
          {workspacePreview && (
            <aside className="auth-guest-note">
              <p><strong>Here for a wedding?</strong> Guests don’t need an account. Open the invitation link shared with you to RSVP, watch the live stream, or share photos.</p>
            </aside>
          )}
        </div>
        {workspacePreview && <AuthWorkspacePreview registering={workspacePreview === "sign-up"} />}
      </main>
    </div>
  );
}
