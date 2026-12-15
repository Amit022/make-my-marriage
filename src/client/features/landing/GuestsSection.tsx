import { Icon } from "../../components/Icon.js";
import { GuestPreview } from "./GuestPreview.js";

export function GuestsSection() {
  return <section id="for-guests" className="landing-section landing-white">
    <div className="landing-container landing-guest-layout">
      <div>
        <p className="landing-eyebrow">For guests</p>
        <h2>A warm invitation page<br className="landing-desktop-break" /> with effortless RSVP.</h2>
        <p>Share a private link with family and friends. Guests see timings, venues, and attire notes, then confirm each ceremony from their phone.</p>
        <a className="button button-secondary" href="#guest-preview">Preview guest page <Icon name="arrow_forward" /></a>
      </div>
      <GuestPreview />
    </div>
  </section>;
}
