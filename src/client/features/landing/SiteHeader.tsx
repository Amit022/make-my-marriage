import { DashboardBrand } from "../weddings/DashboardBrand.js";
import { Link } from "react-router-dom";
import { useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "../../components/Icon.js";
import { NavigationLinks } from "./NavigationLinks.js";

export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuToggle = useRef<HTMLButtonElement>(null);

  function closeOnEscape(event: KeyboardEvent<HTMLElement>) {
    if (menuOpen && event.key === "Escape") {
      setMenuOpen(false);
      menuToggle.current?.focus();
    }
  }

  return (
    <header className="site-header" onKeyDown={closeOnEscape}>
      <div className="site-header-inner site-container">
        <a href="#" className="dashboard-brand" aria-label="Make My Marriage home" onClick={() => setMenuOpen(false)}>
          <DashboardBrand />
        </a>

        <nav aria-label="Primary navigation" className="header-nav">
          <NavigationLinks />
        </nav>
        <div className="header-actions">
          {!signedIn && <Link to="/sign-in" className="button button-plain">Sign in</Link>}
          <Link to={signedIn ? "/account" : "/sign-up"} className="button button-primary">{signedIn ? "Go to your wedding" : "Start planning"}</Link>
        </div>

        <button
          className="menu-toggle"
          type="button"
          ref={menuToggle}
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav-panel"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <Icon name={menuOpen ? "close" : "menu"} />
        </button>
      </div>

      <div id="mobile-nav-panel" className="mobile-nav-panel" hidden={!menuOpen}>
        <nav aria-label="Mobile navigation" className="mobile-nav">
          <NavigationLinks onNavigate={() => setMenuOpen(false)} />
          <div className="mobile-actions">
            <Link to={signedIn ? "/account" : "/sign-up"} onClick={() => setMenuOpen(false)} className="button button-primary">{signedIn ? "Go to your wedding" : "Start planning"}</Link>
            {!signedIn && <Link to="/sign-in" className="button button-secondary">Sign in</Link>}
          </div>
        </nav>
      </div>
    </header>
  );
}
