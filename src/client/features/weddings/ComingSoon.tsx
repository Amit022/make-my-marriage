import { Icon } from "../../components/Icon.js";

export const comingSoonPages = [
  {
    id: "rituals-and-ceremonies",
    title: "Rituals & Ceremonies",
    subtitle: "Plan the traditions and people that make each ceremony yours.",
    icon: "oil_lamp",
    heading: "Plan your wedding rituals",
    description: "Keep track of ceremony traditions, the items you’ll need, and who’s responsible for each step.",
  },
  {
    id: "venue-and-decor",
    title: "Venue & Decor",
    subtitle: "Bring your spaces, layouts, and decor plans together.",
    icon: "location_on",
    heading: "Bring each venue to life",
    description: "Keep venue details, decor references, and setup notes together for each celebration.",
  },
  {
    id: "travel-and-stays",
    title: "Travel & Stays",
    subtitle: "Coordinate arrivals, accommodation, and transport for your wedding.",
    icon: "luggage",
    heading: "Make guest travel easier",
    description: "Keep track of hotel stays, guest arrivals, pickups, and shuttle plans in one place.",
  },
  {
    id: "wedding-page",
    title: "Wedding Page",
    subtitle: "Create and customize your private invitation and guest RSVP page.",
    icon: "web",
    heading: "Your private wedding page",
    description: "Design your couple welcome note, share event schedules and travel details, and collect RSVPs from guests in one place.",
  },
] as const;

export type ComingSoonPage = (typeof comingSoonPages)[number]["id"];

export function isComingSoonPage(value: string | undefined): value is ComingSoonPage {
  return comingSoonPages.some(({ id }) => id === value);
}

export function ComingSoon({ page }: { page: ComingSoonPage }) {
  const details = comingSoonPages.find(({ id }) => id === page);
  if (!details) return null;

  return <section className="overview-coming-soon" aria-labelledby="coming-soon-title">
    <header className="overview-heading">
      <div>
        <h1 id="coming-soon-title">{details.title}</h1>
        <p>{details.subtitle}</p>
      </div>
    </header>
    <div className="overview-coming-soon-body">
      <div className="overview-coming-soon-card">
        <span className="overview-coming-soon-icon"><Icon name={details.icon} /></span>
        <span className="overview-tag" data-tone="neutral">Coming soon</span>
        <h2>{details.heading}</h2>
        <p>{details.description}</p>
      </div>
    </div>
  </section>;
}
