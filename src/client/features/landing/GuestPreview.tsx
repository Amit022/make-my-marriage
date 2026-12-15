import { useState } from "react";
import { Icon } from "../../components/Icon.js";

const invitationPhoto = new URL("./invitation-photo.jpg", import.meta.url).href;

const ceremonies = [
  ["Mehendi", "14 Nov, 2:00 PM"],
  ["Sangeet Night", "14 Nov, 7:30 PM"],
  ["Wedding Ceremony", "15 Nov, 4:30 PM"],
] as const;

export function GuestPreview() {
  const [responses, setResponses] = useState([true, true, false]);
  const selected = responses.filter(Boolean).length;

  return <section id="guest-preview" className="landing-invitation" tabIndex={-1} aria-label="Sample guest invitation">
    <img src={invitationPhoto} alt="A flower-covered wedding mandap overlooking the lake" width={219} height={263} loading="lazy" />
    <div className="landing-invitation-content">
      <p className="landing-eyebrow">You’re invited</p>
      <h3>Ananya &amp; Rohan</h3>
      <p>14–16 Nov 2027 · Udaipur</p>
      <p className="landing-invitation-label">Select ceremonies you’ll attend</p>
      {ceremonies.map(([name, date], index) => <button type="button" key={name} aria-pressed={responses[index]}
        onClick={() => setResponses((current) => current.map((response, item) => item === index ? !response : response))}>
        <span><strong>{name}</strong> · {date}</span><Icon name={responses[index] ? "check_circle" : "radio_button_unchecked"} />
      </button>)}
      <p className="landing-rsvp-status" role="status">{selected} {selected === 1 ? "ceremony" : "ceremonies"} selected · Instant confirmation</p>
    </div>
  </section>;
}
