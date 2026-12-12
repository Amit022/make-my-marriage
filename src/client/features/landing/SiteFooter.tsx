import { NavigationLinks } from "./NavigationLinks.js";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-container footer-inner">
        <div className="footer-wordmark">
          <span className="title-medium">Make My Marriage</span>
          <span className="text-small text-neutral">· Shared wedding planning</span>
        </div>
        <nav aria-label="Footer navigation" className="footer-nav">
          <NavigationLinks />
          <button type="button" disabled>Sign in</button>
        </nav>
      </div>
    </footer>
  );
}
