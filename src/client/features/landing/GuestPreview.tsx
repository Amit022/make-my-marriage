import { useState } from "react";
import { Icon } from "../../components/Icon.js";

export function GuestPreview() {
  const [rsvps, setRsvps] = useState([true, true]);

  function toggleRsvp(index: number) {
    setRsvps((current) => current.map((attending, currentIndex) => currentIndex === index ? !attending : attending));
  }

  return (
    <section className="guest-preview" aria-label="Guest invitation page preview">
      <header className="guest-preview-header">
        <div className="guest-preview-heading">
          <span>Digital invitation · Nair Family</span>
          <h3>Ananya &amp; Rohan</h3>
          <span>November 14–16, 2026 · Udaipur</span>
        </div>
        <span className="status-pill">No sign-in required</span>
      </header>

      <div className="guest-preview-content">
        <div>
          <div className="guest-rsvp-heading">
            <span>Your event RSVPs (4 guests)</span>
            <span>Tap to toggle</span>
          </div>
          <div className="guest-rsvp-rows">
            {["Sangeet Evening", "Wedding Ceremony"].map((eventName, index) => {
              const statusLabel = rsvps[index] ? "Attending" : "Not attending";

              return (
                <div className="guest-rsvp-row" key={eventName}>
                  <div className="guest-rsvp-event">
                    <strong>{eventName}</strong>
                    <span>{index === 0 ? "Nov 14 · 7:30 PM · Terrace Lawn" : "Nov 15 · 10:00 AM · Main Courtyard"}</span>
                  </div>
                  <button
                    className="guest-rsvp-toggle"
                    type="button"
                    aria-pressed={rsvps[index]}
                    aria-label={`${statusLabel} — ${eventName}`}
                    onClick={() => toggleRsvp(index)}
                  >
                    {statusLabel}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="guest-extras">
          <article className="guest-extra-card">
            <div className="guest-extra-title"><Icon name="live_tv" /> YouTube Live</div>
            <p>Ceremony stream opens Nov 15 at 9:45 AM IST.</p>
            <span className="guest-extra-link">Open stream link →</span>
          </article>
          <article className="guest-extra-card">
            <div className="guest-extra-title"><Icon name="photo_library" /> Shared photo gallery</div>
            <p>View event albums or add photos from your phone.</p>
            <span className="guest-extra-link">Upload photos →</span>
          </article>
        </div>
      </div>
    </section>
  );
}
