import { useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "../../components/Icon.js";
import { NavigationLinks } from "./NavigationLinks.js";

export function SiteHeader() {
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
        <a href="#" className="wordmark" onClick={() => setMenuOpen(false)}>
          <span className="wordmark-mark" aria-hidden="true">M</span>
          <span>Make My Marriage</span>
        </a>

        <nav aria-label="Primary navigation" className="header-nav">
          <NavigationLinks />
        </nav>
        <div className="header-actions">
          <button type="button" className="button button-plain" disabled>Sign in</button>
          <button type="button" className="button button-primary" disabled>Start planning</button>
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
            <button type="button" className="button button-primary" disabled>Start planning</button>
            <button type="button" className="button button-secondary" disabled>Sign in</button>
          </div>
        </nav>
      </div>
    </header>
  );
}
