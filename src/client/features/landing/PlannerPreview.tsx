import { useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "../../components/Icon.js";

const plannerTabs = [
  { id: "events", label: "Overview", icon: "dashboard" },
  { id: "rsvps", label: "Guests & RSVPs", icon: "group" },
  { id: "budget", label: "Budget & vendors", icon: "account_balance_wallet" },
] as const;

function PreviewTabPanel({ id, hidden }: { id: (typeof plannerTabs)[number]["id"]; hidden: boolean }) {
  if (id === "rsvps") {
    return (
      <div
        className="preview-panel-stack preview-rsvp-list"
        role="tabpanel"
        id="hero-panel-rsvps"
        aria-labelledby="hero-tab-rsvps"
        tabIndex={0}
        hidden={hidden}
      >
        <div className="preview-panel-heading">
          <div>
            <h2>Guests &amp; RSVPs</h2>
            <p>184 confirmed · 24 pending · 12 declined</p>
          </div>
          <span className="text-label text-primary">83.6% responded</span>
        </div>
        <div className="preview-box">
          <ul className="preview-list">
            <li>
              <div className="preview-row-main">
                <span className="preview-row-title">Meera &amp; Sanjay Nair (4 guests)</span>
                <span className="preview-subtle">Mehendi · Sangeet · Ceremony</span>
              </div>
              <span className="status-pill">Confirmed</span>
            </li>
            <li>
              <div className="preview-row-main">
                <span className="preview-row-title">Kabir Malhotra (2 guests)</span>
                <span className="preview-subtle">Ceremony · Reception</span>
              </div>
              <span className="status-pill">Confirmed</span>
            </li>
            <li>
              <div className="preview-row-main">
                <span className="preview-row-title">Dr. Kavita Rao (1 guest)</span>
                <span className="preview-subtle">WhatsApp invite · YouTube Live option</span>
              </div>
              <span className="status-pill pending">Pending RSVP</span>
            </li>
          </ul>
        </div>
      </div>
    );
  }

  if (id === "budget") {
    return (
      <div
        className="preview-panel-stack preview-budget-list"
        role="tabpanel"
        id="hero-panel-budget"
        aria-labelledby="hero-tab-budget"
        tabIndex={0}
        hidden={hidden}
      >
        <div className="preview-panel-heading">
          <div>
            <h2>Budget &amp; vendors</h2>
            <p>$28,900 paid of $42,500 planned</p>
          </div>
          <span className="text-label text-primary">11 / 12 booked</span>
        </div>
        <div className="preview-box">
          <ul className="preview-list">
            <li>
              <span className="preview-row-title">Lakefront Venue &amp; Catering</span>
              <span className="preview-money">$18,000 / $24,000</span>
            </li>
            <li>
              <span className="preview-row-title">Photography &amp; Live Stream</span>
              <span className="preview-money">$4,500 / $6,000</span>
            </li>
            <li>
              <span className="preview-row-title">Sound, Lighting &amp; Mandap</span>
              <span className="preview-money">$6,400 / $8,500</span>
            </li>
          </ul>
        </div>
      </div>
    );
  }

  return (
    <div
      className="preview-panel-stack"
      role="tabpanel"
      id="hero-panel-events"
      aria-labelledby="hero-tab-events"
      tabIndex={0}
      hidden={hidden}
    >
      <div className="overview-heading">
        <div>
          <h2>Wedding overview</h2>
          <p>4 events scheduled · Shared with 3 family organizers</p>
        </div>
        <span className="days-pill">18 days to go</span>
      </div>

      <div className="metric-grid">
        <article className="preview-metric">
          <span className="preview-metric-label">Confirmed guests</span>
          <div className="metric-value-line"><strong>184</strong><span>/ 220 invited</span></div>
          <div className="metric-progress" aria-hidden="true"><span /></div>
        </article>
        <article className="preview-metric">
          <span className="preview-metric-label">Tasks complete</span>
          <div className="metric-value-line"><strong>69</strong><span>/ 76 tasks</span></div>
          <span className="preview-muted positive-text">7 due this week</span>
        </article>
        <article className="preview-metric">
          <span className="preview-metric-label">Budget paid</span>
          <div className="metric-value-line"><strong>$28,900</strong><span>/ $42.5k</span></div>
          <span className="preview-muted">11 of 12 vendors booked</span>
        </article>
      </div>

      <div className="preview-lower-grid">
        <section className="preview-box" aria-label="Event schedule preview">
          <div className="preview-box-heading">
            <span>Event schedule</span>
            <small>Nov 14–16</small>
          </div>
          <ul className="preview-list">
            <li>
              <div className="preview-event-info">
                <span className="preview-event-date">NOV 14</span>
                <span className="preview-row-title">Mehendi Courtyard</span>
              </div>
              <span className="preview-row-detail positive-text">14/14 tasks</span>
            </li>
            <li>
              <div className="preview-event-info">
                <span className="preview-event-date">NOV 14</span>
                <span className="preview-row-title">Sangeet Evening</span>
              </div>
              <span className="preview-row-detail">18/20 tasks</span>
            </li>
            <li>
              <div className="preview-event-info">
                <span className="preview-event-date">NOV 15</span>
                <span className="preview-row-title">Wedding Ceremony</span>
              </div>
              <span className="preview-row-detail text-primary">YouTube Live</span>
            </li>
          </ul>
        </section>

        <section className="preview-box" aria-label="Recent updates preview">
          <div className="preview-box-heading"><span>Recent updates</span></div>
          <div className="preview-activity">
            <strong>Meera Nair confirmed 4 guests</strong>
            <span>Via WhatsApp invite · 12m ago</span>
          </div>
          <div className="preview-activity">
            <strong>Priya logged catering deposit</strong>
            <span>Organizer · 1h ago</span>
          </div>
          <div className="preview-activity">
            <strong>YouTube Live link attached</strong>
            <span>Wedding Ceremony · Yesterday</span>
          </div>
        </section>
      </div>
    </div>
  );
}

export function PlannerPreview() {
  const [activeTab, setActiveTab] = useState(0);
  const tabButtons = useRef<Array<HTMLButtonElement | null>>([]);

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | undefined;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % plannerTabs.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (index - 1 + plannerTabs.length) % plannerTabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = plannerTabs.length - 1;
    }

    if (nextIndex !== undefined) {
      event.preventDefault();
      setActiveTab(nextIndex);
      tabButtons.current[nextIndex]?.focus();
    }
  }

  return (
    <div className="planner-preview" aria-label="Wedding planner product preview">
      <div className="window-chrome" aria-hidden="true">
        <div className="window-dots" aria-hidden="true"><span /><span /><span /></div>
        <div className="window-address">
          <Icon name="lock" />
          <span>makemymarriage.com/dashboard</span>
        </div>
        <div className="window-tools" aria-hidden="true"><Icon name="ios_share" /><Icon name="add" /></div>
      </div>

      <div className="workspace-bar">
        <div className="workspace-info">
          <div>
            <div className="workspace-name-line">
              <span className="workspace-name">Ananya &amp; Rohan</span>
              <span className="location-pill"><Icon name="location_on" /> Udaipur</span>
            </div>
            <div className="workspace-date">Nov 14–16, 2026</div>
          </div>
          <span className="organizer-pill organizer-pill-mobile">Couple + 3 organizers</span>
        </div>

        <div className="planner-tabs" role="tablist" aria-label="Wedding planner preview views">
          {plannerTabs.map((tab, index) => (
              <button
                className="planner-tab"
                type="button"
                role="tab"
                id={`hero-tab-${tab.id}`}
                aria-selected={activeTab === index}
                aria-controls={`hero-panel-${tab.id}`}
                tabIndex={activeTab === index ? 0 : -1}
                key={tab.id}
                ref={(element) => { tabButtons.current[index] = element; }}
                onClick={() => setActiveTab(index)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
              >
                <Icon name={tab.icon} />
                <span>{tab.label}</span>
              </button>
          ))}
        </div>

        <span className="organizer-pill organizer-pill-desktop">Couple + 3 organizers</span>
      </div>

      <div className="planner-content">
        {plannerTabs.map(({ id }, index) => (
          <PreviewTabPanel key={id} id={id} hidden={index !== activeTab} />
        ))}
      </div>
    </div>
  );
}
