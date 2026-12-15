const steps = [
  ["Create your workspace", "Add your wedding dates, city, and core celebrations, from Mehendi and Sangeet to the ceremony and reception."],
  ["Invite your trusted team", "Bring family organizers in as Managers to help with events, guests, and day-of cues while keeping budgets private to Couple Admins."],
  ["Share one link with guests", "Give each guest a private invitation link to the events they’re invited to, with a separate RSVP for each celebration."],
] as const;

export function HowItWorksSection() {
  return <section id="how-it-works" className="landing-section landing-white">
    <div className="landing-container">
      <p className="landing-eyebrow">How it works</p>
      <h2>Calm coordination from the<br className="landing-desktop-break" /> first date to the final cue.</h2>
      <ol className="landing-card-grid landing-steps">
        {steps.map(([title, description], index) => <li key={title} className="landing-card">
          <span className="landing-step-number">0{index + 1}</span>
          <h3>{title}</h3>
          <p>{description}</p>
        </li>)}
      </ol>
    </div>
  </section>;
}
