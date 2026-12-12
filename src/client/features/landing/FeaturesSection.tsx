import { Icon } from "../../components/Icon.js";
import { SectionHeading } from "./SectionHeading.js";

const features = [
  {
    icon: "event_note",
    title: "Events and tasks",
    description: "Map out every ceremony, rehearsal, and meal with its own day-of schedule, location details, and owner-assigned checklist.",
    example: "Confirm sound check with DJ",
    detail: "Due Nov 13 · Arjun",
    detailClass: "text-label text-primary",
  },
  {
    icon: "checklist",
    title: "Guest list and event-by-event RSVPs",
    description: "Organize households and invite specific guests to specific events—so headcounts for the Mehendi, Ceremony, and Reception stay accurate.",
    example: "Sangeet headcount",
    detail: "176 attending · 12 pending",
    detailClass: "text-mono text-positive",
  },
  {
    icon: "account_balance_wallet",
    title: "Budget, vendors, and payments",
    description: "Keep vendor contacts, quoted totals, deposits paid, and upcoming payment dates in one clear ledger.",
    example: "Catering deposit",
    detail: "$6,000 paid · $6,000 due",
    detailClass: "text-mono",
  },
  {
    icon: "share",
    title: "Digital invitations and WhatsApp sharing",
    description: "Generate personalized invitation links for each household and send them directly via WhatsApp or message in seconds.",
    example: "makemymarriage.app/i/nair-family",
    detail: "Share on WhatsApp",
    detailClass: "text-label text-primary",
    isLinkExample: true,
  },
  {
    icon: "live_tv",
    title: "YouTube Live",
    description: "Attach your YouTube Live stream link directly to any ceremony so elders and overseas relatives can join on time from the invitation page.",
    example: "Wedding Ceremony Stream",
    detail: "Nov 15 · 10:00 AM",
    detailClass: "text-mono text-primary",
  },
  {
    icon: "photo_library",
    title: "Photo gallery",
    description: "Collect candid moments from every event in one shared gallery where guests can browse albums and upload photos from their phones.",
    example: "4 event albums ready",
    detail: "Guest uploads open",
    detailClass: "text-label text-primary",
  },
];

export function FeaturesSection() {
  return (
    <section id="features" className="section">
      <div className="site-container section-stack">
        <SectionHeading
          title="Everything required to plan a multi-event wedding"
          description="Built for real logistics across days of ceremonies, family responsibilities, and remote guests."
        />
        <div className="card-grid card-grid-two">
          {features.map((feature) => (
            <article key={feature.title} className="card card-split">
              <div className="card-copy">
                <div className="feature-title">
                  <Icon name={feature.icon} />
                  <h3 className="title-large">{feature.title}</h3>
                </div>
                <p>{feature.description}</p>
              </div>
              <div className={feature.isLinkExample ? "feature-example feature-example-link" : "feature-example"}>
                <span className={feature.isLinkExample ? "text-mono text-neutral" : "text-small"}>{feature.example}</span>
                <span className={feature.detailClass}>{feature.detail}</span>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
