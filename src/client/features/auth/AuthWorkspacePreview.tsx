const events = [
  { date: "Nov 14", name: "Mehendi Courtyard", detail: "14/14 tasks", className: "text-positive" },
  { date: "Nov 15", name: "Wedding Ceremony", detail: "YouTube Live", className: "text-primary" },
];

export function AuthWorkspacePreview({ registering }: { registering: boolean }) {
  return (
    <aside className="auth-intro" aria-labelledby="auth-intro-heading">
      <h2 id="auth-intro-heading">Your wedding plan,<br /> all in one place.</h2>
      <p>{registering
        ? "Create an account to bring your events, guests, tasks, and organizers together."
        : "Sign in to pick up where you left off with your events, guests, tasks, and organizers."}</p>
      <div className="auth-preview" aria-label="Example wedding workspace">
        <div className="auth-preview-header">
          <div>
            <strong>Ananya &amp; Rohan</strong>
            <p>Nov 14–16, 2026 · Udaipur</p>
          </div>
          <span>184 / 220 RSVPs</span>
        </div>
        <ul className="auth-preview-events">
          {events.map((event) => (
            <li key={event.name}>
              <span className="auth-event-date">{event.date}</span>
              <strong>{event.name}</strong>
              <span className={event.className}>{event.detail}</span>
            </li>
          ))}
        </ul>
        <div className="auth-preview-task">
          <span>Next task: Confirm sound check with DJ</span>
          <span>Arjun</span>
        </div>
      </div>
    </aside>
  );
}
